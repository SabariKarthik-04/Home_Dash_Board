import { connect as tcp } from "node:net";
import { problem } from "../auth.js";
import { all, get, run } from "../db.js";
import { answers, subnet } from "../network.js";

const EVERY = 60_000, DAY = 86_400_000, GAP = 3 * EVERY;
const HOSTS = (process.env.INTERNET_HOSTS || "1.1.1.1,8.8.8.8").split(",").map((h) => h.trim()).filter(Boolean);

/** Time to open a connection in milliseconds, or null. Needs no special rights, unlike a real ping. */
const reach = (host) => new Promise((resolve) => {
  const started = performance.now();
  const socket = tcp({ host, port: 443 });
  const finish = (ms) => { socket.destroy(); resolve(ms); };
  socket.setTimeout(4000, () => finish(null));
  socket.once("connect", () => finish(Math.max(1, Math.round(performance.now() - started))));
  socket.once("error", () => finish(null));
});
async function latency() {
  const times = (await Promise.all(HOSTS.map(reach))).filter((t) => t !== null);
  return times.length ? Math.min(...times) : null;
}
async function routerAnswers() {
  const net = await subnet();
  const router = process.env.ROUTER_IP || (net && `${net}.1`);
  return !!router && (await Promise.all([80, 443, 53].map((p) => answers(router, p)))).some(Boolean);
}
async function check() {
  let ms = await latency();
  if (ms === null) { // one lost connection isn't an outage
    await new Promise((r) => setTimeout(r, 5000));
    ms = await latency();
  }
  const router = ms !== null || (await routerAnswers());
  await run("INSERT OR IGNORE INTO internet_checks VALUES (?,?,?)", Date.now(), ms, router ? 1 : 0);
}

/* ---------- Speed ---------- */
const TEST = "https://speed.cloudflare.com";
const megabits = (bytes, ms) => Math.round((bytes * 8) / ms / 100) / 10;
/** At most about 50 MB each way, or 8 seconds, whichever comes first. */
async function measure(request) {
  const stop = AbortSignal.timeout(8000), started = performance.now();
  let bytes = 0;
  try {
    for (let i = 0; i < 5 && !stop.aborted; i++) await request(stop, (n) => { bytes += n; });
  } catch (e) {
    if (!stop.aborted) throw e;
  }
  if (!bytes) throw new Error("No data");
  return megabits(bytes, performance.now() - started);
}
let testing = null, testedAt = 0;
function speedTest() {
  testing ??= (async () => {
    const download = await measure(async (signal, add) => {
      const res = await fetch(`${TEST}/__down?bytes=10000000`, { signal });
      if (!res.ok) throw new Error(`Speed service answered ${res.status}`);
      for await (const chunk of res.body) add(chunk.length);
    });
    const block = Buffer.alloc(1_000_000);
    const upload = await measure(async (signal, add) => {
      for (let i = 0; i < 10 && !signal.aborted; i++) {
        const res = await fetch(`${TEST}/__up`, { method: "POST", body: block, signal });
        if (!res.ok) throw new Error(`Speed service answered ${res.status}`);
        await res.arrayBuffer();
        add(block.length);
      }
    });
    await run("INSERT OR IGNORE INTO speed_tests VALUES (?,?,?)", Date.now(), download, upload);
  })().finally(() => { testing = null; testedAt = Date.now(); });
  return testing;
}

export function startInternet() {
  if (process.env.INTERNET_MONITOR === "off") return;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await check(); } catch { /* database away: try again next minute */ }
    busy = false;
  };
  setInterval(tick, EVERY);
  tick();
  setInterval(() => run("DELETE FROM internet_checks WHERE taken_at < ?", Date.now() - 30 * DAY).catch(() => {}), DAY / 4);
  const hours = Number(process.env.SPEED_TEST_HOURS);
  if (hours >= 1) setInterval(() => speedTest().catch(() => {}), hours * 3_600_000);
}

/** Runs of failed checks. Time when the server itself was off isn't counted either way. */
export function outages(checks) {
  const list = [];
  let open = null, before = null;
  for (const c of checks) {
    if (open && (c.latency !== null || c.taken_at - before > GAP)) {
      open.end = c.latency !== null && c.taken_at - before <= GAP ? c.taken_at : before + EVERY;
      list.push(open);
      open = null;
    }
    if (c.latency === null) {
      open ??= { start: c.taken_at, end: null, router: true };
      open.router &&= !!c.router;
    }
    before = c.taken_at;
  }
  if (open) { open.end = Date.now() - before > GAP ? before + EVERY : null; list.push(open); }
  return list;
}
export async function internetNow() {
  const last = await get("SELECT * FROM internet_checks ORDER BY taken_at DESC LIMIT 1");
  return !last || Date.now() - last.taken_at > GAP ? null : { up: last.latency !== null, latency: last.latency, router: !!last.router };
}

/** The last day in half hours, and the last 30 days of outages. */
async function history(now) {
  const SLOT = 30 * 60_000, slots = 48;
  const from = (Math.floor(now / SLOT) - slots + 1) * SLOT;
  const checks = await all("SELECT * FROM internet_checks WHERE taken_at > ? ORDER BY taken_at", now - 30 * DAY);
  const day = Array.from({ length: slots }, (_, i) => ({ start: from + i * SLOT, checks: 0, failed: 0, latency: 0 }));
  let up = 0;
  for (const c of checks) {
    if (c.latency !== null) up++;
    const slot = day[Math.floor((c.taken_at - from) / SLOT)];
    if (!slot) continue;
    slot.checks++;
    if (c.latency === null) slot.failed++; else slot.latency += c.latency;
  }
  return {
    since: checks[0]?.taken_at ?? null, uptime: checks.length ? (100 * up) / checks.length : null,
    day: day.map((s) => ({ ...s, latency: s.checks > s.failed ? Math.round(s.latency / (s.checks - s.failed)) : null })),
    outages: outages(checks).reverse().slice(0, 30),
  };
}
// A month is over 40,000 checks, which is slow to read on a phone, so it's only read again after a new check.
let kept = { at: 0, last: null, result: null };
async function recentHistory() {
  const now = Date.now(), last = (await get("SELECT MAX(taken_at) AS t FROM internet_checks")).t;
  if (!kept.result || kept.last !== last || now - kept.at > EVERY) kept = { at: now, last, result: history(now) };
  const { result } = kept;
  result.catch(() => { if (kept.result === result) kept.result = null; });
  return result;
}

export function internetRoutes(app) {
  app.get("/api/internet", async () => {
    const [past, speeds, now] = await Promise.all([
      recentHistory(), all("SELECT * FROM speed_tests ORDER BY taken_at DESC LIMIT 10"), internetNow()]);
    return { enabled: process.env.INTERNET_MONITOR !== "off", now, speeds, testing: !!testing, ...past };
  });
  app.post("/api/internet/speed", async () => {
    if (!testing && Date.now() - testedAt < 30_000) throw problem("A test has just finished. Wait half a minute.", 429);
    try {
      await speedTest();
    } catch {
      throw problem("The speed test didn’t finish. The internet may be down.", 502);
    }
    return { ok: "Done" };
  });
}
