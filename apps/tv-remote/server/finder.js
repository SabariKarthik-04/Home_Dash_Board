import { createSocket } from "node:dgram";
import { Resolver } from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";

const PORT = 6467;

/** This machine's address on the home network. Nothing is sent; the system only picks a route. */
function ownIp() {
  return new Promise((resolve) => {
    const socket = createSocket("udp4");
    const finish = (ip) => { socket.close(); resolve(ip); };
    socket.once("error", () => finish(null));
    socket.connect(53, "192.0.2.1", () => finish(socket.address().address));
  });
}
const isOpen = (host) => new Promise((resolve) => {
  const socket = net.connect({ host, port: PORT });
  const finish = (open) => { socket.destroy(); resolve(open); };
  socket.setTimeout(1200, () => finish(false));
  socket.once("connect", () => finish(true));
  socket.once("error", () => finish(false));
});
/** A TV's certificate never changes, so its fingerprint is used as the TV's id. */
const certificate = (host) => new Promise((resolve) => {
  const socket = tls.connect({ host, port: PORT, rejectUnauthorized: false });
  const finish = (cert) => { socket.destroy(); resolve(cert); };
  socket.setTimeout(4000, () => finish(null));
  socket.once("secureConnect", () => finish(socket.getPeerX509Certificate() ?? null));
  socket.once("error", () => finish(null));
});

/** Looks for Android TVs and boxes at every address on the home network. */
export async function findTvs(subnet, routerIp) {
  const ip = subnet ? null : await ownIp();
  // 10.x is also used by mobile networks, which must not be searched, so that needs SCAN_SUBNET.
  const base = subnet || (ip && /^(192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(ip) ? ip.split(".").slice(0, 3).join(".") : null);
  if (!base || !/^\d{1,3}(\.\d{1,3}){2}$/.test(base)) throw new Error("Can’t tell which network to search. Set SCAN_SUBNET in the dashboard’s .env file.");
  const queue = Array.from({ length: 254 }, (_, i) => `${base}.${i + 1}`), hosts = [];
  await Promise.all(Array.from({ length: 50 }, async () => {
    for (let host; (host = queue.shift()); ) if (await isOpen(host)) hosts.push(host);
  }));
  const resolver = new Resolver({ timeout: 1000, tries: 1 });
  resolver.setServers([routerIp || `${base}.1`]);
  const found = await Promise.all(hosts.map(async (host) => {
    const cert = await certificate(host);
    if (!cert) return null;
    const dns = (await resolver.reverse(host).catch(() => []))[0]?.replace(/\.(lan|local|home|localdomain)?\.?$/, "");
    const own = cert.subject?.match(/(?:dnQualifier|CN)=(.+)/)?.[1].split("/").at(-1);
    return { id: cert.fingerprint256, host, name: (dns || own || "Android TV").slice(0, 60) };
  }));
  return found.filter(Boolean);
}
