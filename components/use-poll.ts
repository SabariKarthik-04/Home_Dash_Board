"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** Fetches now and then on a timer while the tab is visible. */
export function usePoll<T>(url: string, every: number) {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (res.status === 401) return window.location.assign("/login");
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as T;
      if (id === latest.current) { setData(body); setFailed(false); } // drop late answers
    } catch {
      if (id === latest.current) setFailed(true);
    }
  }, [url]);
  useEffect(() => {
    const tick = () => { if (document.visibilityState === "visible") void load(); };
    tick();
    const timer = setInterval(tick, every);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [load, every]);
  return { data, failed, reload: load };
}
