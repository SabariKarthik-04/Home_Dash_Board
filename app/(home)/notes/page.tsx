import type { Metadata } from "next";
import { ActionButton, FormDialog } from "@/components/forms";
import { Icon } from "@/components/icon";
import { removeNote, saveNote } from "@/lib/actions/home";
import { requireUser } from "@/lib/auth";
import { all } from "@/lib/db";
import type { Note } from "@/lib/types";

export const metadata: Metadata = { title: "Notes" };
function NoteForm({ note }: { note?: Note }) {
  return (
    <FormDialog action={saveNote.bind(null, note?.id ?? null)} title={note ? "Edit note" : "Add a note"} submit="Save note"
      className={note ? "text-button" : "button primary"} trigger={note ? "Edit" : <><Icon name="plus" size={16} />Add note</>}>
      <label>Title<input name="title" required maxLength={120} defaultValue={note?.title} /></label>
      <label>Note<textarea name="body" rows={6} maxLength={5000} defaultValue={note?.body} /></label>
      <label className="tick"><input type="checkbox" name="important" defaultChecked={!!note?.important} />Important: show it on everyone’s home page</label>
    </FormDialog>
  );
}
export default async function Notes() {
  const me = await requireUser();
  const notes = await all<Note>(
    `SELECT n.*, u.username FROM notes n LEFT JOIN users u ON u.id = n.user_id ORDER BY n.important DESC, n.updated_at DESC`);
  return (
    <>
      <header className="page-head">
        <div><h1>Notes</h1><p className="muted">Things everyone at home should know.</p></div>
        <NoteForm />
      </header>
      {!notes.length && <p className="card muted">No notes yet. Add the Wi-Fi details, bin days or emergency numbers.</p>}
      <div className="notes">
        {notes.map((n) => (
          <article key={n.id} className="card">
            {!!n.important && <span className="level high">Important</span>}
            <h2>{n.title}</h2>
            {n.body && <p className="text">{n.body}</p>}
            <footer className="row between">
              <span className="muted small">{n.username ?? "Former member"} · {new Date(n.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
              {(me.role === "admin" || n.user_id === me.id) && (
                <div className="row actions">
                  <NoteForm note={n} />
                  <ActionButton className="text-button" action={removeNote.bind(null, n.id)} confirm="Delete this note for everyone?">Delete</ActionButton>
                </div>
              )}
            </footer>
          </article>
        ))}
      </div>
    </>
  );
}
