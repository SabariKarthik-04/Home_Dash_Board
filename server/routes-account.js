import {
  checkPassword, clearAttempts, currentUser, deviceLabel, endSession, hashPassword, limitAttempts, problem, startSession, visitor,
} from "./auth.js";
import { all, get, run } from "./db.js";

const NO_USER = `${"0".repeat(32)}:${"0".repeat(128)}`;
const str = (v) => (typeof v === "string" ? v : "");
function newPassword(v) {
  if (str(v).length < 8 || v.length > 200) throw problem("Use at least 8 characters for the password.");
  return v;
}

// One registration at a time, so two people can't both become the first admin
// or take the same username between the check and the insert.
let queue = Promise.resolve();
function oneAtATime(work) {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}

export function publicRoutes(app) {
  app.get("/api/session", async (req) => {
    const user = await currentUser(req);
    if (!user) return { user: null };
    const waiting = user.role === "admin" ? Number((await get("SELECT count(*) AS n FROM users WHERE status = 'pending'")).n) : 0;
    return { user: { id: user.id, username: user.username, role: user.role, mac: user.mac }, waiting };
  });

  app.get("/api/visitor", async (req, reply) => {
    const { ip, mac, device } = await visitor(req, reply);
    return { ip, mac, device: deviceLabel(device), first: !(await get("SELECT id FROM users LIMIT 1")) };
  });

  app.post("/api/login", async (req, reply) => {
    const username = str(req.body?.username).trim();
    const password = str(req.body?.password).slice(0, 200);
    limitAttempts(`login:${req.ip}`);
    const user = await get("SELECT * FROM users WHERE username = ?", username);
    const correct = await checkPassword(password, user?.password_hash ?? NO_USER);
    if (!user || !correct) throw problem("That username and password don’t match.");
    clearAttempts(`login:${req.ip}`);
    if (user.status === "pending") throw problem("Your account is waiting for an admin to approve it.", 403);
    if (user.status === "blocked") throw problem("An admin has blocked this account.", 403);
    const { ip, mac, device } = await visitor(req, reply);
    await run("UPDATE users SET last_mac = COALESCE(?, last_mac), last_ip = ?, device = ? WHERE id = ?", mac, ip, device, user.id);
    await startSession(reply, user.id);
    return { ok: "Signed in" };
  });

  app.post("/api/register", async (req, reply) => {
    const username = str(req.body?.username).trim();
    if (!/^[\p{L}\p{N}_.-]{2,24}$/u.test(username))
      throw problem("Use 2 to 24 letters, numbers, dots, dashes or underscores for the username.");
    const password = newPassword(req.body?.password);
    if (password !== req.body?.confirm) throw problem("The two passwords don’t match.");
    limitAttempts(`register:${req.ip}`);
    // The MAC comes from the server's own lookup, never from the form.
    const { ip, mac, device } = await visitor(req, reply);
    const blocked = await get(
      "SELECT id FROM users WHERE status = 'blocked' AND (device = ? OR mac = ? OR last_mac = ?) LIMIT 1", device, mac, mac);
    if (blocked) throw problem("An admin has blocked this device.", 403);

    const hash = await hashPassword(password);
    const { id, first } = await oneAtATime(async () => {
      if (await get("SELECT id FROM users WHERE username = ?", username)) throw problem("That username is taken.");
      // Whoever sets the dashboard up is its admin. Everyone after that needs approval.
      const isFirst = !(await get("SELECT id FROM users LIMIT 1"));
      const newId = await run(
        `INSERT INTO users (username, password_hash, mac, last_mac, last_ip, device, role, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        username, hash, mac, mac, ip, device, isFirst ? "admin" : "member", isFirst ? "approved" : "pending", Date.now());
      return { id: newId, first: isFirst };
    });
    if (first) await startSession(reply, id);
    return { ok: "Registered", signedIn: first };
  });

  app.post("/api/logout", async (req, reply) => {
    await endSession(req, reply);
    return { ok: "Signed out" };
  });
}

export function accountRoutes(app) {
  app.post("/api/password", async (req, reply) => {
    limitAttempts(`password:${req.user.id}`);
    const { password_hash: current } = await get("SELECT password_hash FROM users WHERE id = ?", req.user.id);
    if (!(await checkPassword(str(req.body?.current).slice(0, 200), current))) throw problem("Your current password isn’t right.");
    await run("UPDATE users SET password_hash = ? WHERE id = ?", await hashPassword(newPassword(req.body?.password)), req.user.id);
    await run("DELETE FROM sessions WHERE user_id = ?", req.user.id);
    await startSession(reply, req.user.id);
    return { ok: "Password changed. Other devices have been signed out." };
  });
}

/** Everything here is for admins. They can't act on themselves, so there is always one admin left. */
export function userRoutes(app) {
  app.get("/api/users", async () =>
    (await all("SELECT id, username, mac, last_mac, last_ip, device, role, status, created_at, last_seen FROM users ORDER BY username"))
      .map((u) => ({ ...u, device: deviceLabel(u.device) })));

  const other = (req) => {
    const id = Number(req.params.id);
    if (id === req.user.id) throw problem("You can’t change your own account here.");
    return id;
  };
  app.put("/api/users/:id", async (req) => {
    const id = other(req);
    const { status, role, password } = req.body ?? {};
    if (status !== undefined) {
      if (!["approved", "blocked"].includes(status)) throw problem("Unknown status.");
      await run("UPDATE users SET status = ? WHERE id = ?", status, id);
    }
    if (role !== undefined) {
      if (!["admin", "member"].includes(role)) throw problem("Unknown role.");
      await run("UPDATE users SET role = ? WHERE id = ?", role, id);
    }
    if (password !== undefined)
      await run("UPDATE users SET password_hash = ? WHERE id = ?", await hashPassword(newPassword(password)), id);
    if (password !== undefined || status === "blocked") await run("DELETE FROM sessions WHERE user_id = ?", id);
    return { ok: "Saved" };
  });
  app.delete("/api/users/:id", async (req) => {
    await run("DELETE FROM users WHERE id = ?", other(req));
    return { ok: "Removed" };
  });
}
