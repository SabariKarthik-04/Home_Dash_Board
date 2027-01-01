import { useCallback, useEffect, useRef, useState } from "react";
import type { Result } from "./types";

const CHANGED = "home:changed", SIGNED_OUT = "home:signed-out";
export const refreshAll = () => window.dispatchEvent(new Event(CHANGED));
export function onSignedOut(run: () => void) {
  window.addEventListener(SIGNED_OUT, run);
  return () => window.removeEventListener(SIGNED_OUT, run);
}

/** Changes something on the server. Problems come back as text to show, never as an exception. */
export async function send(method: "POST" | "PUT" | "DELETE", url: string, body?: object): Promise<Result> {
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body && JSON.stringify(body),
    });
    const result = (await res.json()) as Result;
    if (res.status === 401) window.dispatchEvent(new Event(SIGNED_OUT));
    else if (res.ok) refreshAll();
    return result;
  } catch {
    return { error: "The server didn’t answer. Check your connection and try again." };
  }
}

/** Loads data now, then on a timer while the page is visible, and after every change made here. */
export function useData<T>(url: string, every = 30_000) {
  const [state, setState] = useState<{ data?: T; failed: boolean }>({ failed: false });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const id = ++latest.current;
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (res.status === 401) return void window.dispatchEvent(new Event(SIGNED_OUT));
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as T;
      if (id === latest.current) setState({ data, failed: false }); // drop late answers
    } catch {
      if (id === latest.current) setState((s) => ({ ...s, failed: true }));
    }
  }, [url]);
  useEffect(() => {
    const tick = () => { if (document.visibilityState === "visible") void reload(); };
    tick();
    const timer = setInterval(tick, every);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener(CHANGED, tick);
    return () => {
      latest.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener(CHANGED, tick);
    };
  }, [reload, every]);
  return { ...state, reload };
}
