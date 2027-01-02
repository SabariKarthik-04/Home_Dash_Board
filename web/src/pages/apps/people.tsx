import { send, useData } from "../../api";
import type { Me } from "../../types";
import { ActionButton, Loading, PageHead, useTitle } from "../../ui";

type Data = {
  people: { id: number; username: string; linked: boolean; state: "home" | "away" | "unknown"; last: number | null }[];
  searching: boolean; mine: string | null;
  devices: { ip: string; name: string | null; you: boolean; chosen: boolean }[];
};
const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  return new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

export function People({ me }: { me: Me }) {
  useTitle("Who’s home");
  const { data: d, failed } = useData<Data>("/api/presence", 15_000);
  if (!d) return <Loading failed={failed} />;
  return (
    <div className="narrow">
      <PageHead back="/apps" title="Who’s home">Based on whose phone is on the Wi-Fi.</PageHead>
      <section className="card">
        <ul className="list">
          {d.people.map((p) => (
            <li key={p.id} className="row">
              <span className="grow">{p.username}{p.id === me.id && <span className="muted"> (you)</span>}</span>
              <span className={p.state === "home" ? "" : "muted"}>
                {p.state === "home" ? <><i className="dot up" />Home</> : p.state === "away" ? `Away${p.last ? ` · seen ${ago(p.last)}` : ""}` : "Hasn’t chosen a phone"}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <header className="row between"><h2>Your phone</h2>
          {d.mine && <ActionButton className="text-button" action={() => send("DELETE", "/api/presence")} confirm="Stop showing when your phone is home?">Stop sharing</ActionButton>}
        </header>
        <p className="muted small">{d.mine
          ? "Everyone here can see when this phone is home and when it was last seen."
          : "Choose your phone to show when you’re home. Everyone here will see that and when it was last seen. You can stop at any time."}</p>
        {d.searching && <p className="muted" style={{ marginTop: 10 }}>Looking for devices…</p>}
        <ul className="list" style={{ marginTop: 12 }}>
          {d.devices.map((x) => (
            <li key={x.ip} className="row">
              <div className="grow">{x.name ?? "Unnamed device"}<span className="muted small block">{x.ip}{x.you && " · the device you’re using now"}</span></div>
              {x.chosen ? <span className="level">Your phone</span>
                : <ActionButton action={() => send("PUT", "/api/presence", { ip: x.ip })}>This is mine</ActionButton>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
