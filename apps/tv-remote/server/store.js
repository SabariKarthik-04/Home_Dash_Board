import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createCertificate } from "./certificate.js";

// Holds this app's private key and the paired TVs. Anyone with this file could control them.
const dir = process.env.TV_DATA_DIR || path.join(import.meta.dirname, "..", "data");
const file = path.join(dir, "tv.json");

function load() {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw new Error(`${file} can't be read: ${e.message}. Delete it to start again, then pair your TVs once more.`);
    return null;
  }
}
export const store = load() ?? { identity: createCertificate("Home dashboard"), tvs: [] };
export function save() {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Written beside the old file first, so losing power can't leave half a file.
  writeFileSync(`${file}.new`, JSON.stringify(store, null, 2), { mode: 0o600 });
  renameSync(`${file}.new`, file);
}
if (!load()) save();
