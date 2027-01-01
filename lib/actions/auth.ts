"use server";
import { redirect } from "next/navigation";
import { checkPassword, endSession, hashPassword, requireUser, startSession } from "@/lib/auth";
import { get, run } from "@/lib/db";
import { visitor } from "@/lib/net";
import type { FormState, User } from "@/lib/types";

const attempts = new Map<string, { count: number; until: number }>();
/** Counts a try before the slow password check, so parallel guesses can't slip through. */
function tooMany(key: string, limit = 10) {
  const now = Date.now();
  for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
  const a = attempts.get(key) ?? { count: 0, until: now + 10 * 60_000 };
  a.count++;
  attempts.set(key, a);
  return a.count > limit;
}
const WAIT = "Too many attempts. Wait ten minutes and try again.";
const NO_USER = `${"0".repeat(32)}:${"0".repeat(128)}`;

// One registration at a time, so two people can't both become the first admin
// or take the same username between the check and the insert.
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}

export async function login(form: FormData): Promise<FormState> {
  const username = String(form.get("username") ?? "").trim();
  const password = String(form.get("password") ?? "").slice(0, 200);
  const { ip, mac } = await visitor();
  if (tooMany(`login:${ip}`)) return { error: WAIT };

  const user = await get<User & { password_hash: string }>("SELECT * FROM users WHERE username = ?", username);
  const correct = await checkPassword(password, user?.password_hash ?? NO_USER);
  if (!user || !correct) return { error: "That username and password don’t match." };
  attempts.delete(`login:${ip}`);
  if (user.status === "pending") return { error: "Your account is waiting for an admin to approve it." };
  if (user.status === "blocked") return { error: "An admin has blocked this account." };

  await run("UPDATE users SET last_mac = COALESCE(?, last_mac), last_ip = ? WHERE id = ?", mac, ip, user.id);
  await startSession(user.id);
  redirect("/");
}

export async function register(form: FormData): Promise<FormState> {
  const username = String(form.get("username") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!/^[\p{L}\p{N}_.-]{2,24}$/u.test(username))
    return { error: "Use 2 to 24 letters, numbers, dots, dashes or underscores for the username." };
  if (password.length < 8 || password.length > 200) return { error: "Use at least 8 characters for the password." };
  if (password !== form.get("confirm")) return { error: "The two passwords don’t match." };

  // The MAC comes from the server's own lookup, never from the form.
  const { ip, mac } = await visitor();
  if (tooMany(`register:${ip}`)) return { error: WAIT };
  if (mac && await get("SELECT 1 FROM users WHERE status = 'blocked' AND (mac = ? OR last_mac = ?)", mac, mac))
    return { error: "An admin has blocked this device." };

  const hash = await hashPassword(password);
  const created = await oneAtATime(async () => {
    if (await get("SELECT 1 FROM users WHERE username = ?", username)) return null;
    // Whoever sets the dashboard up is its admin. Everyone after that needs approval.
    const first = !(await get("SELECT 1 FROM users LIMIT 1"));
    const { insertId } = await run(
      `INSERT INTO users (username, password_hash, mac, last_mac, last_ip, role, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      username, hash, mac, mac, ip, first ? "admin" : "member", first ? "approved" : "pending", Date.now(),
    );
    return { first, insertId };
  });
  if (!created) return { error: "That username is taken." };
  if (created.first) {
    await startSession(created.insertId);
    redirect("/");
  }
  redirect("/login?registered=1");
}

export async function logout(): Promise<FormState> {
  await endSession();
  redirect("/login");
}

export async function changePassword(form: FormData): Promise<FormState> {
  const user = await requireUser();
  if (tooMany(`password:${user.id}`)) return { error: WAIT };
  const next = String(form.get("password") ?? "");
  const { password_hash } = (await get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", user.id))!;
  if (!(await checkPassword(String(form.get("current") ?? "").slice(0, 200), password_hash)))
    return { error: "Your current password isn’t right." };
  if (next.length < 8 || next.length > 200) return { error: "Use at least 8 characters for the new password." };
  await run("UPDATE users SET password_hash = ? WHERE id = ?", await hashPassword(next), user.id);
  await run("DELETE FROM sessions WHERE user_id = ?", user.id);
  await startSession(user.id);
  return { ok: "Password changed. Other devices have been signed out." };
}
