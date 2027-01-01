import { execFile } from "node:child_process";
import { promisify } from "node:util";

// Android hides CPU usage, MAC addresses and battery details from normal apps, Termux included.
// Two optional helpers get around that without root:
//  - adb, connected from Termux to this same phone (README: "Show CPU and MAC addresses")
//  - the Termux:API add-on, for the battery only

export const isAndroid = process.platform === "android";
const run = promisify(execFile);

/** Runs a command, and after a failure leaves it alone for a while. */
function helper(file, pause) {
  let retryAt = 0;
  return async (...args) => {
    if (!isAndroid || Date.now() < retryAt) return null;
    try {
      return (await run(file, args, { timeout: 5000, killSignal: "SIGKILL", maxBuffer: 1 << 20 })).stdout;
    } catch {
      retryAt = Date.now() + pause;
      return null;
    }
  };
}
/** If several devices are connected, adb itself reads ANDROID_SERIAL to pick one. */
const adb = helper("adb", 30_000);
const termuxBattery = helper("termux-battery-status", 300_000);

export const cpuLine = () => adb("shell", "head -n 1 /proc/stat");
export const neighbourTable = () => adb("shell", "ip neigh");

export async function battery() {
  const dump = await adb("shell", "dumpsys battery");
  const field = (name) => Number(dump?.match(new RegExp(`^\\s*${name}: (-?\\d+)`, "m"))?.[1] ?? NaN);
  if (Number.isFinite(field("level"))) {
    const t = field("temperature");
    return { percent: field("level"), charging: [2, 5].includes(field("status")), temperature: Number.isFinite(t) ? t / 10 : null };
  }
  try {
    const b = JSON.parse(await termuxBattery());
    return Number.isFinite(b?.percentage)
      ? { percent: b.percentage, charging: /^(CHARGING|FULL)$/.test(b.status), temperature: b.temperature ?? null }
      : null;
  } catch {
    return null;
  }
}
