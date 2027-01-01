import type { Metadata } from "next";
import { ActionButton, ActionForm } from "@/components/forms";
import { Icon } from "@/components/icon";
import { changePassword, logout } from "@/lib/actions/auth";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Account" };
export default async function Account() {
  const me = await requireUser();
  return (
    <div className="narrow">
      <header className="page-head">
        <div><h1>{me.username}</h1><p className="muted">{me.role === "admin" ? "Admin" : "Member"} · registered on <code>{me.mac ?? "an undetected device"}</code></p></div>
        <ActionButton action={logout}><Icon name="out" size={16} />Sign out</ActionButton>
      </header>
      <section className="card">
        <h2>Change password</h2>
        <ActionForm action={changePassword} submit="Change password">
          <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
          <label>New password<input name="password" type="password" autoComplete="new-password" required minLength={8} /></label>
        </ActionForm>
      </section>
    </div>
  );
}
