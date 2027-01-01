import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/forms";
import { register } from "@/lib/actions/auth";
import { currentUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { visitor } from "@/lib/net";

export const metadata: Metadata = { title: "Register" };
export default async function Register() {
  if (await currentUser()) redirect("/");
  const { mac, ip } = await visitor();
  const first = !await get("SELECT 1 FROM users");
  return (
    <main className="gate">
      <h1>Create your account</h1>
      <p className="muted">{first
        ? "This is the first account, so it will be the admin."
        : "An admin needs to approve your account before you can sign in."}</p>
      <ActionForm action={register} submit="Register">
        <label>Username<input name="username" autoComplete="username" autoCapitalize="none" required minLength={2} maxLength={24} /></label>
        <label>Password<input name="password" type="password" autoComplete="new-password" required minLength={8} /></label>
        <label>Password again<input name="confirm" type="password" autoComplete="new-password" required minLength={8} /></label>
        <div className="detected">
          <span className="muted small block">This device (MAC address)</span>
          {mac ? <code>{mac}</code> : <span>Not detected for {ip || "this connection"}. You can still register.</span>}
        </div>
      </ActionForm>
      <Link href="/login" className="button">Back to sign in</Link>
    </main>
  );
}
