import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, statfs } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { problem } from "../auth.js";
import { all, get, run } from "../db.js";
import { ownerOrAdmin } from "../routes-home.js";

const dir = path.resolve(process.env.FILES_DIR || path.join(process.env.DATA_DIR || "data", "files"));
const LARGEST = Number(process.env.FILES_MAX_MB || 4096) * 1024 * 1024;
const KEEP_FREE = 500 * 1024 * 1024; // a full disk would stop the database too

// Shown in the browser when asked. Anything else, such as web pages, could run code here, so it only downloads.
const VIEWABLE = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", avif: "image/avif",
  mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", m4a: "audio/mp4", ogg: "audio/ogg", wav: "audio/wav", pdf: "application/pdf",
};
const viewType = (name) => VIEWABLE[name.split(".").at(-1).toLowerCase()];

async function room() {
  const s = await statfs(dir);
  return Math.max(0, s.bavail * s.bsize - KEEP_FREE);
}

/** Makes the folder and clears uploads that were cut off when the server stopped. */
export async function startFiles() {
  try {
    await mkdir(dir, { recursive: true });
    for (const f of await readdir(dir)) if (f.endsWith(".part")) await rm(path.join(dir, f), { force: true });
  } catch (e) {
    console.error(`File drop can't use ${dir}: ${e.message}`);
  }
}

export function fileRoutes(parent) {
  parent.register(async (app) => {
    // Files go straight to disk as they arrive, so size doesn't matter for memory.
    app.addContentTypeParser("application/octet-stream", (_req, body, done) => done(null, body));

    app.get("/api/files", async () => ({
      files: (await all(`SELECT f.id, f.name, f.size, f.user_id, f.created_at, u.username
        FROM files f LEFT JOIN users u ON u.id = f.user_id ORDER BY f.id DESC`)).map((f) => ({ ...f, viewable: !!viewType(f.name) })),
      limit: Math.min(LARGEST, await room()),
    }));

    app.post("/api/files", async (req) => {
      const name = String(req.query.name ?? "").replace(/[\u0000-\u001f\u007f/\\]/g, "_").trim().slice(0, 200).toWellFormed();
      if (!name) throw problem("The file needs a name.");
      const limit = Math.min(LARGEST, await room());
      if (Number(req.headers["content-length"]) > limit) throw problem("There isn’t enough room for this file.", 413);
      const stored = randomUUID(), part = path.join(dir, `${stored}.part`);
      let size = 0;
      try {
        await pipeline(req.body, async function* (source) {
          for await (const chunk of source) {
            if ((size += chunk.length) > limit) throw problem("There isn’t enough room for this file.", 413);
            yield chunk;
          }
        }, createWriteStream(part, { mode: 0o600 }));
        await rename(part, path.join(dir, stored));
        await run("INSERT INTO files (name, disk_name, size, user_id, created_at) VALUES (?,?,?,?,?)", name, stored, size, req.user.id, Date.now());
      } catch (e) {
        await rm(part, { force: true });
        await rm(path.join(dir, stored), { force: true });
        throw e.code === "ERR_STREAM_PREMATURE_CLOSE" ? problem("The upload was interrupted.") : e;
      }
      return { ok: "Uploaded" };
    });

    app.get("/api/files/:id", async (req, reply) => {
      const file = await get("SELECT name, disk_name FROM files WHERE id = ?", Number(req.params.id));
      if (!file) throw problem("This file has been deleted.", 404);
      const type = req.query.view ? viewType(file.name) : undefined;
      // The plain name is for old browsers; filename* carries any language.
      const names = `filename="${file.name.replace(/[^\x20-\x7e]|["\\%]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`;
      reply.header("Content-Disposition", `${type ? "inline" : "attachment"}; ${names}`);
      reply.type(type ?? "application/octet-stream");
      return reply.sendFile(file.disk_name, dir, { contentType: false });
    });

    app.delete("/api/files/:id", async (req) => {
      await ownerOrAdmin("files")(req);
      const { disk_name } = await get("SELECT disk_name FROM files WHERE id = ?", Number(req.params.id));
      await run("DELETE FROM files WHERE id = ?", Number(req.params.id));
      await rm(path.join(dir, disk_name), { force: true });
      return { ok: "Removed" };
    });
  });
}
