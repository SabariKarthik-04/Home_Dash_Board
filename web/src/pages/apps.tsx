import { send, useData } from "../api";
import { AppGrid, BuiltInApps } from "../app-grid";
import { Icon } from "../icon";
import { Link } from "../router";
import type { App, Me } from "../types";
import { ActionButton, AddLabel, FormDialog, Loading, PageHead, useTitle } from "../ui";

function AppForm({ app }: { app?: App }) {
  return (
    <FormDialog action={(v) => (app ? send("PUT", `/api/apps/${app.id}`, v) : send("POST", "/api/apps", v))}
      title={app ? "Edit app" : "Add an app"} submit="Save app"
      className={app ? "text-button" : "button primary"} trigger={app ? "Edit" : <AddLabel>Add app</AddLabel>}>
      <label>Name<input name="name" required maxLength={60} defaultValue={app?.name} /></label>
      <label>Address<input name="url" required inputMode="url" autoCapitalize="none" placeholder="http://192.168.1.10:8096" defaultValue={app?.url} />
        <span className="muted small">For the TV remote behind nginx, enter just /remote/</span></label>
      <label>Description (optional)<input name="description" maxLength={140} defaultValue={app?.description} /></label>
      <label className="tick"><input type="checkbox" name="embed" defaultChecked={!!app?.embed} />Open inside the dashboard (some apps don’t allow this)</label>
    </FormDialog>
  );
}
export function Apps({ me }: { me: Me }) {
  useTitle("Apps");
  const admin = me.role === "admin";
  const { data: apps, failed } = useData<App[]>("/api/apps");
  const controls = admin && apps
    ? Object.fromEntries(apps.map((a) => [a.id, (
        <div key={a.id} className="row">
          <AppForm app={a} />
          <ActionButton className="text-button" action={() => send("DELETE", `/api/apps/${a.id}`)} confirm={`Remove ${a.name} from the dashboard?`}>Remove</ActionButton>
        </div>
      )]))
    : undefined;
  return (
    <>
      <PageHead title="Apps" action={admin && <AppForm />}>Everything running on the home server.</PageHead>
      <BuiltInApps />
      <h2 className="section-head">Your other apps</h2>
      {!apps ? <Loading failed={failed} /> : apps.length ? <AppGrid apps={apps} controls={controls} />
        : <p className="card muted">{admin ? "Add any app with its address on your network, such as the TV remote or Home Assistant." : "Nothing here yet. An admin can add apps."}</p>}
    </>
  );
}

export function AppFrame({ id }: { id: number }) {
  const { data: apps, failed } = useData<App[]>("/api/apps");
  const app = apps?.find((a) => a.id === id);
  useTitle(app?.name ?? "Apps");
  if (!apps) return <Loading failed={failed} />;
  if (!app) return <p>This app has been removed. <Link href="/apps">See all apps</Link></p>;
  return (
    <div className="frame-page">
      <header className="row between">
        <div className="row"><Link href="/apps" className="icon-button" aria-label="Back to apps"><Icon name="left" /></Link><h1>{app.name}</h1></div>
        <a href={app.url} target="_blank" rel="noreferrer" className="button">Open in new tab</a>
      </header>
      <iframe src={app.url} title={app.name} allow="fullscreen" />
    </div>
  );
}
