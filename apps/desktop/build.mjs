// Builds downloads/home-dashboard.exe on Windows with the C# compiler that Windows already has. Run: node apps/desktop/build.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

if (process.platform !== "win32") throw new Error("The Windows app can only be built on Windows.");
process.chdir(import.meta.dirname);
const windows = process.env.SystemRoot, out = path.resolve("../../downloads/home-dashboard.exe");
const VERSION = "1.0.4443.33", SHA256 = "a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b";
const zip = path.resolve(`.tools/webview2-${VERSION}.zip`);

mkdirSync(".tools", { recursive: true });
mkdirSync(path.dirname(out), { recursive: true });
if (!existsSync(zip)) {
  console.log("Downloading Microsoft's WebView2 library…");
  const res = await fetch(`https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/${VERSION}/microsoft.web.webview2.${VERSION}.nupkg`);
  if (!res.ok) throw new Error(`nuget.org answered ${res.status}`);
  writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
}
if (createHash("sha256").update(readFileSync(zip)).digest("hex") !== SHA256) throw new Error(`${zip} isn't the expected file. Delete it and try again.`);

const parts = ["lib/net462/Microsoft.Web.WebView2.Core.dll", "lib/net462/Microsoft.Web.WebView2.WinForms.dll", "runtimes/win-x64/native/WebView2Loader.dll", "LICENSE.txt"];
execFileSync(path.join(windows, "System32/tar.exe"), ["-xf", zip, "-C", ".tools", ...parts]);
const [core, forms, loader, licence] = parts.map((p) => path.resolve(".tools", p));
execFileSync(path.join(windows, "Microsoft.NET/Framework64/v4.0.30319/csc.exe"), [
  "/nologo", "/target:winexe", "/platform:x64", "/optimize+", "/codepage:65001", `/out:${out}`, "/win32icon:src\\icon.ico", "/win32manifest:src\\app.manifest",
  `/r:${core}`, `/r:${forms}`, "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll",
  ...[core, forms, loader].map((f) => `/resource:${f},${path.basename(f)}`), `/resource:${licence},WebView2-LICENSE.txt`,
  "src\\Program.cs", "src\\Finder.cs",
], { stdio: "inherit" });
console.log(`Built downloads/home-dashboard.exe (${Math.round(statSync(out).size / 1024)} KB)`);
