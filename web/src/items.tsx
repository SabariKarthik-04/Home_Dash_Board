import { send } from "./api";
import { relativeDay } from "./dates";
import { Icon } from "./icon";
import type { Event, Person, Task } from "./types";
import { ActionButton, AddLabel, FormDialog } from "./ui";

const save = (name: string, id?: number) => (values: Record<string, string>) =>
  id ? send("PUT", `/api/${name}/${id}`, values) : send("POST", `/api/${name}`, values);

export function TaskForm({ task, day, people }: { task?: Task; day: string; people: Person[] }) {
  return (
    <FormDialog action={save("tasks", task?.id)} title={task ? "Edit task" : "Add a task"} submit="Save task"
      className={task ? "text-button" : "button primary"} trigger={task ? "Edit" : <AddLabel>Add task</AddLabel>}>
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

/** Pass `people` to allow editing. */
export function TaskList({ tasks, today, people }: { tasks: Task[]; today: string; people?: Person[] }) {
  return (
    <ul className="list">
      {tasks.map((t) => (
        <li key={`${t.id}|${t.on}`} className="row">
          <ActionButton role="checkbox" aria-checked={t.done} aria-label={t.title} className="checkbox"
            action={() => send("PUT", `/api/tasks/${t.id}/done`, { on: t.on, done: !t.done })}>
            {t.done && <Icon name="check" size={16} />}
          </ActionButton>
          <div className="grow">
            <span className={t.done ? "struck" : ""}>{t.title}</span>
            <span className="muted small block">
              {t.overdue && <><b className="late">{t.repeat === "once" ? `Due ${relativeDay(t.on, today)}` : "Not done"}</b> · </>}
              {t.done && t.doneBy ? `Done by ${t.doneBy}` : t.assignee ?? "Anyone"}
              {t.repeat !== "once" && (t.repeat === "daily" ? " · every day" : " · every week")}
            </span>
          </div>
          {people && (
            <div className="row actions">
              <TaskForm task={t} day={t.date} people={people} />
              <ActionButton className="text-button" action={() => send("DELETE", `/api/tasks/${t.id}`)}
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
    <FormDialog action={save("events", event?.id)} title={event ? "Edit event" : "Add an event"} submit="Save event"
      className={event ? "text-button" : "button primary"} trigger={event ? "Edit" : <AddLabel>Add event</AddLabel>}>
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

export function EventList({ events, today, showDay, editable }: { events: Event[]; today: string; showDay?: boolean; editable?: boolean }) {
  return (
    <ul className="list">
      {events.map((e) => (
        <li key={e.id} className="row">
          <div className="grow">
            <span>{e.title}</span>
            <span className="muted small block">
              {showDay && `${relativeDay(e.date, today)} · `}{e.time ?? "All day"}
              {e.end_date !== e.date && ` · until ${relativeDay(e.end_date, today)}`}
              {editable && e.username && ` · added by ${e.username}`}
            </span>
            {editable && e.details && <p className="text small">{e.details}</p>}
          </div>
          {editable && (
            <div className="row actions">
              <EventForm event={e} day={e.date} />
              <ActionButton className="text-button" action={() => send("DELETE", `/api/events/${e.id}`)} confirm="Delete this event for everyone?">Delete</ActionButton>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
