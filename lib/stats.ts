import "server-only";
import { statfs } from "node:fs/promises";
import os from "node:os";
import si from "systeminformation";
import { all } from "./db";
import { homeDevices, serverIp } from "./net";
import type { Stats, User } from "./types";

// CPU: share of busy time between two samples.
const sample = () => {
  let idle = 0, total = 0;
  for (const { times } of os.cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.irq + times.idle;
  }
  return { idle, total, at: Date.now() };
};
let previous = sample();
let percent = 0;
async function cpuPercent() {
  // The first reading after a quiet spell would average over the whole gap.
  if (Date.now() - previous.at > 30_000) previous = sample();
  if (Date.now() - previous.at < 500) await new Promise((r) => setTimeout(r, 500));
  const now = sample();
  if (!now.total) return null; // Android hides CPU usage from apps
  if (now.total > previous.total) {
    percent = 100 * (1 - (now.idle - previous.idle) / (now.total - previous.total));
    previous = now;
  }
  return Math.min(100, Math.max(0, percent));
}

// Disk and temperature can take seconds to read (notably on Windows), so they
// refresh in the background and requests get the latest finished reading.
function background<T>(read: () => Promise<T>, every: number) {
  let value: T | undefined, startedAt = 0, busy = false;
  return () => {
    if (!busy && Date.now() - startedAt > every) {
      busy = true;
      startedAt = Date.now();
      read().then((v) => { value = v; }, () => {}).finally(() => { busy = false; });
    }
    return value;
  };
}
/** DISKS="Name=/path,Other=/path" measures those paths. Without it, every disk is listed. */
const chosen = (process.env.DISKS || (process.platform === "android" ? `Internal=${os.homedir()}` : "")).split(",").map((d) => d.trim().split("=")).filter((d) => d[0] && d[1]);
const disks = background(async () => {
  if (chosen.length) {
    const results = await Promise.allSettled(chosen.map(async ([mount, path]) => {
      const s = await statfs(/* turbopackIgnore: true */ path);
      return { mount, used: (s.blocks - s.bfree) * s.bsize, size: s.blocks * s.bsize };
    }));
    return results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  }
  const seen = new Set<string>();
  return (await si.fsSize())
    .filter((d) => {
      if (!d.size || /^(tmpfs|devtmpfs|overlay|squashfs|efivarfs)$/.test(d.type)) return false;
      if (/^\/(boot|snap|var\/lib\/docker|System\/Volumes)/.test(d.mount)) return false;
      return !seen.has(d.fs) && !!seen.add(d.fs); // bind mounts repeat the same disk
    })
    .map((d) => ({ mount: d.mount, used: d.used, size: d.size }));
}, 60_000);
const temperature = background(async () => (await si.cpuTemperature()).main || null, 15_000);

export async function readStats(viewer: User): Promise<Stats> {
  const [cpu, table, ip] = await Promise.all([cpuPercent(), homeDevices(), serverIp()]);
  const people = await all<Pick<User, "username" | "mac" | "last_mac" | "last_seen">>(
    "SELECT username, mac, last_mac, last_seen FROM users WHERE status = 'approved' ORDER BY username",
  );
  const cores = os.cpus();
  return {
    host: process.env.SERVER_NAME || os.hostname(),
    os: `${os.type() === "Windows_NT" ? "Windows" : os.type()} ${os.release()}`,
    ip,
    uptime: os.uptime(),
    cpu: { percent: cpu, cores: cores.length, model: cores[0]?.model.trim() ?? "" },
    memory: { used: os.totalmem() - os.freemem(), total: os.totalmem() },
    disks: disks() ?? null,
    temperature: temperature(),
    online: people.filter((p) => Date.now() - (p.last_seen ?? 0) < 90_000).map((p) => p.username),
    devices: table.map(({ ip, mac }) => ({
      ip,
      mac: viewer.role === "admin" ? mac : undefined,
      owner: people.find((p) => p.last_mac === mac || p.mac === mac)?.username ?? null,
    })),
  };
}
