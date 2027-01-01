import { send, useData } from "../api";
import type { Me, Note } from "../types";
import { ActionButton, AddLabel, FormDialog, Loading, PageHead, useTitle } from "../ui";

function NoteForm({ note }: { note?: Note }) {
  return (
    <FormDialog action={(v) => (note ? send("PUT", `/api/notes/${note.id}`, v) : send("POST", "/api/notes", v))}
      title={note ? "Edit note" : "Add a note"} submit="Save note"
      className={note ? "text-button" : "button primary"} trigger={note ? "Edit" : <AddLabel>Add note</AddLabel>}>
      <label>Title<input name="title" required maxLength={120} defaultValue={note?.title} /></label>
      <label>Note<textarea name="body" rows={6} maxLength={5000} defaultValue={note?.body} /></label>
      <label className="tick"><input type="checkbox" name="important" defaultChecked={!!note?.important} />Important: show it on everyone’s home page</label>
    </FormDialog>
  );
}
export function Notes({ me }: { me: Me }) {
  useTitle("Notes");
  const { data: notes, failed } = useData<Note[]>("/api/notes");
  return (
    <>
      <PageHead title="Notes" action={<NoteForm />}>Things everyone at home should know.</PageHead>
      {!notes && <Loading failed={failed} />}
      {notes?.length === 0 && <p className="card muted">No notes yet. Add the Wi-Fi details, bin days or emergency numbers.</p>}
      <div className="notes">
        {notes?.map((n) => (
          <article key={n.id} className="card">
            {!!n.important && <span className="level high">Important</span>}
            <h2>{n.title}</h2>
            {n.body && <p className="text">{n.body}</p>}
            <footer className="row between">
              <span className="muted small">{n.username ?? "Former member"} · {new Date(n.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
              {(me.role === "admin" || n.user_id === me.id) && (
                <div className="row actions">
                  <NoteForm note={n} />
                  <ActionButton className="text-button" action={() => send("DELETE", `/api/notes/${n.id}`)} confirm="Delete this note for everyone?">Delete</ActionButton>
                </div>
              )}
            </footer>
          </article>
        ))}
      </div>
    </>
  );
}
