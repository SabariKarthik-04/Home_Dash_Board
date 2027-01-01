import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { get, run } from "./db";
import type { User } from "./types";

const COOKIE = "home_session";
const MONTH = 30 * 24 * 60 * 60;
const derive = promisify(scrypt) as (p: string, s: string, n: number) => Promise<Buffer>;
const sha = (t: string) => createHash("sha256").update(t).digest("hex");

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await derive(password, salt, 64)).toString("hex")}`;
}
export async function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(await derive(password, salt, 64), Buffer.from(hash, "hex"));
}

export async function startSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  await run("DELETE FROM sessions WHERE expires_at < ?", Date.now());
  await run("INSERT INTO sessions VALUES (?, ?, ?)", sha(token), userId, Date.now() + MONTH * 1000);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    // Home servers usually run on plain http, where a secure cookie would be dropped.
    secure: process.env.COOKIE_SECURE === "1",
    path: "/",
    maxAge: MONTH,
  });
}
export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await run("DELETE FROM sessions WHERE token_hash = ?", sha(token));
  jar.delete(COOKIE);
}

/** Checked against the database every time, so blocking someone takes effect at once. */
export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const user = await get<User>(
    `SELECT u.id, u.username, u.mac, u.last_mac, u.last_ip, u.role, u.status, u.created_at, u.last_seen
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 'approved'`,
    sha(token), Date.now(),
  );
  if (!user) return null;
  if (Date.now() - (user.last_seen ?? 0) > 30_000)
    await run("UPDATE users SET last_seen = ? WHERE id = ?", Date.now(), user.id);
  return user;
});
export async function requireUser() {
  return (await currentUser()) ?? redirect("/login");
}
export async function requireAdmin() {
  const user = await requireUser();
  return user.role === "admin" ? user : redirect("/");
}
