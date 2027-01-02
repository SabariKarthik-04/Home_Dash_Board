import { useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/instrument-sans";
import { onSignedOut, useData } from "./api";
import { Icon, type IconName } from "./icon";
import { Account } from "./pages/account";
import { AppFrame, Apps } from "./pages/apps";
import { Files } from "./pages/apps/files";
import { Internet } from "./pages/apps/internet";
import { Money } from "./pages/apps/money";
import { People } from "./pages/apps/people";
import { Shopping } from "./pages/apps/shopping";
import { Calendar } from "./pages/calendar";
import { Chat } from "./pages/chat";
import { Login, Register } from "./pages/gate";
import { GetApp } from "./pages/get-app";
import { Home } from "./pages/home";
import { Notes } from "./pages/notes";
import { Tasks } from "./pages/tasks";
import { Users } from "./pages/users";
import { Link, navigate, useLocation } from "./router";
import "./styles.css";
import type { Me } from "./types";

const PAGES: { path: string; label: string; icon: IconName; page: (me: Me) => ReactNode }[] = [
  { path: "/", label: "Home", icon: "home", page: (me) => <Home me={me} /> },
  { path: "/apps", label: "Apps", icon: "apps", page: (me) => <Apps me={me} /> },
  { path: "/tasks", label: "Tasks", icon: "tasks", page: () => <Tasks /> },
  { path: "/calendar", label: "Calendar", icon: "calendar", page: () => <Calendar /> },
  { path: "/notes", label: "Notes", icon: "notes", page: (me) => <Notes me={me} /> },
  { path: "/chat", label: "Chat", icon: "chat", page: (me) => <Chat me={me} /> },
];

/** The apps that are part of the dashboard. Their tiles are in app-grid.tsx. */
const BUILT_IN: Record<string, (me: Me) => ReactNode> = {
  "/apps/files": (me) => <Files me={me} />,
  "/apps/shopping": () => <Shopping />,
  "/apps/bills": (me) => <Money me={me} />,
  "/apps/people": (me) => <People me={me} />,
  "/apps/internet": () => <Internet />,
};

function Shell({ me, waiting, path }: { me: Me; waiting: number; path: string }) {
  const admin = me.role === "admin";
  const frame = path.match(/^\/apps\/(\d+)$/)?.[1];
  const page = frame ? <AppFrame id={Number(frame)} />
    : path === "/account" ? <Account me={me} />
    : path === "/users" && admin ? <Users me={me} />
    : (BUILT_IN[path] ?? PAGES.find((p) => p.path === path)?.page)?.(me);
  useEffect(() => { if (!page) navigate("/", { replace: true }); });
  const current = (p: string) => (p === path || (p === "/apps" && path.startsWith("/apps/")) ? ("page" as const) : undefined);
  return (
    <div className="shell">
      <nav className="main-nav" aria-label="Main">
        {PAGES.map((p) => <Link key={p.path} href={p.path} aria-current={current(p.path)}><Icon name={p.icon} />{p.label}</Link>)}
      </nav>
      <nav className="user-nav" aria-label="Account">
        {admin && (
          <Link href="/users" aria-current={current("/users")}>
            <Icon name="users" /><span>Users</span>
            {waiting > 0 && <b className="count" aria-label={`${waiting} waiting for approval`}>{waiting}</b>}
          </Link>
        )}
        <Link href="/account" aria-current={current("/account")}><Icon name="account" /><span>{me.username}</span></Link>
      </nav>
      <main className="page">{page}</main>
    </div>
  );
}

/** The apps page is for everyone, signed in or not. */
function App() {
  const { path } = useLocation();
  return path === "/app" ? <GetApp /> : <Dashboard path={path} />;
}

function Dashboard({ path }: { path: string }) {
  const { data: session, failed, reload } = useData<{ user: Me | null; waiting?: number }>("/api/session");
  useEffect(() => onSignedOut(() => void reload()), [reload]);
  const atGate = path === "/login" || path === "/register";
  const user = session?.user;
  const target = !session || !!user !== atGate ? null : user ? "/" : "/login";
  useEffect(() => { if (target) navigate(target, { replace: true }); }, [target]);
  if (!session) return <main className="gate"><p className="muted" role="status">{failed ? "Can’t reach the server. Trying again." : "Loading…"}</p></main>;
  if (target) return null;
  if (!user) return path === "/register" ? <Register /> : <Login />;
  return <Shell me={user} waiting={session.waiting ?? 0} path={path} />;
}

createRoot(document.getElementById("root")!).render(<App />);
