import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { EventForm, EventList } from "@/components/items";
import { requireUser } from "@/lib/auth";
import { addDays, format, isDay, longDay, today, weekOf } from "@/lib/dates";
import { all } from "@/lib/db";
import type { Event } from "@/lib/types";

export const metadata: Metadata = { title: "Calendar" };
export default async function Calendar({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  await requireUser();
  const { d } = await searchParams;
  const now = today();
  const day = isDay(d) ? d : now;
  const month = day.slice(0, 7);
  const first = `${month}-01`;
  const previous = `${addDays(first, -1).slice(0, 7)}-01`;
  const next = `${addDays(first, 31).slice(0, 7)}-01`;
  const days: string[] = [];
  for (let w = weekOf(first)[0]; w < next; w = addDays(w, 7)) days.push(...weekOf(w));

  const events = await all<Event>(
    `SELECT e.*, u.username FROM events e LEFT JOIN users u ON u.id = e.user_id
     WHERE e.date <= ? AND e.end_date >= ? ORDER BY e.time IS NOT NULL, e.time, e.id`, days.at(-1)!, days[0]);
  const on = (x: string) => events.filter((e) => e.date <= x && e.end_date >= x);
  return (
    <>
      <header className="page-head">
        <div><h1>{format(first, { month: "long", year: "numeric" })}</h1><p className="muted">Everyone at home sees this calendar.</p></div>
        <EventForm key={day} day={day} />
      </header>
      <div className="calendar-layout">
        <section className="card">
          <nav className="row between" aria-label="Month">
            <Link className="icon-button" href={`/calendar?d=${previous}`} aria-label="Previous month"><Icon name="left" /></Link>
            <Link href="/calendar">Today</Link>
            <Link className="icon-button" href={`/calendar?d=${next}`} aria-label="Next month"><Icon name="right" /></Link>
          </nav>
          <div className="month">
            {days.slice(0, 7).map((x) => <span key={x} className="muted small weekday" aria-hidden="true">{format(x, { weekday: "short" })}</span>)}
            {days.map((x) => {
              const list = on(x);
              return (
                <Link key={x} href={`/calendar?d=${x}`} scroll={false} aria-current={x === day ? "date" : undefined}
                  className={`${x.startsWith(month) ? "" : "outside"} ${x === now ? "now" : ""}`}
                  aria-label={`${longDay(x)}, ${list.length} ${list.length === 1 ? "event" : "events"}`}>
                  <b>{Number(x.slice(8))}</b>
                  {list.length > 0 && <i className="dot busy" />}
                  {list.slice(0, 2).map((e) => <span key={e.id} className="pill">{e.title}</span>)}
                  {list.length > 2 && <span className="more muted">+{list.length - 2} more</span>}
                </Link>
              );
            })}
          </div>
        </section>
        <section className="card">
          <h2>{longDay(day)}</h2>
          {on(day).length ? <EventList events={on(day)} editable /> : <p className="muted">Nothing planned.</p>}
        </section>
      </div>
    </>
  );
}
