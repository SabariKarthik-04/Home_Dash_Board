import { execFile } from "node:child_process";
import { createSocket } from "node:dgram";
import { Resolver } from "node:dns/promises";
import { readFile } from "node:fs/promises";
import { connect as tcp } from "node:net";
import { networkInterfaces } from "node:os";
import { promisify } from "node:util";
import { isAndroid, neighbourTable } from "./android.js";
import { background } from "./background.js";

const run = promisify(execFile);
// In Docker the container has its own, useless ARP table, so compose.yaml mounts the host's.
const arpFile = process.env.ARP_FILE;

const normalise = (mac) => mac.split(/[:-]/).map((p) => p.padStart(2, "0")).join(":").toUpperCase();
const isDevice = (mac) => !/^(00:00:00:00:00:00|FF:FF:FF:FF:FF:FF|01:00:5E|33:33)/.test(mac);

/** Android (Termux) doesn't let apps list network interfaces and throws instead. */
function interfaces() {
  try {
    return Object.values(networkInterfaces()).flatMap((l) => l ?? []).filter((a) => a.family === "IPv4" && !a.internal);
  } catch {
    return [];
  }
}

/**
 * This machine's address on the home network, skipping virtual adapters (Docker, WSL, VPN).
 * Connecting a UDP socket only asks the system for a route; nothing is sent.
 */
export function serverIp() {
  if (arpFile) return Promise.resolve(process.env.SERVER_IP || null);
  return new Promise((resolve) => {
    const socket = createSocket("udp4");
    const finish = (ip) => { socket.close(); resolve(ip ?? interfaces()[0]?.address ?? null); };
    socket.once("error", () => finish(null));
    socket.connect(53, "192.0.2.1", () => finish(socket.address().address));
  });
}

/** IP → MAC, as far as the system will tell us. */
async function readTable() {
  let text = "";
  try {
    if (arpFile || process.platform === "linux") text = await readFile(arpFile || "/proc/net/arp", "utf8");
    else if (isAndroid) text = (await neighbourTable()) ?? "";
    else text = (await run("arp", ["-a"], { timeout: 4000, windowsHide: true })).stdout;
  } catch { /* not allowed here: carry on without MACs */ }
  const found = new Map();
  for (const line of text.split("\n")) {
    if (/\s(docker|br-|veth)\S*\s*$/.test(line)) continue; // containers, not devices
    const m = line.match(/(\d+\.\d+\.\d+\.\d+)\)?\s.*?\b([0-9a-f]{1,2}(?:[:-][0-9a-f]{1,2}){5})\b/i);
    if (m && isDevice(normalise(m[2]))) found.set(m[1], normalise(m[2]));
  }
  return found;
}
let cached;
function macTable(maxAge = 10_000) {
  if (!cached || Date.now() - cached.at > maxAge) cached = { at: Date.now(), table: readTable() };
  return cached.table;
}

/** Browsers never reveal a MAC, so look the visitor's IP up in the system's own table. */
export async function macFor(ip) {
  const own = interfaces();
  const main = await serverIp();
  const mine = own.find((a) => a.address === (ip.startsWith("127.") ? main : ip));
  if (mine) return isDevice(normalise(mine.mac)) ? normalise(mine.mac) : null;
  return (await macTable()).get(ip) ?? (await macTable(0)).get(ip) ?? null;
}

/**
 * The first three numbers of the home network, such as "192.168.1".
 * 10.x addresses are also what mobile networks hand out, and scanning a phone company's network
 * would be wrong, so those are only scanned when SCAN_SUBNET says so.
 */
export async function subnet() {
  const set = process.env.SCAN_SUBNET?.trim();
  if (set) return /^\d{1,3}(\.\d{1,3}){2}$/.test(set) ? set : null; // "off" turns scanning off
  const ip = await serverIp();
  return ip && /^(192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(ip) ? ip.split(".").slice(0, 3).join(".") : null;
}

/** A device is there if it accepts the connection, and also if it actively refuses it. */
export const answers = (host, port) => new Promise((resolve) => {
  const socket = tcp({ host, port });
  const finish = (there) => { socket.destroy(); resolve(there); };
  socket.setTimeout(900, () => finish(false));
  socket.once("connect", () => finish(true));
  socket.once("error", (e) => finish(e.code === "ECONNREFUSED"));
});

/** Tries every address on the home network. Needs no special rights, so it works on Android. */
async function scan() {
  const net = await subnet();
  if (!net) return [];
  const queue = Array.from({ length: 254 }, (_, i) => `${net}.${i + 1}`);
  const alive = [];
  await Promise.all(Array.from({ length: 32 }, async () => {
    for (let ip; (ip = queue.shift()); )
      if ((await Promise.all([80, 443, 445, 62078].map((p) => answers(ip, p)))).some(Boolean)) alive.push(ip);
  }));
  // Home routers usually know the names of the devices they gave addresses to.
  const resolver = new Resolver({ timeout: 1000, tries: 1 });
  resolver.setServers([process.env.ROUTER_IP || `${net}.1`]);
  return Promise.all(alive.map(async (ip) => ({
    ip, name: (await resolver.reverse(ip).catch(() => []))[0]?.replace(/\.(lan|local|home|localdomain)?\.?$/, "") || null,
  })));
}
const scanned = background(scan, 120_000);

/** Everything seen on the home network. `searching` is true until the first scan is done. */
export async function homeDevices() {
  const found = scanned();
  const [table, net] = await Promise.all([macTable(), subnet()]);
  const devices = new Map((found ?? []).map((d) => [d.ip, { ...d, mac: table.get(d.ip) ?? null }]));
  for (const [ip, mac] of table)
    if (!devices.has(ip) && (!net || ip.startsWith(`${net}.`))) devices.set(ip, { ip, name: null, mac });
  const order = (ip) => ip.split(".").reduce((n, p) => n * 256 + Number(p), 0);
  return { searching: !found, devices: [...devices.values()].sort((a, b) => order(a.ip) - order(b.ip)) };
}
