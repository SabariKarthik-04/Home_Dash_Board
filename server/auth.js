import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { get, run } from "./db.js";
import { macFor } from "./network.js";

const COOKIE = "home_session";
const DEVICE = "home_device";
const MONTH = 30 * 24 * 60 * 60;
const derive = promisify(scrypt);
const sha = (t) => createHash("sha256").update(t).digest("hex");
// Home servers usually run on plain http, where a secure cookie would be dropped.
const plain = { path: "/" };
// With HOME_DOMAIN, a sign-in also counts at names under it, such as remote.myhome.local.
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(process.env.HOME_DOMAIN ?? "") ? process.env.HOME_DOMAIN.toLowerCase() : null;
export const inDomain = (host) => !!DOMAIN && (host.toLowerCase() === DOMAIN || host.toLowerCase().endsWith(`.${DOMAIN}`));
const cookie = (maxAge) => ({ httpOnly: true, sameSite: "lax", secure: process.env.COOKIE_SECURE === "1", path: "/", maxAge });

/** Runs jobs one after another, for checks that must still be true when the change is made. */
export function oneAtATime() {
  let queue = Promise.resolve();
  return (work) => {
    const result = queue.then(work);
    queue = result.catch(() => {});
    return result;
  };
}

/** A problem to show the person, rather than a crash. */
export function problem(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode, expose: true });
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await derive(password, salt, 64)).toString("hex")}`;
}
export async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(await derive(password, salt, 64), Buffer.from(hash, "hex"));
}

export async function startSession(reply, userId) {
  const token = randomBytes(32).toString("base64url");
  await run("DELETE FROM sessions WHERE expires_at < ?", Date.now());
  await run("INSERT INTO sessions VALUES (?, ?, ?)", sha(token), userId, Date.now() + MONTH * 1000);
  if (inDomain(reply.request.hostname)) {
    reply.clearCookie(COOKIE, plain); // from before HOME_DOMAIN was set
    shareSession(reply, token);
  } else reply.setCookie(COOKIE, token, cookie(MONTH));
}
/** Lets the other names use this sign-in. Also called for people who signed in before HOME_DOMAIN was set. */
export function shareSession(reply, token = reply.request.cookies[COOKIE]) {
  if (inDomain(reply.request.hostname)) reply.setCookie(COOKIE, token, { ...cookie(MONTH), domain: DOMAIN });
}
export async function endSession(req, reply) {
  const token = req.cookies[COOKIE];
  if (token) await run("DELETE FROM sessions WHERE token_hash = ?", sha(token));
  reply.clearCookie(COOKIE, plain);
  if (inDomain(req.hostname)) reply.clearCookie(COOKIE, { ...plain, domain: DOMAIN });
}

/** Checked against the database every time, so blocking someone takes effect at once. */
export async function currentUser(req) {
  const token = req.cookies[COOKIE];
  if (!token) return null;
  const user = await get(
    `SELECT u.id, u.username, u.mac, u.role, u.last_seen FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 'approved'`, sha(token), Date.now());
  // Other home apps check sign-ins from this machine, which says nothing about where the person is.
  if (user && !req.headers["x-home-app"] && Date.now() - (user.last_seen ?? 0) > 30_000)
    await run("UPDATE users SET last_seen = ?, last_ip = ? WHERE id = ?", Date.now(), req.ip, user.id);
  return user ?? null;
}

/** Who is visiting: their MAC if the system reveals it, and a code kept in their browser. */
export async function visitor(req, reply) {
  let device = req.cookies[DEVICE];
  if (!/^[0-9a-f]{32}$/.test(device ?? "")) {
    device = randomBytes(16).toString("hex");
    reply.setCookie(DEVICE, device, cookie(MONTH * 24));
  }
  return { ip: req.ip, mac: await macFor(req.ip), device };
}
/** Short form for people to read. The full code stays in the cookie. */
export const deviceLabel = (device) => device?.slice(0, 8).toUpperCase().replace(/(.{4})/, "$1-") ?? null;

const attempts = new Map();
/** Counts a try before the slow password check, so parallel guesses can't slip through. */
export function limitAttempts(key, limit = 10) {
  const now = Date.now();
  for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
  const a = attempts.get(key) ?? { count: 0, until: now + 10 * 60_000 };
  a.count++;
  attempts.set(key, a);
  if (a.count > limit) throw problem("Too many attempts. Wait ten minutes and try again.", 429);
}
export const clearAttempts = (key) => attempts.delete(key);
