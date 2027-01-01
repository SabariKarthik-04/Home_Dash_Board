import Link from "next/link";
import { AppGrid } from "@/components/app-grid";
import { EventList, TaskList } from "@/components/items";
import { ServerPanel } from "@/components/server-panel";
import { requireUser } from "@/lib/auth";
import { longDay, today } from "@/lib/dates";
import { all } from "@/lib/db";
import { tasksFor } from "@/lib/tasks";
import type { App, Event, Note } from "@/lib/types";

export default async function Home() {
  const me = await requireUser();
  const day = today();
  const hour = new Date().getHours();
  const tasks = (await tasksFor([day])).get(day)!;
  const left = tasks.filter((t) => !t.done).length;
  const events = await all<Event>(
    `SELECT e.*, u.username FROM events e LEFT JOIN users u ON u.id = e.user_id
     WHERE e.end_date >= ? ORDER BY e.date, e.time LIMIT 5`, day);
  const notes = await all<Note>(
    `SELECT n.*, u.username FROM notes n LEFT JOIN users u ON u.id = n.user_id
     WHERE n.important = 1 ORDER BY n.updated_at DESC LIMIT 3`);
  const apps = await all<App>("SELECT * FROM apps ORDER BY LOWER(name) LIMIT 8");
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, {me.username}</h1>
          <p className="muted">{longDay(day)}</p>
        </div>
      </header>
      {notes.map((n) => (
        <Link key={n.id} href="/notes" className="notice"><b>{n.title}</b>{n.body && <span className="clip">{n.body}</span>}</Link>
      ))}
      <div className="columns">
        <section className="card">
          <header className="row between"><h2>Today’s tasks</h2><Link href="/tasks">{left ? `${left} left` : "All tasks"}</Link></header>
          {tasks.length ? <TaskList tasks={tasks} /> : <p className="muted">Nothing to do today.</p>}
        </section>
        <section className="card">
          <header className="row between"><h2>Coming up</h2><Link href="/calendar">Calendar</Link></header>
          {events.length ? <EventList events={events} showDay /> : <p className="muted">No events planned.</p>}
        </section>
      </div>
      <ServerPanel />
      {apps.length > 0 && (
        <section>
          <header className="row between section-head"><h2>Apps</h2><Link href="/apps">All apps</Link></header>
          <AppGrid apps={apps} />
        </section>
      )}
    </>
  );
}
