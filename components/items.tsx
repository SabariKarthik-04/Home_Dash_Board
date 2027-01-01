import { removeEvent, removeTask, saveEvent, saveTask, setTaskDone } from "@/lib/actions/home";
import { cache } from "react";
import { all } from "@/lib/db";
import { relativeDay } from "@/lib/dates";
import type { Occurrence } from "@/lib/tasks";
import type { Event } from "@/lib/types";
import { ActionButton, FormDialog } from "./forms";
import { Icon } from "./icon";

const approvedPeople = cache(() =>
  all<{ id: number; username: string }>("SELECT id, username FROM users WHERE status = 'approved' ORDER BY username"));

export async function TaskForm({ task, day }: { task?: Occurrence; day: string }) {
  const people = await approvedPeople();
  return (
    <FormDialog action={saveTask.bind(null, task?.id ?? null)} title={task ? "Edit task" : "Add a task"} submit="Save task"
      className={task ? "text-button" : "button primary"} trigger={task ? "Edit" : <><Icon name="plus" size={16} />Add task</>}>
      <label>What needs doing<input name="title" required maxLength={200} defaultValue={task?.title} /></label>
      <div className="pair">
        <label>Day<input type="date" name="date" required defaultValue={task?.date ?? day} /></label>
        <label>Repeats
          <select name="repeat" defaultValue={task?.repeat ?? "once"}>
            <option value="once">Doesn’t repeat</option><option value="daily">Every day</option><option value="weekly">Every week</option>
          </select>
        </label>
      </div>
      <label>Who
        <select name="assignee" defaultValue={task?.assignee_id ?? ""}>
          <option value="">Anyone</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.username}</option>)}
        </select>
      </label>
    </FormDialog>
  );
}

export function TaskList({ tasks, editable }: { tasks: Occurrence[]; editable?: boolean }) {
  return (
    <ul className="list">
      {tasks.map((t) => (
        <li key={`${t.id}|${t.on}`} className="row">
          <ActionButton role="checkbox" aria-checked={t.done} aria-label={t.title} className="checkbox" action={setTaskDone.bind(null, t.id, t.on, !t.done)}>
            {t.done && <Icon name="check" size={16} />}
          </ActionButton>
          <div className="grow">
            <span className={t.done ? "struck" : ""}>{t.title}</span>
            <span className="muted small block">
              {t.overdue && <b className="late">{t.repeat === "once" ? `Due ${relativeDay(t.on)}` : "Not done"}</b>}
              {t.overdue && " · "}
              {t.done && t.doneBy ? `Done by ${t.doneBy}` : t.assignee ?? "Anyone"}
              {t.repeat !== "once" && (t.repeat === "daily" ? " · every day" : " · every week")}
            </span>
          </div>
          {editable && (
            <div className="row actions">
              <TaskForm task={t} day={t.date} />
              <ActionButton className="text-button" action={removeTask.bind(null, t.id)}
                confirm={t.repeat === "once" ? "Delete this task?" : "Delete this task and all its repeats?"}>Delete</ActionButton>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export function EventForm({ event, day }: { event?: Event; day: string }) {
  return (
    <FormDialog action={saveEvent.bind(null, event?.id ?? null)} title={event ? "Edit event" : "Add an event"} submit="Save event"
      className={event ? "text-button" : "button primary"} trigger={event ? "Edit" : <><Icon name="plus" size={16} />Add event</>}>
      <label>Event<input name="title" required maxLength={120} defaultValue={event?.title} /></label>
      <div className="pair">
        <label>First day<input type="date" name="date" required defaultValue={event?.date ?? day} /></label>
        <label>Last day (optional)<input type="date" name="end_date" defaultValue={event && event.end_date !== event.date ? event.end_date : ""} /></label>
      </div>
      <label>Time (leave empty for all day)<input type="time" name="time" defaultValue={event?.time ?? ""} /></label>
      <label>Details (optional)<textarea name="details" rows={3} maxLength={1000} defaultValue={event?.details} /></label>
    </FormDialog>
  );
}

export function EventList({ events, showDay, editable }: { events: Event[]; showDay?: boolean; editable?: boolean }) {
  return (
    <ul className="list">
      {events.map((e) => (
        <li key={e.id} className="row">
          <div className="grow">
            <span>{e.title}</span>
            <span className="muted small block">
              {showDay && `${relativeDay(e.date)} · `}{e.time ?? "All day"}
              {e.end_date !== e.date && ` · until ${relativeDay(e.end_date)}`}
              {editable && e.username && ` · added by ${e.username}`}
            </span>
            {editable && e.details && <p className="text small">{e.details}</p>}
          </div>
          {editable && (
            <div className="row actions">
              <EventForm event={e} day={e.date} />
              <ActionButton className="text-button" action={removeEvent.bind(null, e.id)} confirm="Delete this event for everyone?">Delete</ActionButton>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
