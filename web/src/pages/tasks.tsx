import { useData } from "../api";
import { format, longDay } from "../dates";
import { Icon } from "../icon";
import { TaskForm, TaskList } from "../items";
import { Link, useLocation } from "../router";
import type { Person, Task } from "../types";
import { Loading, PageHead, useTitle } from "../ui";

type Data = { today: string; day: string; tasks: Task[]; people: Person[]; week: { day: string; open: number }[]; previous: string; next: string };
export function Tasks() {
  useTitle("Tasks");
  const { data: d, failed } = useData<Data>(`/api/tasks?d=${encodeURIComponent(useLocation().query.get("d") ?? "")}`);
  if (!d) return <Loading failed={failed} />;
  return (
    <>
      <PageHead title="Tasks" action={<TaskForm day={d.day} people={d.people} />}>
        {d.day === d.today ? `Today, ${longDay(d.day)}` : longDay(d.day)}
      </PageHead>
      <nav className="week" aria-label="Pick a day">
        <Link className="icon-button" href={`/tasks?d=${d.previous}`} aria-label="Previous week"><Icon name="left" /></Link>
        {d.week.map((w) => (
          <Link key={w.day} href={`/tasks?d=${w.day}`} aria-current={w.day === d.day ? "date" : undefined}
            className={w.day === d.today ? "now" : ""} aria-label={`${longDay(w.day)}, ${w.open} to do`}>
            <span className="small">{format(w.day, { weekday: "short" })}</span><b>{format(w.day, { day: "numeric" })}</b>
            <i className={w.open ? "dot busy" : "dot none"} />
          </Link>
        ))}
        <Link className="icon-button" href={`/tasks?d=${d.next}`} aria-label="Next week"><Icon name="right" /></Link>
      </nav>
      <section className="card">
        {d.tasks.length ? <TaskList tasks={d.tasks} today={d.today} people={d.people} /> : <p className="muted">No tasks for this day.</p>}
      </section>
    </>
  );
}
