// Answers "who is myhome.local?" on the home network. Run: node mdns.mjs myhome remote.myhome
import dgram from "node:dgram";

const NAMES = (process.argv.length > 2 ? process.argv.slice(2) : ["myhome"]).map((n) => `${n.toLowerCase().replace(/\.local$/, "")}.local`);
const GROUP = "224.0.0.251", PORT = 5353;
const encode = (name) => Buffer.concat([...name.split(".").map((p) => Buffer.from([p.length, ...Buffer.from(p)])), Buffer.from([0])]);

// The address this device uses on the Wi-Fi.
const myIp = () => new Promise((resolve) => {
  const s = dgram.createSocket("udp4");
  s.once("error", () => { s.close(); resolve(null); });
  s.connect(53, "1.1.1.1", () => { const { address } = s.address(); s.close(); resolve(address); });
});
const record = (name, type, flush, data) => {
  const head = Buffer.alloc(10);
  head.writeUInt16BE(type, 0);
  head.writeUInt16BE(flush ? 0x8001 : 1, 2);
  head.writeUInt32BE(flush ? 120 : 10, 4);
  head.writeUInt16BE(data.length, 8);
  return Buffer.concat([encode(name), head, data]);
};
// The IPv4 address, plus a note that there is no IPv6 one, so nobody waits for it.
function reply(name, ip, id = 0, question = null) {
  const head = Buffer.alloc(12);
  head.writeUInt16BE(id, 0);
  head.writeUInt16BE(0x8400, 2);
  head.writeUInt16BE(question ? 1 : 0, 4);
  head.writeUInt16BE(1, 6);
  head.writeUInt16BE(question ? 0 : 1, 10);
  const a = record(name, 1, !question, Buffer.from(ip.split(".").map(Number)));
  return Buffer.concat(question ? [head, question, a] : [head, a, record(name, 47, true, Buffer.concat([encode(name), Buffer.from([0, 1, 0x40])]))]);
}
// Which of our names a packet asks for.
function asked(msg) {
  if (msg.length < 12 || msg[2] & 0x80) return null;
  let at = 12;
  for (let n = msg.readUInt16BE(4); n > 0; n--) {
    const start = at, parts = [];
    while (msg[at] && msg[at] < 64) { parts.push(msg.toString("utf8", at + 1, at + 1 + msg[at])); at += msg[at] + 1; }
    at += msg[at] >= 192 ? 2 : 1;
    if (at + 4 > msg.length) return null;
    const type = msg.readUInt16BE(at), unicast = !!(msg[at + 2] & 0x80);
    at += 4;
    const name = parts.join(".").toLowerCase();
    if (NAMES.includes(name) && [1, 28, 255].includes(type)) return { name, type, unicast, question: msg.subarray(start, at) };
  }
  return null;
}

let ip = null;
const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
socket.on("error", (e) => { console.error(`mDNS stopped: ${e.message}`); process.exit(1); });
socket.on("message", (msg, from) => {
  const q = ip && asked(msg);
  if (!q) return;
  const simple = from.port !== PORT; // a plain DNS client, which expects its question back
  if (simple && q.type === 28) return;
  const answer = simple ? reply(q.name, ip, msg.readUInt16BE(0), q.question) : reply(q.name, ip);
  socket.send(answer, from.port, simple || q.unicast ? from.address : GROUP);
});
// Joins again when the Wi-Fi address changes, and repeats the names now and then.
async function refresh() {
  const now = await myIp();
  if (!now) return;
  if (now !== ip) {
    try { if (ip) socket.dropMembership(GROUP, ip); } catch { /* that network is gone */ }
    socket.addMembership(GROUP, now);
    socket.setMulticastInterface(now);
    ip = now;
    console.log(`${NAMES.join(" and ")} is ${ip}`);
  }
  for (const name of NAMES) socket.send(reply(name, ip), PORT, GROUP);
}
socket.bind(PORT, "0.0.0.0", () => {
  socket.setMulticastTTL(255);
  refresh();
  setInterval(() => refresh().catch((e) => console.error(e.message)), 30_000);
});
