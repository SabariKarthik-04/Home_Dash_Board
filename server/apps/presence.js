import { problem } from "../auth.js";
import { all, run } from "../db.js";
import { homeDevices, subnet } from "../network.js";
import { ONLINE_MS } from "../stats.js";

// Each person chooses their own phone; nobody is followed without having done that.
// Only the last time seen is kept, not a history.
const HOME_MS = 10 * 60_000; // phones go quiet for a few minutes while asleep
const seen = new Map(); // user id → last time their device answered

const matches = (link, d) => (link.kind === "mac" ? d.mac : link.kind === "name" ? d.name : d.ip) === link.value;

async function check() {
  const links = await all("SELECT user_id, kind, value, last_seen FROM presence");
  if (!links.length) return;
  const { searching, devices } = await homeDevices();
  if (searching) return;
  for (const link of links) {
    if (!devices.some((d) => matches(link, d))) continue;
    seen.set(link.user_id, Date.now());
    if (Date.now() - (link.last_seen ?? 0) > 120_000)
      await run("UPDATE presence SET last_seen = ? WHERE user_id = ?", Date.now(), link.user_id);
  }
}
export function startPresence() {
  setInterval(() => check().catch(() => {}), 60_000);
  check().catch(() => {});
}

export async function whoIsHome() {
  const [people, net] = await Promise.all([
    all(`SELECT u.id, u.username, u.last_ip, u.last_seen AS online_at, p.value, p.last_seen FROM users u
         LEFT JOIN presence p ON p.user_id = u.id WHERE u.status = 'approved' ORDER BY u.username`),
    subnet(),
  ]);
  return people.map((p) => {
    // Using the dashboard from a home address counts too.
    const here = net && p.last_ip?.startsWith(`${net}.`) ? p.online_at ?? 0 : 0;
    const phone = p.value ? Math.max(seen.get(p.id) ?? 0, p.last_seen ?? 0) : 0;
    const last = Math.max(here, phone) || null;
    const home = Date.now() - phone < HOME_MS || Date.now() - here < ONLINE_MS;
    // Without a chosen phone, being away can't be told from not using the dashboard.
    return { id: p.id, username: p.username, linked: p.value !== null, state: home ? "home" : p.value ? "away" : "unknown", last: p.value ? last : null };
  });
}

export function presenceRoutes(app) {
  app.get("/api/presence", async (req) => {
    const [people, { searching, devices }, mine] = await Promise.all([
      whoIsHome(), homeDevices(), all("SELECT kind, value FROM presence WHERE user_id = ?", req.user.id)]);
    return {
      people, searching, mine: mine[0]?.value ?? null,
      devices: devices.map((d) => ({ ip: d.ip, name: d.name, you: d.ip === req.ip, chosen: !!mine[0] && matches(mine[0], d) }))
        .sort((a, b) => b.chosen - a.chosen || b.you - a.you),
    };
  });
  app.put("/api/presence", async (req) => {
    const device = (await homeDevices()).devices.find((d) => d.ip === req.body?.ip);
    if (!device) throw problem("That device isn’t on the network right now. Try again in a minute.");
    // A MAC or name still fits after the router hands out a new address.
    const [kind, value] = device.mac ? ["mac", device.mac] : device.name ? ["name", device.name] : ["ip", device.ip];
    await run("DELETE FROM presence WHERE user_id = ?", req.user.id);
    await run("INSERT INTO presence (user_id, kind, value, last_seen) VALUES (?,?,?,?)", req.user.id, kind, value, Date.now());
    seen.set(req.user.id, Date.now());
    return { ok: "Saved" };
  });
  app.delete("/api/presence", async (req) => {
    await run("DELETE FROM presence WHERE user_id = ?", req.user.id);
    seen.delete(req.user.id);
    return { ok: "Removed" };
  });
}
