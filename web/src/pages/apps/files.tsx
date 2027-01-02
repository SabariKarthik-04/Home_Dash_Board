import { useRef, useState } from "react";
import { refreshAll, send, useData } from "../../api";
import type { Me } from "../../types";
import { ActionButton, Loading, PageHead, useTitle } from "../../ui";

type Shared = { id: number; name: string; size: number; user_id: number | null; username: string | null; created_at: number; viewable: boolean };

export function size(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.max(0, Math.floor(Math.log2(Math.max(1, bytes)) / 10)));
  const n = bytes / 1024 ** i;
  return `${n < 10 && i > 0 ? n.toFixed(1) : Math.round(n)} ${units[i]}`;
}
/** fetch can't report upload progress, so this uses the older request type. */
function upload(file: File, onProgress: (share: number) => void, started: (r: XMLHttpRequest) => void) {
  return new Promise<string | undefined>((resolve) => {
    const r = new XMLHttpRequest();
    r.open("POST", `/api/files?name=${encodeURIComponent(file.name)}`);
    r.setRequestHeader("Content-Type", "application/octet-stream");
    r.upload.onprogress = (e) => onProgress(e.loaded / Math.max(1, e.total));
    r.onload = () => {
      if (r.status === 200) return resolve(undefined);
      try { resolve(JSON.parse(r.responseText).error); } catch { resolve("The upload failed."); }
    };
    r.onerror = () => resolve("The upload was interrupted. Check your connection and try again.");
    r.onabort = () => resolve("Cancelled.");
    started(r);
    r.send(file);
  });
}

export function Files({ me }: { me: Me }) {
  useTitle("File drop");
  const { data, failed } = useData<{ files: Shared[]; limit: number }>("/api/files", 10_000);
  const [current, setCurrent] = useState<{ name: string; share: number; left: number }>();
  const [errors, setErrors] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const request = useRef<XMLHttpRequest>(undefined);
  const stopped = useRef(false);

  async function add(files: File[]) {
    if (!files.length || current) return;
    setErrors([]);
    stopped.current = false;
    for (const [i, file] of files.entries()) {
      if (stopped.current) break;
      const left = files.length - i - 1;
      if (data && file.size > data.limit) {
        setErrors((e) => [...e, `${file.name}: too large. There’s room for ${size(data.limit)}.`]);
        continue;
      }
      setCurrent({ name: file.name, share: 0, left });
      const error = await upload(file, (share) => setCurrent({ name: file.name, share, left }), (r) => { request.current = r; });
      if (error) setErrors((e) => [...e, `${file.name}: ${error}`]);
      refreshAll();
    }
    setCurrent(undefined);
  }

  return (
    <>
      <PageHead back="/apps" title="File drop">Share photos and files with everyone at home.</PageHead>
      <section className={`card drop ${over ? "over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }}>
        {current ? (
          <>
            <p className="text"><b>{current.name}</b>{current.left > 0 && <span className="muted"> and {current.left} more</span>}</p>
            <div className="meter" style={{ width: "100%", maxWidth: 360 }} role="progressbar" aria-label="Upload" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(current.share * 100)}>
              <i style={{ width: `${current.share * 100}%` }} />
            </div>
            <p className="muted small">{current.share < 1 ? `${Math.round(current.share * 100)}%` : "Saving…"}</p>
            <button type="button" className="text-button" onClick={() => { stopped.current = true; request.current?.abort(); }}>Cancel</button>
          </>
        ) : (
          <>
            <label className="button primary">Choose files
              <input type="file" multiple onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void add(files); }} />
            </label>
            <p className="muted small">or drop them here{data && `. Room for ${size(data.limit)}.`}</p>
          </>
        )}
        {errors.map((e, i) => <p key={i} className="message bad text" role="alert">{e}</p>)}
      </section>
      {!data ? <Loading failed={failed} /> : data.files.length ? (
        <section className="card">
          <ul className="list">
            {data.files.map((f) => (
              <li key={f.id} className="row wrap user">
                <div className="grow">
                  {f.viewable ? <a href={`/api/files/${f.id}?view=1`} target="_blank" rel="noreferrer">{f.name}</a> : f.name}
                  <span className="muted small block">
                    {size(f.size)} · {f.username ?? "Former member"} · {new Date(f.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
                <div className="row actions">
                  <a className="button" href={`/api/files/${f.id}`} download>Download</a>
                  {(me.role === "admin" || f.user_id === me.id) && (
                    <ActionButton className="text-button" action={() => send("DELETE", `/api/files/${f.id}`)} confirm={`Delete ${f.name} for everyone?`}>Delete</ActionButton>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : <p className="muted">Nothing shared yet.</p>}
    </>
  );
}
