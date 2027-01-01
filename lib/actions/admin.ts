"use server";
import { revalidatePath } from "next/cache";
import { hashPassword, requireAdmin } from "@/lib/auth";
import { run } from "@/lib/db";
import type { FormState } from "@/lib/types";

// Admins can't act on their own account here, so there is always one admin left.
const SELF = { error: "You can’t change your own account here." };
const done = (ok: string): FormState => {
  revalidatePath("/", "layout");
  return { ok };
};

export async function setStatus(id: number, status: "approved" | "blocked"): Promise<FormState> {
  const me = await requireAdmin();
  if (id === me.id) return SELF;
  if (status !== "approved" && status !== "blocked") return { error: "Unknown status." };
  await run("UPDATE users SET status = ? WHERE id = ?", status, id);
  if (status === "blocked") await run("DELETE FROM sessions WHERE user_id = ?", id);
  return done("Saved");
}
export async function setRole(id: number, role: "admin" | "member"): Promise<FormState> {
  const me = await requireAdmin();
  if (id === me.id) return SELF;
  if (role !== "admin" && role !== "member") return { error: "Unknown role." };
  await run("UPDATE users SET role = ? WHERE id = ?", role, id);
  return done("Saved");
}
export async function removeUser(id: number): Promise<FormState> {
  const me = await requireAdmin();
  if (id === me.id) return SELF;
  await run("DELETE FROM users WHERE id = ?", id);
  return done("Removed");
}
export async function resetPassword(id: number, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  if (id === me.id) return SELF;
  const password = String(form.get("password") ?? "");
  if (password.length < 8 || password.length > 200) return { error: "Use at least 8 characters." };
  await run("UPDATE users SET password_hash = ? WHERE id = ?", await hashPassword(password), id);
  await run("DELETE FROM sessions WHERE user_id = ?", id);
  return done("Password reset");
}

export async function saveApp(id: number | null, form: FormData): Promise<FormState> {
  await requireAdmin();
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const description = String(form.get("description") ?? "").trim().slice(0, 140);
  const embed = form.get("embed") ? 1 : 0;
  let url: URL;
  try {
    const raw = String(form.get("url") ?? "").trim();
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`);
  } catch {
    return { error: "Enter a full address, such as http://192.168.1.10:8096." };
  }
  if (!name) return { error: "Give the app a name." };
  if (!/^https?:$/.test(url.protocol)) return { error: "The address must start with http:// or https://." };
  if (id) await run("UPDATE apps SET name=?, url=?, description=?, embed=? WHERE id=?", name, url.href, description, embed, id);
  else await run("INSERT INTO apps (name, url, description, embed) VALUES (?,?,?,?)", name, url.href, description, embed);
  return done("Saved");
}
export async function removeApp(id: number): Promise<FormState> {
  await requireAdmin();
  await run("DELETE FROM apps WHERE id = ?", id);
  return done("Removed");
}
