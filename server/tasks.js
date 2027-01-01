import { all } from "./db.js";
import { today, weekday } from "./dates.js";

export const occursOn = (t, day) =>
  t.repeat === "once" ? t.date === day : day >= t.date && (t.repeat === "daily" || weekday(t.date) === weekday(day));

/** Day → the tasks on that day, open ones first. */
export async function tasksFor(days) {
  const [tasks, finished] = await Promise.all([
    all("SELECT t.*, u.username AS assignee FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id ORDER BY t.id"),
    all("SELECT d.task_id, d.date, u.username FROM task_done d LEFT JOIN users u ON u.id = d.user_id"),
  ]);
  const done = new Map(finished.map((d) => [`${d.task_id}|${d.date}`, d]));
  const now = today();
  const make = (t, on) => {
    const d = done.get(`${t.id}|${on}`);
    return { ...t, on, done: !!d, doneBy: d?.username ?? null, overdue: !d && on < now };
  };
  return new Map(days.map((day) => {
    const list = tasks.filter((t) => occursOn(t, day)).map((t) => make(t, day));
    // Unfinished one-off tasks follow you to today until someone does them.
    const late = day === now
      ? tasks.filter((t) => t.repeat === "once" && t.date < now).map((t) => make(t, t.date)).filter((t) => !t.done)
      : [];
    return [day, [...late, ...list].sort((a, b) => Number(a.done) - Number(b.done))];
  }));
}
