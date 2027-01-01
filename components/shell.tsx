"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Icon, type IconName } from "./icon";

const LINKS: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/apps", label: "Apps", icon: "apps" },
  { href: "/tasks", label: "Tasks", icon: "tasks" },
  { href: "/calendar", label: "Calendar", icon: "calendar" },
  { href: "/notes", label: "Notes", icon: "notes" },
  { href: "/chat", label: "Chat", icon: "chat" },
];

export function Nav({ username, admin, waiting }: { username: string; admin: boolean; waiting: number }) {
  const path = usePathname();
  const current = (href: string) =>
    (href === "/" ? path === "/" : path.startsWith(href)) ? ("page" as const) : undefined;
  return (
    <>
      <nav className="main-nav" aria-label="Main">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} aria-current={current(l.href)}><Icon name={l.icon} />{l.label}</Link>
        ))}
      </nav>
      <nav className="user-nav" aria-label="Account">
        {admin && (
          <Link href="/users" aria-current={current("/users")}>
            <Icon name="users" /><span>Users</span>
            {waiting > 0 && <b className="count" aria-label={`${waiting} waiting for approval`}>{waiting}</b>}
          </Link>
        )}
        <Link href="/account" aria-current={current("/account")}><Icon name="account" /><span>{username}</span></Link>
      </nav>
    </>
  );
}

/** Picks up what other people changed, without a page reload. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && !document.querySelector("dialog[open]")) router.refresh();
    };
    const timer = setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [router]);
  return null;
}
