import { useData } from "./api";
import type { Stats } from "./types";

function size(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.min(units.length - 1, Math.max(0, Math.floor(Math.log2(Math.max(1, bytes)) / 10)));
  const n = bytes / 1024 ** i;
  return `${n < 10 && i > 0 ? n.toFixed(1) : Math.round(n)} ${units[i]}`;
}
function duration(s: number) {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

function Gauge({ label, value, unit = "%", detail, high = 75, critical = 90, estimated }: {
  label: string; value: number | null; unit?: string; detail: string; high?: number; critical?: number; estimated?: boolean;
}) {
  const level = value === null ? "" : value >= critical ? "critical" : value >= high ? "high" : "";
  return (
    <div className="gauge">
      <div className="row between">
        <span className="muted ellipsis">{label}</span>
        {level && <span className={`level ${level}`}>{level === "critical" ? "Very high" : "High"}</span>}
      </div>
      <strong>{estimated && "~"}{value === null ? "–" : Math.round(value)}{value !== null && <small>{unit}</small>}</strong>
      <div className={`meter ${level}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.round(value ?? 0)} aria-valuetext={value === null ? detail : `${Math.round(value)}${unit}`}>
        <i style={{ width: `${Math.min(100, value ?? 0)}%` }} />
      </div>
      <span className="muted small">{detail}</span>
    </div>
  );
}

/** The one gauge where low is the problem. */
function Battery({ percent, charging }: { percent: number; charging: boolean }) {
  const low = percent <= 20 && !charging;
  return (
    <div className="gauge">
      <div className="row between"><span className="muted">Battery</span>{low && <span className="level critical">Low</span>}</div>
      <strong>{percent}<small>%</small></strong>
      <div className={`meter ${low ? "critical" : ""}`} role="meter" aria-label="Battery" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <i style={{ width: `${percent}%` }} />
      </div>
      <span className="muted small">{charging ? "Charging" : "Not charging"}</span>
    </div>
  );
}

export function ServerPanel() {
  const { data: s, failed } = useData<Stats>("/api/stats", 5000);
  if (!s)
    return <section className="card"><h2>Server</h2><p className="muted server-wait">{failed ? "Can’t read the server right now. Trying again." : "Reading the server…"}</p></section>;
  return (
    <>
      <section className="card">
        <header className="row between wrap">
          <h2>Server</h2>
          <p className="muted small">
            {failed ? "Connection lost. These are the last known values." : <>{s.host}{s.ip && ` · ${s.ip}`} · up {duration(s.uptime)}</>}
          </p>
        </header>
        <div className="gauges">
          <Gauge label="CPU" value={s.cpu.percent} estimated={s.cpu.estimated}
            detail={s.cpu.percent === null ? "Not available on this device" : s.cpu.estimated ? "Estimated from system load" : `${s.cpu.cores} cores`} />
          <Gauge label="Memory" value={(100 * s.memory.used) / s.memory.total}
            detail={`${size(s.memory.used)} of ${size(s.memory.total)}`} />
          <Gauge label={s.isPhone ? "Battery temperature" : "Temperature"} value={s.temperature ?? null} unit="°C" high={s.isPhone ? 40 : 70} critical={s.isPhone ? 45 : 85}
            detail={s.temperature ? (s.isPhone ? "Battery" : "CPU") : s.temperature === null ? (s.isPhone ? "Needs adb or Termux:API" : "No sensor available") : "Reading…"} />
          {s.battery && <Battery {...s.battery} />}
          {s.disks?.map((d) => (
            <Gauge key={d.mount} label={`Disk ${d.mount}`} value={(100 * d.used) / d.size}
              detail={`${size(d.size - d.used)} free of ${size(d.size)}`} />
          )) ?? <Gauge label="Disk" value={null} detail="Reading…" />}
        </div>
        <p className="muted small">{s.os}{s.cpu.model && ` · ${s.cpu.model}`}</p>
      </section>
      <section className="card">
        <h2>Connected</h2>
        <div className="connected">
          <div>
            <h3>Using the dashboard <span className="muted">{s.online.length}</span></h3>
            <ul className="chips">{s.online.map((n) => <li key={n}><i className="dot up" />{n}</li>)}</ul>
          </div>
          <div>
            <h3>Devices on the network <span className="muted">{s.searching ? "searching…" : s.devices.length}</span></h3>
            {s.devices.length ? (
              <ul className="devices">
                {s.devices.map((d) => (
                  <li key={d.ip}><span>{d.ip}</span><span className="muted">{d.owner ?? d.name ?? "Unknown device"}{d.owner && d.name && ` · ${d.name}`}</span>{d.mac && <code>{d.mac}</code>}</li>
                ))}
              </ul>
            ) : <p className="muted">{s.searching ? "Checking every address on your Wi-Fi. This takes a few seconds." : "No devices found."}</p>}
          </div>
        </div>
      </section>
    </>
  );
}
