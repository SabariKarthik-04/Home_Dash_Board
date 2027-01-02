import { send } from "../api";
import { Icon } from "../icon";
import type { Me } from "../types";
import { ActionButton, ActionForm, PageHead, useTitle } from "../ui";
import { GetAppLink } from "./get-app";

export function Account({ me }: { me: Me }) {
  useTitle("Account");
  return (
    <div className="narrow">
      <PageHead title={me.username} action={<ActionButton action={() => send("POST", "/api/logout")}><Icon name="out" size={16} />Sign out</ActionButton>}>
        {me.role === "admin" ? "Admin" : "Member"}{me.mac && <> · registered on <code>{me.mac}</code></>}
      </PageHead>
      <section className="card">
        <h2>Change password</h2>
        <ActionForm submit="Change password" action={(v) => send("POST", "/api/password", v)}>
          <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
          <label>New password<input name="password" type="password" autoComplete="new-password" required minLength={8} /></label>
        </ActionForm>
      </section>
      <GetAppLink />
    </div>
  );
}
