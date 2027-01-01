import "server-only";
import { all } from "./db";
import { today, weekday } from "./dates";

type TaskRow = {
  id: number; title: string; date: string; repeat: "once" | "daily" | "weekly";
  assignee_id: number | null; assignee: string | null;
};
/** One task on one particular day. */
export type Occurrence = TaskRow & { on: string; done: boolean; doneBy: string | null; overdue: boolean };

export const occursOn = (t: Pick<TaskRow, "date" | "repeat">, day: string) =>
  t.repeat === "once" ? t.date === day
  : day >= t.date && (t.repeat === "daily" || weekday(t.date) === weekday(day));

export async function tasksFor(days: string[]): Promise<Map<string, Occurrence[]>> {
  const tasks = await all<TaskRow>(
    "SELECT t.*, u.username AS assignee FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id ORDER BY t.id",
  );
  const done = new Map(
    (await all<{ task_id: number; date: string; username: string | null }>(
      "SELECT d.task_id, d.date, u.username FROM task_done d LEFT JOIN users u ON u.id = d.user_id",
    )).map((d) => [`${d.task_id}|${d.date}`, d]),
  );
  const now = today();
  const make = (t: TaskRow, on: string): Occurrence => {
    const d = done.get(`${t.id}|${on}`);
    return { ...t, on, done: !!d, doneBy: d?.username ?? null, overdue: !d && on < now };
  };
  return new Map(
    days.map((day) => {
      const list = tasks.filter((t) => occursOn(t, day)).map((t) => make(t, day));
      // Unfinished one-off tasks follow you to today until someone does them.
      const late = day === now
        ? tasks.filter((t) => t.repeat === "once" && t.date < now).map((t) => make(t, t.date)).filter((t) => !t.done)
        : [];
      return [day, [...late, ...list].sort((a, b) => Number(a.done) - Number(b.done))];
    }),
  );
}
