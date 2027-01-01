// Imported first, so .env is loaded before any other file reads a setting.
// Real environment variables win over the file.
try {
  process.loadEnvFile(new URL("../.env", import.meta.url));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
