// Builds downloads/home-dashboard.apk. Needs Node and a JDK (17 or newer), but not Android Studio or the Android SDK:
// the tools below are the open-source ones Google and Robolectric publish. Run: node apps/android/build.mjs
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const here = import.meta.dirname, tools = path.join(here, ".tools"), out = path.join(here, "build"), signing = path.join(here, "signing");
process.chdir(here);
const apk = path.join(here, "../../downloads/home-dashboard.apk");
const GOOGLE = "https://dl.google.com/dl/android/maven2/com/android/tools";
const system = { win32: "windows", linux: "linux", darwin: "osx" }[process.platform];
const AAPT = {
  windows: "0cca28660dd8f8ac75c28023c14e929392e6d094ddac1564945d6ceca8fc6df8",
  linux: "fa1014cb1431622d292ef55ba870e75882ea19987bec541698b912f446a2d08f",
  osx: "a43df4c45549e8a877a8d61b130ee255669eec8a36064f2fc8cd58206457f2a3",
};

/** Downloads a tool once, and refuses it if it isn't exactly the expected file. */
async function tool(url, sha256) {
  const file = path.join(tools, path.basename(url));
  const right = () => existsSync(file) && createHash("sha256").update(readFileSync(file)).digest("hex") === sha256;
  if (right()) return file;
  console.log(`Downloading ${path.basename(url)}…`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  if (!right()) { rmSync(file); throw new Error(`${path.basename(url)} isn't the expected file, so it was deleted.`); }
  return file;
}
const run = (command, ...args) => execFileSync(command, args, { cwd: here, stdio: ["ignore", "inherit", "inherit"] });
const filesIn = (dir, ending) => readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(ending)).map((f) => path.join(dir, f));

mkdirSync(tools, { recursive: true });
mkdirSync(path.dirname(apk), { recursive: true });
const [aaptJar, r8, apksig, android] = await Promise.all([
  tool(`${GOOGLE}/build/aapt2/9.5.3-16666295/aapt2-9.5.3-16666295-${system}.jar`, AAPT[system]),
  tool(`${GOOGLE}/r8/9.6.3/r8-9.6.3.jar`, "1b6a1ae2e088c7821256c71e1e5df7b0d0b1e4ed397bede779bfe116754895ac"),
  tool(`${GOOGLE}/build/apksig/9.5.3/apksig-9.5.3.jar`, "7ae2e5980c77d853e3513074ee7c822bbdcdcde1668889d17faa7fe8bc8aa821"),
  tool("https://repo1.maven.org/maven2/org/robolectric/android-all/14-robolectric-10818077/android-all-14-robolectric-10818077.jar",
    "6be2218c6a53fe3c57bc22ebdc723edcb7270a8a6f187545708aa5c0ed813977"),
]);

// `java` on its own may be a shortcut without the other tools, so ask it where it lives.
const home = process.env.JAVA_HOME ||
  spawnSync("java", ["-XshowSettings:properties", "-version"], { encoding: "utf8" }).stderr?.match(/java\.home = (.+)/)?.[1].trim();
const jdk = (name) => path.join(home ?? "", "bin", name + (system === "windows" ? ".exe" : ""));
if (!existsSync(jdk("javac"))) throw new Error("A JDK is needed. Install one, such as Temurin 21, or set JAVA_HOME.");

rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, "classes"), { recursive: true });
execFileSync(jdk("jar"), ["xf", aaptJar], { cwd: tools });
const aapt = path.join(tools, system === "windows" ? "aapt2.exe" : "aapt2");
if (system !== "windows") run("chmod", "+x", aapt);

run(aapt, "compile", "--dir", "src/res", "-o", "build/res.zip");
run(aapt, "link", "-I", android, "--manifest", "src/AndroidManifest.xml", "--java", "build/gen", "-o", "build/resources.apk", "build/res.zip");
run(jdk("javac"), "--release", "8", "-Xlint:-options", "-encoding", "UTF-8", "-cp", android, "-d", "build/classes", ...filesIn("src/java", ".java"), ...filesIn("build/gen", ".java"));
run(jdk("java"), "-cp", r8, "com.android.tools.r8.D8", "--release", "--min-api", "24", "--lib", android, "--lib", home, "--output", "build", ...filesIn("build/classes", ".class"));

// Android only accepts an update signed with the same key as the installed app, so this folder must be kept.
const key = path.join(signing, "key.p12"), password = path.join(signing, "password.txt");
if (!existsSync(key)) {
  mkdirSync(signing, { recursive: true });
  writeFileSync(password, randomBytes(24).toString("base64url"), { mode: 0o600 });
  execFileSync(jdk("keytool"), ["-genkeypair", "-alias", "home", "-keyalg", "RSA", "-keysize", "3072", "-validity", "10950", "-dname", "CN=Home dashboard",
    "-storetype", "PKCS12", "-keystore", key, "-storepass:file", password], { stdio: "pipe" });
  console.log("Made a signing key in apps/android/signing. Back that folder up and keep it private.");
}
run(jdk("java"), "-cp", apksig, "tools/Pack.java", "build/resources.apk", "build/classes.dex", key, password, apk);
console.log(`Built downloads/home-dashboard.apk (${Math.round(statSync(apk).size / 1024)} KB)`);
