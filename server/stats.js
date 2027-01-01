import { statfs } from "node:fs/promises";
import os from "node:os";
import si from "systeminformation";
import { battery, cpuLine, isAndroid } from "./android.js";
import { background } from "./background.js";
import { all } from "./db.js";
import { homeDevices, serverIp } from "./network.js";

const cores = () => os.cpus().length || os.availableParallelism();

/** Total and idle CPU time so far, or null where the system hides it. */
async function cpuTimes() {
  let idle = 0, total = 0;
  for (const { times: t } of os.cpus()) {
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.irq + t.idle;
  }
  if (total && !isAndroid) return { idle, total, at: Date.now() };
  // cpu  user nice system idle iowait irq softirq steal
  const n = (await cpuLine())?.match(/^cpu\s+(.+)/)?.[1].trim().split(/\s+/).slice(0, 8).map(Number);
  return n ? { idle: n[3] + (n[4] || 0), total: n.reduce((a, b) => a + b, 0), at: Date.now() } : null;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let previous = null, percent = 0;
async function measureCpu() {
  // The first reading after a quiet spell would average over the whole gap.
  if (!previous || Date.now() - previous.at > 30_000) {
    previous = await cpuTimes();
    if (previous) await wait(500);
  }
  const now = previous && (await cpuTimes());
  if (now) {
    if (now.total > previous.total) {
      percent = 100 * (1 - (now.idle - previous.idle) / (now.total - previous.total));
      previous = now;
    }
    return { percent: Math.min(100, Math.max(0, percent)), estimated: false };
  }
  previous = null;
  // Work waiting for the CPU over the last minute. Rough, but any app may read it.
  const load = os.loadavg()[0];
  return load > 0 ? { percent: Math.min(100, (100 * load) / cores()), estimated: true } : { percent: null, estimated: false };
}
// Several people may ask at once; they share one measurement.
let measuring;
const cpu = () => (measuring ??= measureCpu().finally(() => { measuring = undefined; }));

/** DISKS="Name=/path,Other=/path" measures those paths. Without it, every disk is listed. */
const chosen = (process.env.DISKS || (isAndroid ? `Phone=${os.homedir()}` : ""))
  .split(",").map((d) => d.trim().split("=")).filter((d) => d[0] && d[1]);
const disks = background(async () => {
  if (chosen.length) {
    const results = await Promise.allSettled(chosen.map(async ([mount, path]) => {
      const s = await statfs(path);
      return { mount, used: (s.blocks - s.bfree) * s.bsize, size: s.blocks * s.bsize };
    }));
    return results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  }
  const seen = new Set();
  return (await si.fsSize())
    .filter((d) => {
      if (!d.size || /^(tmpfs|devtmpfs|overlay|squashfs|efivarfs)$/.test(d.type)) return false;
      if (/^\/(boot|snap|var\/lib\/docker|System\/Volumes)/.test(d.mount)) return false;
      return !seen.has(d.fs) && !!seen.add(d.fs); // bind mounts repeat the same disk
    })
    .map((d) => ({ mount: d.mount, used: d.used, size: d.size }));
}, 60_000);

const temperature = background(async () => (isAndroid ? null : (await si.cpuTemperature()).main || null), 15_000);
const power = background(async () => (isAndroid ? await battery() : null), 15_000);

export const ONLINE_MS = 90_000;
export async function readStats(viewer) {
  const [usage, network, ip, people] = await Promise.all([
    cpu(), homeDevices(), serverIp(),
    all("SELECT username, mac, last_mac, last_ip, last_seen FROM users WHERE status = 'approved' ORDER BY username"),
  ]);
  const online = people.filter((p) => Date.now() - (p.last_seen ?? 0) < ONLINE_MS);
  const phone = power();
  return {
    host: process.env.SERVER_NAME || (isAndroid ? "Android phone" : os.hostname()),
    os: `${isAndroid ? "Android, Linux" : os.type() === "Windows_NT" ? "Windows" : os.type()} ${os.release()}`,
    ip,
    uptime: os.uptime(),
    cpu: { ...usage, cores: cores(), model: os.cpus()[0]?.model.trim() ?? "" },
    memory: { used: os.totalmem() - os.freemem(), total: os.totalmem() },
    disks: disks() ?? null,
    // undefined (left out) while still reading, null when there is no sensor
    temperature: isAndroid ? (phone === undefined ? undefined : phone?.temperature ?? null) : temperature(),
    battery: phone ? { percent: phone.percent, charging: phone.charging } : null,
    isPhone: isAndroid,
    online: online.map((p) => p.username),
    searching: network.searching,
    devices: network.devices.map(({ ip: address, name, mac }) => ({
      ip: address,
      name: address === ip ? "This server" : name,
      mac: viewer.role === "admin" ? mac : undefined,
      owner: (mac ? people.find((p) => p.last_mac === mac || p.mac === mac) : online.find((p) => p.last_ip === address))?.username ?? null,
    })),
  };
}
