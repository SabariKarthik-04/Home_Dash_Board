import http from "node:http";
import { inDomain, problem } from "./auth.js";
import { addDays, isDay, today, weekOf } from "./dates.js";
import { all, get, run } from "./db.js";
import { readStats } from "./stats.js";
import { occursOn, tasksFor } from "./tasks.js";

export const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const EVENTS = "SELECT e.*, u.username FROM events e LEFT JOIN users u ON u.id = e.user_id";
const NOTES = "SELECT n.*, u.username FROM notes n LEFT JOIN users u ON u.id = n.user_id";
const APPS = "SELECT * FROM apps ORDER BY LOWER(name)";
const SAVED = { ok: "Saved" }, REMOVED = { ok: "Removed" };

/** Adds the three routes that change a kind of item: create, edit and delete. */
export function editable(app, name, { save, mayChange, beforeDelete }, options = {}) {
  const check = async (req) => { if (mayChange) await mayChange(req); return Number(req.params.id); };
  app.post(`/api/${name}`, options, async (req) => { await save(null, req.body ?? {}, req.user); return SAVED; });
  app.put(`/api/${name}/:id`, options, async (req) => { await save(await check(req), req.body ?? {}, req.user); return SAVED; });
  app.delete(`/api/${name}/:id`, options, async (req) => {
    const id = await check(req);
    await beforeDelete?.(id);
    await run(`DELETE FROM ${name} WHERE id = ?`, id);
    return REMOVED;
  });
}
/** Notes and messages belong to whoever wrote them. Admins can manage all of them. */
export const ownerOrAdmin = (table) => async (req) => {
  const row = await get(`SELECT user_id FROM ${table} WHERE id = ?`, Number(req.params.id));
  if (!row || (req.user.role !== "admin" && row.user_id !== req.user.id)) throw problem("Only the author or an admin can do that.", 403);
};

export function homeRoutes(app, adminOnly) {
  app.get("/api/stats", (req) => readStats(req.user));

  app.get("/api/home", async () => {
    const day = today();
    const [tasks, events, notes, apps] = await Promise.all([
      tasksFor([day]),
      all(`${EVENTS} WHERE e.end_date >= ? ORDER BY e.date, e.time LIMIT 5`, day),
      all(`${NOTES} WHERE n.important = 1 ORDER BY n.updated_at DESC LIMIT 3`),
      all(`${APPS} LIMIT 8`),
    ]);
    return { today: day, hour: new Date().getHours(), tasks: tasks.get(day), events, notes, apps };
  });

  app.get("/api/tasks", async (req) => {
    const now = today();
    const day = isDay(req.query.d) ? req.query.d : now;
    const week = weekOf(day);
    const [byDay, people] = await Promise.all([
      tasksFor(week), all("SELECT id, username FROM users WHERE status = 'approved' ORDER BY username")]);
    return {
      today: now, day, people, tasks: byDay.get(day),
      week: week.map((w) => ({ day: w, open: byDay.get(w).filter((t) => !t.done).length })),
      previous: addDays(day, -7), next: addDays(day, 7),
    };
  });
  editable(app, "tasks", {
    async save(id, b) {
      const title = text(b.title, 200), assignee = Number(b.assignee) || null;
      if (!title) throw problem("Say what needs doing.");
      if (!isDay(b.date)) throw problem("Pick a day.");
      if (!["once", "daily", "weekly"].includes(b.repeat)) throw problem("Pick how often it repeats.");
      if (assignee && !(await get("SELECT id FROM users WHERE id = ? AND status = 'approved'", assignee)))
        throw problem("That person no longer has an account.");
      if (id) await run("UPDATE tasks SET title=?, date=?, `repeat`=?, assignee_id=? WHERE id=?", title, b.date, b.repeat, assignee, id);
      else await run("INSERT INTO tasks (title, date, `repeat`, assignee_id) VALUES (?,?,?,?)", title, b.date, b.repeat, assignee);
    },
  });
  app.put("/api/tasks/:id/done", async (req) => {
    const id = Number(req.params.id), { on, done } = req.body ?? {};
    const task = await get("SELECT date, `repeat` FROM tasks WHERE id = ?", id);
    if (!task || !isDay(on) || !occursOn(task, on)) throw problem("This task has changed. Reload the page.", 409);
    if (done === true) await run("INSERT OR IGNORE INTO task_done VALUES (?,?,?)", id, on, req.user.id);
    else await run("DELETE FROM task_done WHERE task_id = ? AND date = ?", id, on);
    return SAVED;
  });

  app.get("/api/calendar", async (req) => {
    const now = today();
    const day = isDay(req.query.d) ? req.query.d : now;
    const first = `${day.slice(0, 7)}-01`;
    const next = `${addDays(first, 31).slice(0, 7)}-01`;
    const days = [];
    for (let w = weekOf(first)[0]; w < next; w = addDays(w, 7)) days.push(...weekOf(w));
    const events = await all(
      `${EVENTS} WHERE e.date <= ? AND e.end_date >= ? ORDER BY e.time IS NOT NULL, e.time, e.id`, days.at(-1), days[0]);
    return { today: now, day, days, events, previous: `${addDays(first, -1).slice(0, 7)}-01`, next };
  });
  editable(app, "events", {
    async save(id, b, me) {
      const title = text(b.title, 120), details = text(b.details, 1000), time = text(b.time, 5) || null, end = b.end_date || b.date;
      if (!title) throw problem("Give the event a name.");
      if (!isDay(b.date) || !isDay(end)) throw problem("Pick a day.");
      if (end < b.date) throw problem("The last day is before the first day.");
      if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw problem("Enter a time such as 18:30.");
      if (id) await run("UPDATE events SET title=?, date=?, end_date=?, time=?, details=? WHERE id=?", title, b.date, end, time, details, id);
      else await run("INSERT INTO events (title, date, end_date, time, details, user_id) VALUES (?,?,?,?,?,?)", title, b.date, end, time, details, me.id);
    },
  });

  app.get("/api/notes", () => all(`${NOTES} ORDER BY n.important DESC, n.updated_at DESC`));
  editable(app, "notes", {
    mayChange: ownerOrAdmin("notes"),
    async save(id, b, me) {
      const title = text(b.title, 120), body = text(b.body, 5000), important = b.important ? 1 : 0;
      if (!title) throw problem("Give the note a title.");
      if (id) await run("UPDATE notes SET title=?, body=?, important=?, updated_at=? WHERE id=?", title, body, important, Date.now(), id);
      else await run("INSERT INTO notes (title, body, important, user_id, updated_at) VALUES (?,?,?,?,?)", title, body, important, me.id, Date.now());
    },
  });

  app.get("/api/chat", async () => (await all(
    `SELECT m.*, u.username FROM messages m LEFT JOIN users u ON u.id = m.user_id ORDER BY m.id DESC LIMIT 200`)).reverse());
  app.post("/api/chat", async (req) => {
    const body = text(req.body?.body, 2000);
    if (!body) throw problem("Write a message first.");
    await run("INSERT INTO messages (user_id, body, created_at) VALUES (?,?,?)", req.user.id, body, Date.now());
    return { ok: "Sent" };
  });
  app.delete("/api/chat/:id", async (req) => {
    await ownerOrAdmin("messages")(req);
    await run("DELETE FROM messages WHERE id = ?", Number(req.params.id));
    return REMOVED;
  });

  app.get("/api/apps", () => all(APPS));
  app.get("/api/apps/status", async (req) => appStatus(await all(APPS), Number(req.host.match(/:(\d+)$/)?.[1] ?? 80)));
  editable(app, "apps", {
    async save(id, b) {
      const name = text(b.name, 60), description = text(b.description, 140), embed = b.embed ? 1 : 0, raw = text(b.url, 2000);
      // An app behind the same nginx, such as /remote/, works at whichever address someone uses for the dashboard.
      const samePlace = raw.startsWith("/");
      let url;
      try {
        url = samePlace ? new URL(raw, "http://here") : new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`);
      } catch {
        throw problem("Enter a full address, such as http://192.168.1.10:8096.");
      }
      if (samePlace && (url.host !== "here" || url.pathname === "/")) throw problem("Enter a path, such as /remote/, or a full address.");
      const address = samePlace ? url.pathname + url.search : url.href;
      if (!name) throw problem("Give the app a name.");
      if (!/^https?:$/.test(url.protocol)) throw problem("The address must start with http:// or https://.");
      if (id) await run("UPDATE apps SET name=?, url=?, description=?, embed=? WHERE id=?", name, address, description, embed, id);
      else await run("INSERT INTO apps (name, url, description, embed) VALUES (?,?,?,?)", name, address, description, embed);
    },
  }, adminOnly);
}

/** What nginx answers when the app behind it isn't running. */
const working = (status) => status < 502 || status > 504;
/** Names under HOME_DOMAIN are on this device, and Android may not be able to look them up itself. */
const answersHere = (url) => new Promise((resolve) => {
  const req = http.get({ host: "127.0.0.1", port: url.port || 80, path: url.pathname, headers: { host: url.host }, timeout: 3000 },
    (res) => { res.destroy(); resolve(working(res.statusCode)); });
  req.on("timeout", () => req.destroy());
  req.on("error", () => resolve(false));
});
/** Any other answer counts as running, including a login page or a self-signed certificate. */
async function isUp(url, port) {
  if (url.startsWith("/")) return answersHere(new URL(url, `http://127.0.0.1:${port}`));
  const address = new URL(url);
  if (address.protocol === "http:" && inDomain(address.hostname) && await answersHere(address)) return true;
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(3000) });
    await res.body?.cancel();
    return working(res.status);
  } catch (e) {
    return /CERT|SIGNATURE/.test(String(e.cause?.code ?? ""));
  }
}
let cached;
function appStatus(apps, port) {
  const key = port + apps.map((a) => `${a.id} ${a.url}`).join("|");
  if (cached?.key !== key || Date.now() - cached.at > 15_000)
    cached = { key, at: Date.now(), result: Promise.all(apps.map(async (a) => [a.id, await isUp(a.url, port)])).then(Object.fromEntries) };
  return cached.result;
}
