import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { parseEnv } from "node:util";
import { findTvs } from "./finder.js";
import { startPairing } from "./pairing.js";
import { APPS, KEYS, Remote } from "./remote.js";
import { save, store } from "./store.js";

// Shares the dashboard's .env, but only reads the lines it needs.
let file = {};
try {
  file = parseEnv(readFileSync(path.join(import.meta.dirname, "../../../.env"), "utf8"));
} catch { /* no .env: use the defaults */ }
const setting = (name) => process.env[name] || file[name] || "";
const port = Number(setting("TV_PORT") || 3001);
const domain = setting("HOME_DOMAIN").toLowerCase();
const dashboardPort = Number(setting("PORT") || 3000);
const dashboard = setting("DASHBOARD_URL") || `http://127.0.0.1:${dashboardPort}`;

const problem = (message, status = 400, extra) => Object.assign(new Error(message), { status, extra });

/* ---------- Who is asking ---------- */
// Browsers send the dashboard's cookie here too, because it's the same address with a different port.
const known = new Map();
/** The dashboard's address when this app has its own name under it, such as remote.myhome.local:8080. */
const dashboardHost = (host = "") => (/^[\w.-]+(:\d+)?$/.test(host) && domain && host.replace(/:\d+$/, "").toLowerCase().endsWith(`.${domain}`)
  ? domain + (host.match(/:\d+$/)?.[0] ?? "") : null);
async function userFrom(req) {
  const session = req.headers.cookie?.match(/(?:^|;\s*)home_session=([\w-]{20,100})/)?.[1];
  const signedOut = problem("Sign in to the dashboard first.", 401, { dashboardPort, dashboardHost: dashboardHost(req.headers.host) });
  if (!session) throw signedOut;
  const key = createHash("sha256").update(session).digest("hex");
  let entry = known.get(key);
  if (!entry || Date.now() > entry.until) {
    for (const [k, v] of known) if (Date.now() > v.until) known.delete(k);
    let user;
    try {
      const res = await fetch(`${dashboard}/api/session`, {
        headers: { cookie: `home_session=${session}`, "x-home-app": "tv-remote" }, signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error();
      ({ user } = await res.json());
    } catch {
      throw problem("The dashboard isn’t answering. Make sure it’s running.", 503);
    }
    if (!user) throw signedOut;
    known.set(key, (entry = { user, until: Date.now() + 10_000 }));
  }
  return entry.user;
}
function needAdmin(user) {
  if (user.role !== "admin") throw problem("Only admins can add or remove TVs.", 403);
}

/* ---------- TVs ---------- */
let found = [], searching = null, pairing = null, lastSearch = 0;
function search() {
  searching ??= findTvs(setting("SCAN_SUBNET") === "off" ? "" : setting("SCAN_SUBNET"), setting("ROUTER_IP"))
    .then((tvs) => {
      found = tvs;
      // The router may have given a paired TV a new address.
      let moved = false;
      for (const tv of store.tvs) {
        const now = tvs.find((f) => f.id === tv.id);
        if (now && now.host !== tv.host) { tv.host = now.host; moved = true; }
      }
      if (moved) save();
    })
    .finally(() => { lastSearch = Date.now(); searching = null; });
  return searching;
}
const remotes = new Map();
function remoteFor(id) {
  const tv = store.tvs.find((t) => t.id === id);
  if (!tv) throw problem("This TV isn’t paired any more.", 404);
  if (!remotes.has(id))
    remotes.set(id, new Remote(tv, store.identity, () => { if (Date.now() - lastSearch > 120_000) search().catch(() => {}); }));
  return remotes.get(id);
}
function forget(id) {
  remotes.get(id)?.close();
  remotes.delete(id);
}

const routes = {
  "GET /api/state": (user) => ({
    admin: user.role === "admin",
    tvs: store.tvs.map(({ id, name, host }) => {
      const remote = remoteFor(id);
      remote.touch();
      return { id, name, host, status: remote.status, on: remote.on, volume: remote.volume };
    }),
  }),
  async "POST /api/search"(user) {
    needAdmin(user);
    await search();
    return { found: found.map((tv) => ({ ...tv, paired: store.tvs.some((t) => t.id === tv.id) })) };
  },
  // The address always comes from a search, never from the browser.
  async "POST /api/pair"(user, { id }) {
    needAdmin(user);
    const tv = found.find((f) => f.id === id);
    if (!tv) throw problem("Search for the TV again first.");
    pairing?.session?.cancel();
    const mine = (pairing = { tv, session: null });
    const session = await startPairing(tv.host, store.identity, tv.id);
    if (pairing !== mine) { session.cancel(); throw problem("Pairing was started again somewhere else."); }
    mine.session = session;
    return { name: tv.name };
  },
  async "POST /api/pair/code"(user, { code }) {
    needAdmin(user);
    const clean = String(code ?? "").replace(/\s/g, "").toUpperCase();
    if (!/^[0-9A-F]{6}$/.test(clean)) throw problem("The code has six characters: numbers and the letters A to F.");
    if (!pairing?.session || pairing.session.over) throw problem("The code is no longer valid. Start again.", 409);
    const { tv, session } = pairing;
    await session.enter(clean);
    pairing = null;
    forget(tv.id);
    store.tvs = [...store.tvs.filter((t) => t.id !== tv.id), tv];
    save();
    return { ok: true };
  },
  "POST /api/pair/cancel"(user) {
    needAdmin(user);
    pairing?.session?.cancel();
    pairing = null;
    return { ok: true };
  },
  "POST /api/press"(user, { id, key }) {
    if (!Object.hasOwn(KEYS, key)) throw problem("Unknown button.");
    const remote = remoteFor(id);
    remote.touch();
    remote.press(key);
    return { ok: true };
  },
  "POST /api/open"(user, { id, app }) {
    if (!Object.hasOwn(APPS, app)) throw problem("Unknown app.");
    const remote = remoteFor(id);
    remote.touch();
    remote.open(app);
    return { ok: true };
  },
  "POST /api/remove"(user, { id }) {
    needAdmin(user);
    store.tvs = store.tvs.filter((t) => t.id !== id);
    save();
    forget(id);
    return { ok: true };
  },
};

/* ---------- Web server ---------- */
const PAGES = {
  "/": ["index.html", "text/html; charset=utf-8"], "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"], "/icon.svg": ["icon.svg", "image/svg+xml"],
};
for (const page of Object.values(PAGES)) page.push(readFileSync(path.join(import.meta.dirname, "../public", page[0])));

async function readBody(req) {
  if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) throw problem("Expected JSON.", 415);
  let text = "";
  for await (const chunk of req.setEncoding("utf8")) if ((text += chunk).length > 4096) throw problem("Too much data.", 413);
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object") return body;
  } catch { /* handled below */ }
  throw problem("Expected JSON.");
}
const server = createServer(async (req, res) => {
  const { host = "" } = req.headers;
  const name = host.replace(/:\d+$/, "");
  const url = (req.url ?? "/").split("?")[0];
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-cache");
  // Only the dashboard may show this page inside itself. It has the same address on another port, or the name above this one.
  const parents = /^[\w.-]+$/.test(name) ? [name, ...(dashboardHost(host) ? [domain] : [])].map((n) => `http://${n}:* https://${n}:*`).join(" ") : "";
  res.setHeader("Content-Security-Policy", `default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self' ${parents}`);
  const json = (status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
  try {
    if (req.method === "GET" && Object.hasOwn(PAGES, url)) {
      const [, type, content] = PAGES[url];
      res.writeHead(200, { "Content-Type": type });
      return res.end(content);
    }
    const route = `${req.method} ${url}`;
    if (!Object.hasOwn(routes, route)) throw problem("Not found.", 404);
    // Other apps on this server share the cookie, so check that the request came from this page.
    if (req.method !== "GET" && URL.parse(req.headers.origin ?? "")?.host !== host) throw problem("This request came from another site.", 403);
    const user = await userFrom(req);
    json(200, await routes[route](user, req.method === "GET" ? {} : await readBody(req)));
  } catch (e) {
    // Plain errors are written for people to read. Anything else is a fault in this app.
    const fault = !e.status && e.constructor !== Error;
    if (fault) console.error(`${req.method} ${url} failed: ${e.stack}`);
    json(e.status ?? (fault ? 500 : 400), { error: fault ? "Something went wrong in the TV app. Try again." : e.message, ...e.extra });
  }
});
server.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${port} is already in use. Set TV_PORT in the dashboard's .env file.` : e.message);
  process.exit(1);
});
server.listen(port, setting("LISTEN_HOST") || "0.0.0.0", () => console.log(`TV remote running on port ${port}, using the dashboard at ${dashboard} for sign-in`));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));
