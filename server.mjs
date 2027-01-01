// Small wrapper around Next.js. It exists for one reason: to pass the real
// socket address to the app in `x-client-ip`. That address is looked up in the
// ARP table to find the visitor's MAC, so clients must not be able to set it.
import { createServer } from "node:http";
import { createSocket } from "node:dgram";

// Read .env before anything else uses the settings. Real environment variables win.
try {
  process.loadEnvFile(new URL(".env", import.meta.url));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}

const dev = process.argv.includes("--dev");
process.env.NODE_ENV = dev ? "development" : "production";
const port = Number(process.env.PORT || 3000);
const trustProxy = process.env.TRUST_PROXY === "1";

const { default: next } = await import("next");
const server = createServer((req, res) => {
  const forwarded = String(req.headers["x-forwarded-for"] ?? "").split(",").pop().trim();
  const ip = (trustProxy && forwarded) || req.socket.remoteAddress || "";
  req.headers["x-client-ip"] = ip.replace(/^::ffff:/, "");
  handle(req, res);
});
const app = next({ dev, port, hostname: "0.0.0.0", httpServer: server });
const handle = app.getRequestHandler();
await app.prepare();

// IPv4 only: ARP has no entries for IPv6 visitors.
server.listen(port, "0.0.0.0", () => {
  console.log(`Home dashboard running on http://localhost:${port}`);
  // Ask the OS which address the home network uses (nothing is sent). Listing every
  // adapter would include virtual ones that phones can't reach.
  // In Docker that would be the container's own address, so say nothing there.
  if (process.env.ARP_FILE) return;
  const probe = createSocket("udp4");
  probe.once("error", () => probe.close());
  probe.connect(53, "192.0.2.1", () => {
    console.log(`From phones and other devices on the same Wi-Fi: http://${probe.address().address}:${port}`);
    probe.close();
  });
});
