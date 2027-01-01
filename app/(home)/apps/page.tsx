import type { Metadata } from "next";
import { AppGrid } from "@/components/app-grid";
import { ActionButton, FormDialog } from "@/components/forms";
import { Icon } from "@/components/icon";
import { removeApp, saveApp } from "@/lib/actions/admin";
import { requireUser } from "@/lib/auth";
import { all } from "@/lib/db";
import type { App } from "@/lib/types";

export const metadata: Metadata = { title: "Apps" };
function AppForm({ app }: { app?: App }) {
  return (
    <FormDialog action={saveApp.bind(null, app?.id ?? null)} title={app ? "Edit app" : "Add an app"} submit="Save app"
      className={app ? "text-button" : "button primary"} trigger={app ? "Edit" : <><Icon name="plus" size={16} />Add app</>}>
      <label>Name<input name="name" required maxLength={60} defaultValue={app?.name} /></label>
      <label>Address<input name="url" required inputMode="url" autoCapitalize="none" placeholder="http://192.168.1.10:8096" defaultValue={app?.url} /></label>
      <label>Description (optional)<input name="description" maxLength={140} defaultValue={app?.description} /></label>
      <label className="tick"><input type="checkbox" name="embed" defaultChecked={!!app?.embed} />Open inside the dashboard (some apps don’t allow this)</label>
    </FormDialog>
  );
}
export default async function Apps() {
  const admin = (await requireUser()).role === "admin";
  const apps = await all<App>("SELECT * FROM apps ORDER BY LOWER(name)");
  const controls = admin
    ? Object.fromEntries(apps.map((a) => [a.id, (
        <div key={a.id} className="row">
          <AppForm app={a} />
          <ActionButton className="text-button" action={removeApp.bind(null, a.id)} confirm={`Remove ${a.name} from the dashboard?`}>Remove</ActionButton>
        </div>
      )]))
    : undefined;
  return (
    <>
      <header className="page-head">
        <div><h1>Apps</h1><p className="muted">Everything running on the home server.</p></div>
        {admin && <AppForm />}
      </header>
      {apps.length ? <AppGrid apps={apps} controls={controls} />
        : <p className="card muted">{admin ? "No apps yet. Add one with its address on your network, such as Jellyfin or Home Assistant." : "No apps yet. An admin can add them."}</p>}
    </>
  );
}
