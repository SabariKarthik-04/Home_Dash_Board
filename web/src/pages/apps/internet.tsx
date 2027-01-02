import { useState } from "react";
import { send, useData } from "../../api";
import { ActionButton, Loading, PageHead, useTitle } from "../../ui";

type Slot = { start: number; checks: number; failed: number; latency: number | null };
type Data = {
  enabled: boolean; now: { up: boolean; latency: number | null; router: boolean } | null; testing: boolean;
  since: number | null; uptime: number | null; day: Slot[];
  outages: { start: number; end: number | null; router: boolean }[];
  speeds: { taken_at: number; download: number; upload: number }[];
};
const time = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const when = (t: number) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
function length(ms: number) {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
const level = (s: Slot) => (!s.checks ? "none" : !s.failed ? "" : s.failed === s.checks ? "down" : "some");

/** One block for each half hour. Pointing at or dragging across it shows the details below. */
function DayStrip({ day }: { day: Slot[] }) {
  const [picked, setPicked] = useState<number>();
  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setPicked(Math.min(day.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * day.length))));
  };
  const s = picked === undefined ? undefined : day[picked];
  const bad = day.filter((x) => x.failed).length;
  return (
    <>
      <div className="strip" role="img" aria-label={`Last 24 hours: ${bad ? `problems in ${bad} of ${day.length} half hours` : "no problems seen"}`}
        onPointerMove={pick} onPointerDown={pick} onPointerLeave={(e) => { if (e.pointerType === "mouse") setPicked(undefined); }}>
        {day.map((x, i) => <i key={x.start} className={`${level(x)} ${i === picked ? "on" : ""}`} />)}
      </div>
      <div className="strip-ends muted small"><span>24 hours ago</span><span>Now</span></div>
      <p className="small" style={{ minHeight: "1.5em" }}>
        {s && <><b>{time(s.start)} to {time(s.start + 1_800_000)}</b> · {!s.checks ? "not checked" : s.failed ? `down for about ${s.failed} of ${s.checks} min` : "working"}{s.latency !== null && ` · ${s.latency} ms`}</>}
      </p>
      <div className="legend muted small">
        <span><i className="dot up" />Working</span><span><i className="dot some" />Some problems</span><span><i className="dot down" />Down</span>
        <span><i className="dot" style={{ background: "var(--sunken)" }} />Not checked</span>
      </div>
    </>
  );
}

export function Internet() {
  useTitle("Internet monitor");
  const { data: d, failed } = useData<Data>("/api/internet", 15_000);
  if (!d) return <Loading failed={failed} />;
  const [latest] = d.speeds;
  return (
    <>
      <PageHead back="/apps" title="Internet monitor">{d.enabled ? "Checked once a minute while the server is on." : "Checking is turned off in the server’s settings."}</PageHead>
      <section className="card">
        <p className="status-line" role="status">
          <i className={`dot ${!d.now ? "" : d.now.up ? "up" : "down"}`} />
          {!d.now ? "No recent check" : d.now.up ? "Working" : d.now.router ? "The internet is down, but your Wi-Fi is fine" : "The server can’t reach your router"}
        </p>
        <p className="muted small" style={{ margin: "4px 0 16px" }}>
          {d.now?.latency != null && `Responds in ${d.now.latency} ms. `}
          {d.uptime !== null && d.since && `Working ${d.uptime === 100 ? "100" : (Math.floor(d.uptime * 100) / 100).toFixed(2)}% of the time since ${when(d.since)}.`}
        </p>
        <DayStrip day={d.day} />
      </section>
      <div className="columns">
        <section className="card">
          <header className="row between wrap"><h2>Speed</h2>
            <ActionButton action={() => send("POST", "/api/internet/speed")} disabled={d.testing || undefined}>{d.testing ? "Testing…" : "Test now"}</ActionButton>
          </header>
          {latest ? (
            <table className="table">
              <thead><tr><th scope="col">When</th><th scope="col">Download</th><th scope="col">Upload</th></tr></thead>
              <tbody>{d.speeds.map((s) => <tr key={s.taken_at}><td>{when(s.taken_at)}</td><td>{s.download} Mbps</td><td>{s.upload} Mbps</td></tr>)}</tbody>
            </table>
          ) : <p className="muted">Not tested yet.</p>}
          <p className="muted small" style={{ marginTop: 10 }}>Measured from the server, so its own Wi-Fi can be the limit. Takes up to 20 seconds and 100 MB.</p>
        </section>
        <section className="card">
          <h2>Outages in the last 30 days</h2>
          {d.outages.length ? (
            <table className="table">
              <thead><tr><th scope="col">Started</th><th scope="col">Lasted</th><th scope="col">What failed</th></tr></thead>
              <tbody>{d.outages.map((o) => (
                <tr key={o.start}><td>{when(o.start)}</td><td>{o.end ? length(o.end - o.start) : <b className="late">Still down</b>}</td><td>{o.router ? "Internet" : "Wi-Fi or router"}</td></tr>
              ))}</tbody>
            </table>
          ) : <p className="muted">None seen.</p>}
        </section>
      </div>
    </>
  );
}
