import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { problem } from "./auth.js";

const dir = fileURLToPath(new URL("../downloads", import.meta.url));
const APPS = {
  android: ["home-dashboard.apk", "application/vnd.android.package-archive"],
  windows: ["home-dashboard.exe", "application/vnd.microsoft.portable-executable"],
};
const size = (name) => { try { return statSync(`${dir}/${name}`).size; } catch { return null; } };

/** The phone and computer apps. Anyone at home can get them, before having an account. */
export function downloadRoutes(app) {
  app.get("/api/downloads", async () => Object.fromEntries(Object.entries(APPS).map(([k, [name]]) => [k, size(name)])));
  app.get("/download/:system", async (req, reply) => {
    const [name, type] = Object.hasOwn(APPS, req.params.system) ? APPS[req.params.system] : [];
    if (!name || !size(name)) throw problem("That app isn’t available.", 404);
    reply.header("Content-Disposition", `attachment; filename="${name}"`);
    reply.header("Cache-Control", "no-cache");
    reply.type(type);
    return reply.sendFile(name, dir, { contentType: false, cacheControl: false });
  });
}
