import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { TaskForm, TaskList } from "@/components/items";
import { requireUser } from "@/lib/auth";
import { addDays, format, isDay, longDay, today, weekOf } from "@/lib/dates";
import { tasksFor } from "@/lib/tasks";

export const metadata: Metadata = { title: "Tasks" };
export default async function Tasks({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  await requireUser();
  const { d } = await searchParams;
  const now = today();
  const day = isDay(d) ? d : now;
  const week = weekOf(day);
  const byDay = await tasksFor(week);
  const tasks = byDay.get(day)!;
  return (
    <>
      <header className="page-head">
        <div><h1>Tasks</h1><p className="muted">{day === now ? `Today, ${longDay(day)}` : longDay(day)}</p></div>
        <TaskForm key={day} day={day} />
      </header>
      <nav className="week" aria-label="Pick a day">
        <Link className="icon-button" href={`/tasks?d=${addDays(day, -7)}`} aria-label="Previous week"><Icon name="left" /></Link>
        {week.map((w) => {
          const open = byDay.get(w)!.filter((t) => !t.done).length;
          return (
            <Link key={w} href={`/tasks?d=${w}`} aria-current={w === day ? "date" : undefined} className={w === now ? "now" : ""}
              aria-label={`${longDay(w)}, ${open} to do`}>
              <span className="small">{format(w, { weekday: "short" })}</span><b>{format(w, { day: "numeric" })}</b>
              <i className={open ? "dot busy" : "dot none"} />
            </Link>
          );
        })}
        <Link className="icon-button" href={`/tasks?d=${addDays(day, 7)}`} aria-label="Next week"><Icon name="right" /></Link>
      </nav>
      <section className="card">
        {tasks.length ? <TaskList tasks={tasks} editable /> : <p className="muted">No tasks for this day.</p>}
      </section>
    </>
  );
}
