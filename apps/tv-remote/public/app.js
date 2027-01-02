const main = document.getElementById("app");
const $ = (id) => document.getElementById(id);
let state = null;      // what the server last told us
let view = "";         // "remote", "find", "code" or "message"
let chosen = null;     // id of the TV being controlled
try { chosen = localStorage.getItem("tv"); } catch { /* storage is off: start with the first TV */ }

async function call(method, url, body) {
  let res, data;
  try {
    res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body && JSON.stringify(body) });
    data = await res.json();
  } catch {
    throw new Error("The server didn’t answer. Check your connection.");
  }
  if (res.ok) return data;
  if (res.status === 401) showSignIn(data);
  throw new Error(data.error);
}
const post = (url, body = {}) => call("POST", url, body);

function show(name) {
  view = name;
  main.replaceChildren($(name).content.cloneNode(true));
}
function message(...content) {
  view = "message";
  const p = document.createElement("p");
  p.append(...content);
  main.replaceChildren(p);
}
function showSignIn({ dashboardPort: port, dashboardHost }) {
  const link = document.createElement("a");
  // Under a path, such as /remote/, the dashboard is at this very address.
  const home = location.pathname === "/" ? dashboardHost ?? `${location.hostname}${port ? `:${port}` : ""}` : location.host;
  link.href = `${location.protocol}//${home}/login`;
  link.target = "_top";
  link.textContent = "Sign in to the dashboard";
  message(link, dashboardHost || home === location.host ? ", then come back here." : " at this same address, then come back here.");
}
function setProblem(text = "") {
  const el = $("problem");
  if (el) el.textContent = text;
}

/* ---------- The remote ---------- */
const STATUS = {
  connecting: "Connecting…",
  off: "Not answering. It may be unplugged or off the Wi-Fi.",
  unpaired: "The TV no longer accepts this remote. An admin needs to add it again.",
};
function update() {
  const tv = state.tvs.find((t) => t.id === chosen) ?? state.tvs[0];
  chosen = tv.id;
  const select = $("tv");
  if (document.activeElement !== select)
    select.replaceChildren(...state.tvs.map((t) => new Option(t.name, t.id, false, t.id === chosen)));
  select.disabled = state.tvs.length < 2;
  const text = STATUS[tv.status] ?? (tv.on === false ? "On standby" : "Connected");
  if ($("status").textContent !== text) $("status").textContent = text;
  $("volume").textContent = !tv.volume ? "Volume" : tv.volume.muted ? "Muted" : `Vol ${tv.volume.level}`;
  for (const b of main.querySelectorAll("[data-key],[data-app]")) b.disabled = tv.status !== "ready";
}
let failing = false;
async function press(body, url = "api/press") {
  try {
    await post(url, { id: chosen, ...body });
    if (failing) { failing = false; setProblem(); }
  } catch (e) {
    failing = true;
    setProblem(e.message);
  }
}
function showRemote() {
  show("remote");
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]) {
    const b = document.createElement("button");
    b.dataset.key = b.textContent = n;
    if (n === 0) b.style.gridColumn = "2";
    $("numbers").append(b);
  }
  main.querySelector(".admin").hidden = !state.admin;
  $("tv").onchange = (e) => {
    chosen = e.target.value;
    try { localStorage.setItem("tv", chosen); } catch { /* not remembered */ }
    e.target.blur();
    update();
  };
  $("add").onclick = showFind;
  $("remove").onclick = async () => {
    if (!confirm("Remove this TV? You’ll need the code from its screen to add it again.")) return;
    try { await post("api/remove", { id: chosen }); await refresh(); } catch (e) { setProblem(e.message); }
  };
  update();
}
// Arrows, volume and channel repeat while held down.
let repeat;
const stopRepeat = () => { clearTimeout(repeat); repeat = undefined; };
let heldDown = false;
main.addEventListener("pointerdown", (e) => {
  const b = e.target.closest("[data-repeat]");
  heldDown = false;
  if (!b || b.disabled || e.button) return;
  const again = () => { heldDown = true; press({ key: b.dataset.key }); repeat = setTimeout(again, 180); };
  stopRepeat();
  repeat = setTimeout(again, 450);
});
for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, stopRepeat);
main.addEventListener("pointerleave", stopRepeat);
main.addEventListener("contextmenu", (e) => { if (e.target.closest("[data-key]")) e.preventDefault(); });
main.addEventListener("click", (e) => {
  const b = e.target.closest("[data-key],[data-app]");
  if (!b) return;
  if (heldDown && e.detail) { heldDown = false; return; } // the hold already sent it
  navigator.vibrate?.(10);
  if (b.dataset.app) press({ app: b.dataset.app }, "api/open");
  else press({ key: b.dataset.key });
});
// On a computer, the keyboard works too.
const KEYBOARD = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "ok", Backspace: "back" };
document.addEventListener("keydown", (e) => {
  if (view !== "remote" || !KEYBOARD[e.key] || e.target.closest("button, select, summary, input")) return;
  e.preventDefault();
  press({ key: KEYBOARD[e.key] });
});

/* ---------- Adding a TV ---------- */
function showFind() {
  show("find");
  $("cancel").hidden = !state.tvs.length;
  $("cancel").onclick = showRemote;
  $("search").onclick = search;
  search();
}
async function search() {
  const button = $("search"), list = $("list");
  button.disabled = true;
  button.textContent = "Searching…";
  setProblem();
  try {
    const { found } = await post("api/search");
    if (view !== "find") return;
    list.replaceChildren(...found.map((tv) => {
      const li = document.createElement("li"), text = document.createElement("div"), name = document.createElement("b"), info = document.createElement("p"), pair = document.createElement("button");
      text.className = "grow";
      name.textContent = tv.name;
      info.className = "muted";
      info.textContent = tv.paired ? `${tv.host} · already added` : tv.host;
      text.append(name, info);
      pair.className = "primary";
      pair.textContent = tv.paired ? "Pair again" : "Pair";
      pair.onclick = async () => {
        pair.disabled = true;
        pair.textContent = "Asking TV…";
        setProblem();
        try { await post("api/pair", { id: tv.id }); showCode(tv); }
        catch (e) { setProblem(e.message); pair.disabled = false; pair.textContent = "Pair"; }
      };
      li.append(text, pair);
      return li;
    }));
    if (!found.length) setProblem("No Android TV or TV box found. Check that it’s on and on the same Wi-Fi.");
  } catch (e) {
    if (view === "find") setProblem(e.message);
  }
  if (view === "find") { button.disabled = false; button.textContent = "Search again"; }
}
function showCode(tv) {
  show("code");
  $("name").textContent = tv.name;
  $("value").focus();
  $("cancel").onclick = () => { post("api/pair/cancel").catch(() => {}); showFind(); };
  main.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    const button = e.target.querySelector(".primary");
    button.disabled = true;
    setProblem();
    try {
      await post("api/pair/code", { code: $("value").value });
      chosen = tv.id;
      view = "";
      await refresh();
    } catch (err) {
      setProblem(err.message);
      button.disabled = false;
      $("value")?.select();
    }
  };
}

/* ---------- Keeping up to date ---------- */
async function refresh() {
  try {
    state = await call("GET", "api/state");
    if (view === "find" || view === "code") return;
    if (!state.tvs.length) {
      if (state.admin) showFind();
      else message("No TV has been added yet. Ask an admin to add one.");
    } else if (view !== "remote") showRemote();
    else update();
  } catch (e) {
    if (view === "remote") { failing = true; setProblem(e.message); }
    else if (view !== "message" && view !== "find" && view !== "code") message(e.message);
  }
}
async function loop() {
  if (document.visibilityState === "visible") await refresh();
  setTimeout(loop, 2000);
}
loop();
