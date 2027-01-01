import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/forms";
import { login } from "@/lib/actions/auth";
import { currentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in" };
export default async function Login({ searchParams }: { searchParams: Promise<{ registered?: string }> }) {
  if (await currentUser()) redirect("/");
  const { registered } = await searchParams;
  return (
    <main className="gate">
      <h1>Welcome home</h1>
      {registered
        ? <p className="notice">Account created. You can sign in once an admin approves it.</p>
        : <p className="muted">Sign in to your home dashboard.</p>}
      <ActionForm action={login} submit="Sign in">
        <label>Username<input name="username" autoComplete="username" autoCapitalize="none" required maxLength={24} /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      </ActionForm>
      <Link href="/register" className="button">Register</Link>
    </main>
  );
}
