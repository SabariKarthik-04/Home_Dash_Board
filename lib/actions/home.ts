"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { isDay } from "@/lib/dates";
import { get, run } from "@/lib/db";
import { occursOn } from "@/lib/tasks";
import type { FormState } from "@/lib/types";

const text = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
const done = (ok: string): FormState => {
  revalidatePath("/", "layout");
  return { ok };
};

export async function saveTask(id: number | null, form: FormData): Promise<FormState> {
  await requireUser();
  const title = text(form, "title", 200);
  const date = form.get("date");
  const repeat = text(form, "repeat", 10);
  const assignee = Number(form.get("assignee")) || null;
  if (!title) return { error: "Say what needs doing." };
  if (!isDay(date)) return { error: "Pick a day." };
  if (!["once", "daily", "weekly"].includes(repeat)) return { error: "Pick how often it repeats." };
  if (assignee && !await get("SELECT 1 FROM users WHERE id = ? AND status = 'approved'", assignee))
    return { error: "That person no longer has an account." };
  if (id) await run("UPDATE tasks SET title=?, date=?, `repeat`=?, assignee_id=? WHERE id=?", title, date, repeat, assignee, id);
  else await run("INSERT INTO tasks (title, date, `repeat`, assignee_id) VALUES (?,?,?,?)", title, date, repeat, assignee);
  return done("Saved");
}
export async function setTaskDone(id: number, on: string, isDone: boolean): Promise<FormState> {
  const me = await requireUser();
  const task = await get<{ date: string; repeat: "once" | "daily" | "weekly" }>("SELECT date, `repeat` FROM tasks WHERE id = ?", id);
  if (!task || !isDay(on) || !occursOn(task, on)) return { error: "This task has changed. Reload the page." };
  if (isDone) await run("INSERT OR IGNORE INTO task_done VALUES (?,?,?)", id, on, me.id);
  else await run("DELETE FROM task_done WHERE task_id = ? AND date = ?", id, on);
  return done("Saved");
}
export async function removeTask(id: number): Promise<FormState> {
  await requireUser();
  await run("DELETE FROM tasks WHERE id = ?", id);
  return done("Removed");
}

export async function saveEvent(id: number | null, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const title = text(form, "title", 120);
  const date = form.get("date");
  const end = form.get("end_date") || date;
  const time = text(form, "time", 5) || null;
  const details = text(form, "details", 1000);
  if (!title) return { error: "Give the event a name." };
  if (!isDay(date) || !isDay(end)) return { error: "Pick a day." };
  if (end < date) return { error: "The last day is before the first day." };
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: "Enter a time such as 18:30." };
  if (id) await run("UPDATE events SET title=?, date=?, end_date=?, time=?, details=? WHERE id=?", title, date, end, time, details, id);
  else await run("INSERT INTO events (title, date, end_date, time, details, user_id) VALUES (?,?,?,?,?,?)", title, date, end, time, details, me.id);
  return done("Saved");
}
export async function removeEvent(id: number): Promise<FormState> {
  await requireUser();
  await run("DELETE FROM events WHERE id = ?", id);
  return done("Removed");
}

/** Notes and messages belong to whoever wrote them. Admins can manage all of them. */
async function owns(table: "notes" | "messages", id: number) {
  const me = await requireUser();
  const row = await get<{ user_id: number | null }>(`SELECT user_id FROM ${table} WHERE id = ?`, id);
  return !!row && (me.role === "admin" || row.user_id === me.id);
}
export async function saveNote(id: number | null, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const title = text(form, "title", 120);
  const body = text(form, "body", 5000);
  const important = form.get("important") ? 1 : 0;
  if (!title) return { error: "Give the note a title." };
  if (id) {
    if (!(await owns("notes", id))) return { error: "Only the author or an admin can edit this note." };
    await run("UPDATE notes SET title=?, body=?, important=?, updated_at=? WHERE id=?", title, body, important, Date.now(), id);
  } else {
    await run("INSERT INTO notes (title, body, important, user_id, updated_at) VALUES (?,?,?,?,?)", title, body, important, me.id, Date.now());
  }
  return done("Saved");
}
export async function removeNote(id: number): Promise<FormState> {
  if (!(await owns("notes", id))) return { error: "Only the author or an admin can delete this note." };
  await run("DELETE FROM notes WHERE id = ?", id);
  return done("Removed");
}

export async function sendMessage(body: string): Promise<FormState> {
  const me = await requireUser();
  const clean = String(body).trim().slice(0, 2000);
  if (!clean) return { error: "Write a message first." };
  await run("INSERT INTO messages (user_id, body, created_at) VALUES (?,?,?)", me.id, clean, Date.now());
  return { ok: "Sent" };
}
export async function removeMessage(id: number): Promise<FormState> {
  if (!(await owns("messages", id))) return { error: "Only the author or an admin can delete this message." };
  await run("DELETE FROM messages WHERE id = ?", id);
  return { ok: "Removed" };
}
