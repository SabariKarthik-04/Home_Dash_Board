import { send, useData } from "../api";
import type { Me, User } from "../types";
import { ActionButton, FormDialog, Loading, PageHead, useTitle } from "../ui";

const GROUPS = [
  { status: "pending", title: "Waiting for approval", empty: "Nobody is waiting." },
  { status: "approved", title: "Whitelisted", empty: "" },
  { status: "blocked", title: "Blocklisted", empty: "Nobody is blocked." },
] as const;
const when = (t: number | null) =>
  t ? new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never";

function Controls({ u }: { u: User }) {
  const change = (body: object) => () => send("PUT", `/api/users/${u.id}`, body);
  return (
    <div className="row wrap actions">
      {u.status !== "approved" && <ActionButton className="button primary" action={change({ status: "approved" })}>{u.status === "blocked" ? "Unblock" : "Approve"}</ActionButton>}
      {u.status !== "blocked" && <ActionButton action={change({ status: "blocked" })} confirm={`Block ${u.username} and their device?`}>Block</ActionButton>}
      {u.status === "approved" && (
        <>
          <ActionButton action={change({ role: u.role === "admin" ? "member" : "admin" })}
            confirm={u.role === "admin" ? `Remove admin rights from ${u.username}?` : `Make ${u.username} an admin? They will be able to manage users and apps.`}>
            {u.role === "admin" ? "Remove admin" : "Make admin"}
          </ActionButton>
          <FormDialog trigger="Reset password" title={`New password for ${u.username}`} submit="Reset password" action={(v) => change(v)()}>
            <label>New password<input name="password" type="text" autoComplete="off" autoCapitalize="none" required minLength={8} /></label>
          </FormDialog>
        </>
      )}
      <ActionButton className="text-button" action={() => send("DELETE", `/api/users/${u.id}`)}
        confirm={`Remove ${u.username}? Their account is deleted and they can register again.`}>Remove</ActionButton>
    </div>
  );
}

export function Users({ me }: { me: Me }) {
  useTitle("Users");
  const { data: users, failed } = useData<User[]>("/api/users", 10_000);
  return (
    <>
      <PageHead title="Users">Only whitelisted people can sign in. Blocking someone signs them out right away.</PageHead>
      {!users ? <Loading failed={failed} /> : GROUPS.map((g) => {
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
                    <span className="muted small block">
                      {u.mac ? <>Registered on <code>{u.mac}</code></> : u.device ? <>Device code <code>{u.device}</code></> : "Device not known"}
                    </span>
                    {u.last_mac && u.last_mac !== u.mac && <span className="muted small block">Last signed in on <code>{u.last_mac}</code></span>}
                    <span className="muted small block">{u.last_ip} · {u.status === "pending" ? `asked ${when(u.created_at)}` : `last seen ${when(u.last_seen)}`}</span>
                  </div>
                  {u.id === me.id ? <span className="muted">You</span> : <Controls u={u} />}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
