import { useData } from "../api";
import { AppGrid, BuiltInApps } from "../app-grid";
import { longDay } from "../dates";
import { EventList, TaskList } from "../items";
import { Link } from "../router";
import { ServerPanel } from "../server-panel";
import type { App, Event, Me, Note, Task } from "../types";
import { Loading, PageHead, useTitle } from "../ui";
import { AppDownloads } from "./get-app";

type Data = { today: string; hour: number; tasks: Task[]; events: Event[]; notes: Note[]; apps: App[] };
export function Home({ me }: { me: Me }) {
  useTitle("Home");
  const { data: d, failed } = useData<Data>("/api/home");
  if (!d) return <Loading failed={failed} />;
  const left = d.tasks.filter((t) => !t.done).length;
  return (
    <>
      <PageHead title={`Good ${d.hour < 12 ? "morning" : d.hour < 18 ? "afternoon" : "evening"}, ${me.username}`}>{longDay(d.today)}</PageHead>
      {d.notes.map((n) => (
        <Link key={n.id} href="/notes" className="notice"><b>{n.title}</b>{n.body && <span className="clip">{n.body}</span>}</Link>
      ))}
      <div className="columns">
        <section className="card">
          <header className="row between"><h2>Today’s tasks</h2><Link href="/tasks">{left ? `${left} left` : "All tasks"}</Link></header>
          {d.tasks.length ? <TaskList tasks={d.tasks} today={d.today} /> : <p className="muted">Nothing to do today.</p>}
        </section>
        <section className="card">
          <header className="row between"><h2>Coming up</h2><Link href="/calendar">Calendar</Link></header>
          {d.events.length ? <EventList events={d.events} today={d.today} showDay /> : <p className="muted">No events planned.</p>}
        </section>
      </div>
      <ServerPanel />
      <section className="stack">
        <header className="row between section-head"><h2>Apps</h2><Link href="/apps">All apps</Link></header>
        <BuiltInApps />
        {d.apps.length > 0 && <AppGrid apps={d.apps} />}
      </section>
      <AppDownloads />
    </>
  );
}
