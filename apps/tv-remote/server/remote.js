import tls from "node:tls";
import { decode, frame, reader } from "./protobuf.js";

const PORT = 6466;
const FEATURES = 622; // keys, power, volume and opening apps
const IDLE_MS = 60_000;

/** Android key codes. */
export const KEYS = {
  home: 3, back: 4, up: 19, down: 20, left: 21, right: 22, ok: 23, volumeUp: 24, volumeDown: 25, power: 26,
  delete: 67, menu: 82, playPause: 85, rewind: 89, forward: 90, mute: 164, info: 165, channelUp: 166, channelDown: 167, guide: 172,
  ...Object.fromEntries(Array.from({ length: 10 }, (_, n) => [n, 7 + n])),
};
export const APPS = {
  youtube: "https://www.youtube.com",
  netflix: "https://www.netflix.com/title",
  prime: "https://app.primevideo.com",
  hotstar: "https://www.hotstar.com",
};

/**
 * Keeps one connection to a paired TV, only while someone is using the remote.
 * status: "connecting", "ready", "off" (no answer) or "unpaired" (the TV no longer accepts this app)
 */
export class Remote {
  status = "connecting";
  on = null;
  volume = null;
  #socket = null;
  #lastUsed = 0;
  #retryAt = 0;

  constructor(tv, identity, onLost) {
    this.tv = tv;
    this.identity = identity;
    this.onLost = onLost;
  }

  /** Call whenever someone looks at or uses the remote. */
  touch() {
    this.#lastUsed = Date.now();
    if (!this.#socket && Date.now() >= this.#retryAt) this.#open();
  }
  close() {
    this.#socket?.destroy();
  }
  #send(content) {
    if (this.status !== "ready") throw new Error("The TV isn’t connected yet. Try again in a moment.");
    this.#socket.write(frame(content));
  }
  press(key) {
    this.#send({ 10: { 1: KEYS[key], 2: 3 } }); // 3: a short press
  }
  open(app) {
    this.#send({ 90: { 1: APPS[app] } });
  }

  #open() {
    const socket = (this.#socket = tls.connect({ host: this.tv.host, port: PORT, ...this.identity, rejectUnauthorized: false }));
    let met = false, wrongTv = false, rejected = false;
    if (this.status !== "ready") this.status = this.status === "unpaired" ? "unpaired" : "connecting";
    const idle = setInterval(() => { if (Date.now() - this.#lastUsed > IDLE_MS) socket.destroy(); }, 10_000);
    socket.setTimeout(5000, () => socket.destroy());
    socket.once("secureConnect", () => {
      met = true;
      // Only ever control the TV that was paired, even if another device now has its address.
      if (socket.getPeerX509Certificate()?.fingerprint256 !== this.tv.id) { wrongTv = true; socket.destroy(); }
      socket.setTimeout(20_000); // the TV sends a ping every five seconds
    });
    const ready = () => { this.status = "ready"; };
    const read = reader((m) => {
      if (m[1]) socket.write(frame({ 1: { 1: FEATURES, 2: { 1: "Home dashboard", 2: "Home", 3: 1, 4: "1", 5: "home-tv-remote", 6: "1.0.0" } } }));
      else if (m[2]) { socket.write(frame({ 2: { 1: FEATURES } })); ready(); }
      else if (m[8]) socket.write(frame({ 9: { 1: decode(m[8])[1] ?? 0 } }));
      else if (m[40]) { this.on = !!decode(m[40])[1]; ready(); }
      else if (m[50]) {
        const v = decode(m[50]);
        this.volume = v[6] ? { level: v[7] ?? 0, max: v[6], muted: !!v[8] } : null;
      }
    });
    socket.on("data", (chunk) => { try { read(chunk); } catch { socket.destroy(); } });
    // Older TVs turn an unknown remote away during the handshake itself.
    socket.on("error", (e) => { rejected = /SSL|ALERT/.test(e.code ?? ""); });
    socket.once("close", () => {
      clearInterval(idle);
      // Meeting the TV and being dropped before it says anything means it doesn't know this app.
      const refused = (met || rejected) && !wrongTv && this.status !== "ready";
      this.status = refused ? "unpaired" : "off";
      this.#socket = null;
      this.#retryAt = Date.now() + 3000;
      if (!refused) this.onLost(this.tv);
    });
  }
}
