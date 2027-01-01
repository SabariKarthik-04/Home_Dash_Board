import { useSyncExternalStore, type AnchorHTMLAttributes } from "react";

const MOVED = "home:moved";
const subscribe = (run: () => void) => {
  window.addEventListener("popstate", run);
  window.addEventListener(MOVED, run);
  return () => { window.removeEventListener("popstate", run); window.removeEventListener(MOVED, run); };
};
export function useLocation() {
  const url = useSyncExternalStore(subscribe, () => window.location.pathname + window.location.search);
  const [path, query = ""] = url.split("?");
  return { path, query: new URLSearchParams(query) };
}
export function navigate(to: string, { replace = false, keepScroll = false } = {}) {
  window.history[replace ? "replaceState" : "pushState"](null, "", to);
  window.dispatchEvent(new Event(MOVED));
  if (!keepScroll) window.scrollTo(0, 0);
}
export function Link({ href, keepScroll, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; keepScroll?: boolean }) {
  return (
    <a {...rest} href={href} onClick={(e) => {
      onClick?.(e);
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // new tab etc.
      e.preventDefault();
      navigate(href, { keepScroll });
    }} />
  );
}
