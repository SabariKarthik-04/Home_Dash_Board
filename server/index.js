import "./env.js";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cookies from "@fastify/cookie";
import files from "@fastify/static";
import Fastify from "fastify";
import { currentUser, problem } from "./auth.js";
import { startFiles, fileRoutes } from "./apps/files.js";
import { internetRoutes, startInternet } from "./apps/internet.js";
import { moneyRoutes } from "./apps/money.js";
import { presenceRoutes, startPresence } from "./apps/presence.js";
import { shoppingRoutes } from "./apps/shopping.js";
import { summaryRoutes } from "./apps/summary.js";
import { checkDatabase } from "./db.js";
import { downloadRoutes } from "./downloads.js";
import { serverIp } from "./network.js";
import { accountRoutes, publicRoutes, userRoutes } from "./routes-account.js";
import { homeRoutes } from "./routes-home.js";

const port = Number(process.env.PORT || 3000);
// 127.0.0.1 lets only programs on this device in, such as nginx.
const host = process.env.LISTEN_HOST || "0.0.0.0";
const pages = fileURLToPath(new URL("../dist", import.meta.url));
if (!existsSync(`${pages}/index.html`)) {
  console.error("The dist folder is missing. Run `npm install` and `npm run build` on a computer first.");
  process.exit(1);
}

// Believe a proxy about the visitor's address only when told to: blocking and attempt limits depend on it.
// Exactly one proxy is trusted, so visitors can't add addresses of their own.
const onlyNearest = (_address, hop) => hop === 0;
const app = Fastify({ trustProxy: process.env.TRUST_PROXY === "1" ? onlyNearest : false, bodyLimit: 64 * 1024 });
app.removeContentTypeParser("text/plain");
await app.register(cookies);

app.addHook("onRequest", async (req, reply) => {
  reply.headers({
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src http: https:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  });
  if (!req.url.startsWith("/api/")) return;
  reply.header("Cache-Control", "no-store");
  // Other sites, including other apps on this server, must not act in a signed-in person's name.
  const origin = req.headers.origin;
  if (req.method !== "GET" && origin && URL.parse(origin)?.host !== req.host) throw problem("This request came from another site.", 403);
});
app.setErrorHandler((e, req, reply) => {
  const status = e.statusCode ?? 500;
  if (status >= 500) console.error(`${req.method} ${req.url.split("?")[0]} failed: ${e.stack || e.message || e.code}`);
  reply.code(status).send({ error: status >= 500 ? "Something went wrong on the server. Try again in a moment." : e.message });
});

publicRoutes(app);
downloadRoutes(app);
app.register(async (signedIn) => {
  signedIn.decorateRequest("user", null);
  signedIn.addHook("preHandler", async (req) => {
    req.user = await currentUser(req);
    if (!req.user) throw problem("You’re signed out.", 401);
  });
  const requireAdmin = async (req) => { if (req.user.role !== "admin") throw problem("Only admins can do that.", 403); };
  accountRoutes(signedIn);
  homeRoutes(signedIn, { preHandler: requireAdmin });
  for (const routes of [fileRoutes, shoppingRoutes, moneyRoutes, presenceRoutes, internetRoutes, summaryRoutes]) routes(signedIn);
  signedIn.register(async (admin) => {
    admin.addHook("preHandler", requireAdmin);
    userRoutes(admin);
  });
});

await app.register(files, {
  root: pages, wildcard: false, cacheControl: false,
  // Built files have a hash in their name, so they never change. Everything else is checked each time.
  setHeaders: (reply, path) => reply.header("Cache-Control", /[\\/]assets[\\/]/.test(path) ? "public, max-age=31536000, immutable" : "no-cache"),
});
app.setNotFoundHandler((req, reply) => {
  if (req.method !== "GET" || /^\/(api|assets)\//.test(req.url)) return reply.code(404).send({ error: "Not found." });
  return reply.sendFile("index.html");
});

// IPv4 only: MAC lookup has nothing for IPv6 visitors.
await app.listen({ port, host }).catch((e) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${port} is already in use. Stop the other program or set PORT in .env.` : e.message);
  process.exit(1);
});
console.log(`Home dashboard running on http://localhost:${port}`);
if (host === "127.0.0.1") console.log("Only reachable from this device, or through a proxy such as nginx.");
const ip = process.env.ARP_FILE || host !== "0.0.0.0" ? null : await serverIp();
if (ip) console.log(`From other devices on the same Wi-Fi: http://${ip}:${port}`);
await checkDatabase();
startFiles();
startPresence();
startInternet();
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));
