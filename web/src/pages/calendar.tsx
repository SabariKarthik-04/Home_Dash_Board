import { useData } from "../api";
import { format, longDay } from "../dates";
import { Icon } from "../icon";
import { EventForm, EventList } from "../items";
import { Link, useLocation } from "../router";
import type { Event } from "../types";
import { Loading, PageHead, useTitle } from "../ui";

type Data = { today: string; day: string; days: string[]; events: Event[]; previous: string; next: string };
export function Calendar() {
  useTitle("Calendar");
  const { data: d, failed } = useData<Data>(`/api/calendar?d=${encodeURIComponent(useLocation().query.get("d") ?? "")}`);
  if (!d) return <Loading failed={failed} />;
  const month = d.day.slice(0, 7);
  const on = (x: string) => d.events.filter((e) => e.date <= x && e.end_date >= x);
  return (
    <>
      <PageHead title={format(d.day, { month: "long", year: "numeric" })} action={<EventForm day={d.day} />}>Everyone at home sees this calendar.</PageHead>
      <div className="calendar-layout">
        <section className="card">
          <nav className="row between" aria-label="Month">
            <Link className="icon-button" href={`/calendar?d=${d.previous}`} keepScroll aria-label="Previous month"><Icon name="left" /></Link>
            <Link href="/calendar">Today</Link>
            <Link className="icon-button" href={`/calendar?d=${d.next}`} keepScroll aria-label="Next month"><Icon name="right" /></Link>
          </nav>
          <div className="month">
            {d.days.slice(0, 7).map((x) => <span key={x} className="muted small weekday" aria-hidden="true">{format(x, { weekday: "short" })}</span>)}
            {d.days.map((x) => {
              const list = on(x);
              return (
                <Link key={x} href={`/calendar?d=${x}`} keepScroll aria-current={x === d.day ? "date" : undefined}
                  className={`${x.startsWith(month) ? "" : "outside"} ${x === d.today ? "now" : ""}`}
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
          <h2>{longDay(d.day)}</h2>
          {on(d.day).length ? <EventList events={on(d.day)} today={d.today} editable /> : <p className="muted">Nothing planned.</p>}
        </section>
      </div>
    </>
  );
}
