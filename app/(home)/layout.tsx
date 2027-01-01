import { AutoRefresh, Nav } from "@/components/shell";
import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";

export default async function HomeLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser();
  const admin = me.role === "admin";
  const waiting = admin ? (await get<{ n: number }>("SELECT count(*) AS n FROM users WHERE status = 'pending'"))!.n : 0;
  return (
    <div className="shell">
      <Nav username={me.username} admin={admin} waiting={waiting} />
      <main className="page">{children}</main>
      <AutoRefresh />
    </div>
  );
}
