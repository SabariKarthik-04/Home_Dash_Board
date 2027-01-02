// Starts the dashboard and the TV remote together, and restarts either one if it crashes.
import { spawn } from "node:child_process";

const children = new Set();
let stopping = false;
function start(file) {
  const child = spawn(process.execPath, [file], { cwd: import.meta.dirname, stdio: "inherit" });
  children.add(child);
  child.on("exit", (code) => {
    children.delete(child);
    if (stopping) return;
    console.error(`${file} stopped (${code ?? "killed"}). Starting it again in 5 seconds.`);
    setTimeout(() => { if (!stopping) start(file); }, 5000);
  });
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(signal, () => {
    stopping = true;
    for (const child of children) child.kill();
    process.exit(0);
  });
start("server/index.js");
start("apps/tv-remote/server/index.js");
