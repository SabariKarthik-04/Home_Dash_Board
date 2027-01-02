import { send, useData } from "../api";
import { Link, navigate, useLocation } from "../router";
import { ActionForm, Loading, useTitle } from "../ui";
import { GetAppLink } from "./get-app";

export function Login() {
  useTitle("Sign in");
  const { query } = useLocation();
  return (
    <main className="gate">
      <h1>Welcome home</h1>
      {query.has("registered")
        ? <p className="notice">Account created. You can sign in once an admin approves it.</p>
        : <p className="muted">Sign in to your home dashboard.</p>}
      <ActionForm submit="Sign in" action={(v) => send("POST", "/api/login", v)}>
        <label>Username<input name="username" autoComplete="username" autoCapitalize="none" required maxLength={24} /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      </ActionForm>
      <Link href="/register" className="button">Register</Link>
      <GetAppLink />
    </main>
  );
}

type Visitor = { ip: string; mac: string | null; device: string; first: boolean };
export function Register() {
  useTitle("Register");
  const { data: v, failed } = useData<Visitor>("/api/visitor");
  return (
    <main className="gate">
      <h1>Create your account</h1>
      {!v ? <Loading failed={failed} /> : (
        <>
          <p className="muted">{v.first
            ? "This is the first account, so it will be the admin."
            : "An admin needs to approve your account before you can sign in."}</p>
          <ActionForm submit="Register" action={(values) => send("POST", "/api/register", values)}
            onDone={(r) => navigate(r.signedIn ? "/" : "/login?registered=1")}>
            <label>Username<input name="username" autoComplete="username" autoCapitalize="none" required minLength={2} maxLength={24} /></label>
            <label>Password<input name="password" type="password" autoComplete="new-password" required minLength={8} /></label>
            <label>Password again<input name="confirm" type="password" autoComplete="new-password" required minLength={8} /></label>
            <div className="detected">
              <span className="muted small block">This device ({v.mac ? "MAC address" : "device code"})</span>
              <code>{v.mac ?? v.device}</code>
            </div>
          </ActionForm>
        </>
      )}
      <Link href="/login" className="button">Back to sign in</Link>
      <GetAppLink />
    </main>
  );
}
