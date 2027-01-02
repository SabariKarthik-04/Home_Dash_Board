import { useData } from "../api";
import { Link } from "../router";
import { Loading, useTitle } from "../ui";
import { size } from "./apps/files";

type System = "android" | "windows" | "iphone";
const agent = navigator.userAgent;
/** Whether this page is being shown by one of the apps. */
export const inApp = agent.includes("HomeDashboardApp");
// An iPad says it's a Mac, but Macs have no touch screen.
const here: System | null = /Android/.test(agent) ? "android" : /iPhone|iPad/.test(agent) || (/Mac/.test(agent) && navigator.maxTouchPoints > 1) ? "iphone"
  : /Windows/.test(agent) ? "windows" : null;

/** Leads to the apps, except from inside one of them. */
export const GetAppLink = () => (inApp ? null : <p className="center"><Link href="/app">Get the app</Link></p>);

const Download = ({ system, bytes, main }: { system: "android" | "windows"; bytes: number; main: boolean }) => (
  <a className={`button ${main ? "primary" : ""}`} href={`/download/${system}`} download>
    Download for {system === "android" ? "Android" : "Windows"} ({size(bytes)})
  </a>
);

type Sizes = { android: number | null; windows: number | null };
/** Download links for the home page. Hidden inside the apps, where nobody needs them. */
export const AppDownloads = () => (inApp ? null : <Downloads />);
function Downloads() {
  const { data } = useData<Sizes>("/api/downloads", 3_600_000);
  if (!data || (!data.android && !data.windows)) return null;
  return (
    <section className="card row between wrap">
      <div>
        <h2>Get the app</h2>
        <p className="muted small">For your phone and computer. <Link href="/app">How to install</Link></p>
      </div>
      <div className="row wrap">
        {data.android && <Download system="android" bytes={data.android} main={here === "android"} />}
        {data.windows && <Download system="windows" bytes={data.windows} main={here === "windows"} />}
      </div>
    </section>
  );
}

export function GetApp() {
  useTitle("Get the app");
  const { data, failed } = useData<Sizes>("/api/downloads");
  const order: System[] = ["android", "windows", "iphone"];
  order.sort((a, b) => Number(b === here) - Number(a === here));
  const sections = {
    android: data?.android && (
      <section key="android" className="card">
        <h2>Android</h2>
        <Download system="android" bytes={data.android} main={here === "android"} />
        <ol className="steps">
          <li>Tap download. If the browser warns you, choose <b>Keep</b> or <b>Download anyway</b>.</li>
          <li>Open the file. If Android asks, allow your browser to install apps, then go back.</li>
          <li>Tap <b>Install</b>, open <b>Home</b> and choose your server.</li>
        </ol>
        <p className="muted small">Needs Android 7 or newer.</p>
      </section>
    ),
    windows: data?.windows && (
      <section key="windows" className="card">
        <h2>Windows</h2>
        <Download system="windows" bytes={data.windows} main={here === "windows"} />
        <ol className="steps">
          <li>Download the file. If the browser warns you, choose <b>Keep</b>.</li>
          <li>Open it. If Windows says it protected your PC, choose <b>More info</b>, then <b>Run anyway</b>.</li>
          <li>Choose your server. Right-click the app on the taskbar to pin it.</li>
        </ol>
        <p className="muted small">Needs 64-bit Windows 10 or 11. There is nothing to install.</p>
      </section>
    ),
    iphone: (
      <section key="iphone" className="card">
        <h2>iPhone and iPad</h2>
        <ol className="steps">
          <li>Open this dashboard in Safari.</li>
          <li>Tap <b>Share</b>, then <b>Add to Home Screen</b>.</li>
        </ol>
      </section>
    ),
  };
  return (
    <main className="gate get-app">
      <h1>Get the app</h1>
      <p className="muted">It finds your home server by itself, so there’s no address to type.</p>
      {!data ? <Loading failed={failed} /> : (
        <>
          {order.map((s) => sections[s])}
          <p className="muted small">The warnings appear because these apps come from your own server, not from a store. Only install them from a dashboard you trust.</p>
        </>
      )}
      <Link href="/" className="button">Back to the dashboard</Link>
    </main>
  );
}
