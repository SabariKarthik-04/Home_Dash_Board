import type { ReactNode } from "react";
import { useData } from "./api";
import { Link } from "./router";
import { Icon, type IconName } from "./icon";
import type { App } from "./types";

type Key = "files" | "shopping" | "bills" | "people" | "internet";
const BUILT_IN: { key: Key; name: string; icon: IconName }[] = [
  { key: "files", name: "File drop", icon: "file" },
  { key: "shopping", name: "Shopping list", icon: "cart" },
  { key: "bills", name: "Bills and expenses", icon: "bill" },
  { key: "people", name: "Who’s home", icon: "users" },
  { key: "internet", name: "Internet monitor", icon: "wifi" },
];
/** The apps that are part of the dashboard, each with a line on how things stand. */
export function BuiltInApps() {
  const { data } = useData<Record<Key, string> & { attention: Key[] }>("/api/summary");
  return (
    <ul className="app-grid">
      {BUILT_IN.map((a) => (
        <li key={a.key} className="card app">
          <Link href={`/apps/${a.key}`}>
            <span className="monogram"><Icon name={a.icon} size={24} /></span>
            <span className="grow">
              <b>{a.name}</b>
              <span className={`small block ${data?.attention.includes(a.key) ? "late" : "muted"}`}>{data?.[a.key] ?? "…"}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function AppGrid({ apps, controls }: { apps: App[]; controls?: Record<number, ReactNode> }) {
  const { data } = useData<Record<number, boolean>>("/api/apps/status");
  return (
    <ul className="app-grid">
      {apps.map((a) => {
        const up = data?.[a.id];
        const body = (
          <>
            <span className="monogram" aria-hidden="true">{[...a.name][0]?.toUpperCase()}</span>
            <span className="grow">
              <b>{a.name}</b>
              {a.description && <span className="muted small block">{a.description}</span>}
              <span className="muted small block">
                <i className={`dot ${up === undefined ? "" : up ? "up" : "down"}`} />
                {up === undefined ? "Checking" : up ? "Running" : "Not responding"}
              </span>
            </span>
          </>
        );
        return (
          <li key={a.id} className="card app">
            {a.embed ? <Link href={`/apps/${a.id}`}>{body}</Link> : <a href={a.url} target="_blank" rel="noreferrer">{body}</a>}
            {controls?.[a.id] && <div className="row actions">{controls[a.id]}</div>}
          </li>
        );
      })}
    </ul>
  );
}
