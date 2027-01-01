import "server-only";
import { execFile } from "node:child_process";
import { createSocket } from "node:dgram";
import { readFile } from "node:fs/promises";
import { BlockList } from "node:net";
import { networkInterfaces } from "node:os";
import { promisify } from "node:util";
import { headers } from "next/headers";

// Browsers never reveal a MAC address. The server can still find it for devices
// on the same network, by looking the visitor's IP up in its own ARP table.

// In Docker the container has its own, useless ARP table, so compose.yaml mounts the host's.
const arpFile = process.env.ARP_FILE;
const run = promisify(execFile);
type Neighbour = { ip: string; mac: string };

const normalise = (mac: string) =>
  mac.split(/[:-]/).map((p) => p.padStart(2, "0")).join(":").toUpperCase();
const isDevice = (mac: string) => !/^(00:00:00:00:00:00|FF:FF:FF:FF:FF:FF|01:00:5E|33:33)/.test(mac);

async function readTable(): Promise<Neighbour[]> {
  let text = "";
  try {
    text =
      arpFile || process.platform === "linux"
        ? await readFile(/* turbopackIgnore: true */ arpFile || "/proc/net/arp", "utf8")
        : process.platform === "android"
          ? (await run("ip", ["neigh"], { timeout: 4000 })).stdout // refused on newer Android versions
          : (await run("arp", ["-a"], { timeout: 4000, windowsHide: true })).stdout;
  } catch {
    return [];
  }
  const found = new Map<string, Neighbour>();
  for (const line of text.split("\n")) {
    if (/\s(docker|br-|veth)\S*\s*$/.test(line)) continue; // containers, not devices
    const m = line.match(/(\d+\.\d+\.\d+\.\d+)\)?\s.*?\b([0-9a-f]{1,2}(?:[:-][0-9a-f]{1,2}){5})\b/i);
    if (!m) continue;
    const mac = normalise(m[2]);
    if (isDevice(mac)) found.set(m[1], { ip: m[1], mac });
  }
  return [...found.values()];
}

let cached: { at: number; table: Promise<Neighbour[]> } | undefined;
export function neighbours(maxAge = 10_000) {
  if (!cached || Date.now() - cached.at > maxAge) cached = { at: Date.now(), table: readTable() };
  return cached.table;
}

/** Android (Termux) doesn't let apps list network interfaces and throws instead. */
function interfaces() {
  try {
    return Object.values(networkInterfaces()).flatMap((l) => l ?? []);
  } catch {
    return [];
  }
}
function ownAddresses(): Neighbour[] {
  return interfaces()
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => ({ ip: a.address, mac: normalise(a.mac) }))
    .filter((a) => isDevice(a.mac)); // all zeros means the system is hiding it
}
/**
 * The address this machine uses on the home network, skipping virtual adapters
 * (Docker, WSL, VPN). Connecting a UDP socket only asks the OS for a route; nothing is sent.
 */
export function serverIp() {
  if (arpFile) return Promise.resolve(process.env.SERVER_IP || null);
  return new Promise<string | null>((resolve) => {
    const socket = createSocket("udp4");
    const finish = (ip: string | null) => { socket.close(); resolve(ip ?? ownAddresses()[0]?.ip ?? null); };
    socket.once("error", () => finish(null));
    socket.connect(53, "192.0.2.1", () => finish(socket.address().address));
  });
}
/** Neighbours on the same subnet as the server's main address. */
export async function homeDevices() {
  const [ip, table] = await Promise.all([serverIp(), neighbours()]);
  const cidr = interfaces().find((a) => a.address === ip)?.cidr;
  if (!cidr) return table;
  const subnet = new BlockList();
  subnet.addSubnet(ip!, Number(cidr.split("/")[1]));
  return table.filter((n) => subnet.check(n.ip));
}

export async function visitor() {
  const ip = (await headers()).get("x-client-ip") ?? "";
  const own = ownAddresses();
  if (ip.startsWith("127.") || ip === "::1") {
    const main = await serverIp();
    return { ip, mac: own.find((a) => a.ip === main)?.mac ?? null };
  }
  const find = (t: Neighbour[]) => t.find((n) => n.ip === ip)?.mac;
  const mac = find(own) ?? find(await neighbours()) ?? find(await neighbours(0)) ?? null;
  return { ip, mac };
}
