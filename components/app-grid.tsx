"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import type { App } from "@/lib/types";
import { usePoll } from "./use-poll";

export function AppGrid({ apps, controls }: { apps: App[]; controls?: Record<number, ReactNode> }) {
  const { data } = usePoll<Record<number, boolean>>("/api/apps", 30_000);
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
