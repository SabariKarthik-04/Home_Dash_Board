import type { Metadata } from "next";
import { ActionButton, FormDialog } from "@/components/forms";
import { removeUser, resetPassword, setRole, setStatus } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { all } from "@/lib/db";
import type { User } from "@/lib/types";

export const metadata: Metadata = { title: "Users" };
const GROUPS = [
  { status: "pending", title: "Waiting for approval", empty: "Nobody is waiting." },
  { status: "approved", title: "Whitelisted", empty: "" },
  { status: "blocked", title: "Blocklisted", empty: "Nobody is blocked." },
] as const;
const when = (t: number | null) =>
  t ? new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never";

export default async function Users() {
  const me = await requireAdmin();
  const users = await all<User>(
    "SELECT id, username, mac, last_mac, last_ip, role, status, created_at, last_seen FROM users ORDER BY username");
  return (
    <>
      <header className="page-head"><div><h1>Users</h1><p className="muted">Only whitelisted people can sign in. Blocking someone signs them out right away.</p></div></header>
      {GROUPS.map((g) => {
        const list = users.filter((u) => u.status === g.status);
        return (
          <section key={g.status} className="card">
            <h2>{g.title} <span className="muted">{list.length}</span></h2>
            {!list.length && <p className="muted">{g.empty}</p>}
            <ul className="list">
              {list.map((u) => (
                <li key={u.id} className="row wrap user">
                  <div className="grow">
                    <b>{u.username}</b>{u.role === "admin" && <span className="level">Admin</span>}
                    <span className="muted small block">Registered on <code>{u.mac ?? "MAC not detected"}</code></span>
                    {u.last_mac && u.last_mac !== u.mac && <span className="muted small block">Last signed in on <code>{u.last_mac}</code></span>}
                    <span className="muted small block">{u.last_ip} · {u.status === "pending" ? `asked ${when(u.created_at)}` : `last seen ${when(u.last_seen)}`}</span>
                  </div>
                  {u.id === me.id ? <span className="muted">You</span> : (
                    <div className="row wrap actions">
                      {u.status !== "approved" && <ActionButton className="button primary" action={setStatus.bind(null, u.id, "approved")}>{u.status === "blocked" ? "Unblock" : "Approve"}</ActionButton>}
                      {u.status !== "blocked" && <ActionButton action={setStatus.bind(null, u.id, "blocked")} confirm={`Block ${u.username} and their device?`}>Block</ActionButton>}
                      {u.status === "approved" && (
                        <>
                          <ActionButton action={setRole.bind(null, u.id, u.role === "admin" ? "member" : "admin")}
                            confirm={u.role === "admin" ? `Remove admin rights from ${u.username}?` : `Make ${u.username} an admin? They will be able to manage users and apps.`}>
                            {u.role === "admin" ? "Remove admin" : "Make admin"}
                          </ActionButton>
                          <FormDialog trigger="Reset password" title={`New password for ${u.username}`} submit="Reset password" action={resetPassword.bind(null, u.id)}>
                            <label>New password<input name="password" type="text" autoComplete="off" autoCapitalize="none" required minLength={8} /></label>
                          </FormDialog>
                        </>
                      )}
                      <ActionButton className="text-button" action={removeUser.bind(null, u.id)} confirm={`Remove ${u.username}? Their account is deleted and they can register again.`}>Remove</ActionButton>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
