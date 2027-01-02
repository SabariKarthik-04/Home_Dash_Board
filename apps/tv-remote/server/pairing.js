import { createHash, X509Certificate } from "node:crypto";
import tls from "node:tls";
import { frame, reader } from "./protobuf.js";

const PORT = 6467;
const OK = 200;
const HEX_CODE = { 1: 3, 2: 6 }; // hexadecimal, six characters
const message = (content) => frame({ 1: 2, 2: OK, ...content }); // protocol version 2

/** The TV and this app each prove they know the code by hashing it with both public keys. */
export function secretFor(clientCert, serverCert, code) {
  const hash = createHash("sha256");
  for (const cert of [clientCert, serverCert]) {
    const { n, e } = cert.publicKey.export({ format: "jwk" });
    hash.update(Buffer.from(n, "base64url")).update(Buffer.from(e, "base64url"));
  }
  return hash.update(Buffer.from(code.slice(2), "hex")).digest();
}

/** Asks the TV to show a code. Resolves once it's on the screen. */
export function startPairing(host, identity, expectedId) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port: PORT, ...identity, rejectUnauthorized: false });
    let finished; // settles the wait for the TV's answer to the code
    let over = false;
    let tvCert; // Node only hands this over reliably right after connecting
    const end = (error) => {
      if (over) return;
      over = true;
      socket.destroy();
      reject(error);
      finished?.reject(error);
    };
    const session = {
      get over() { return over; },
      cancel: () => end(new Error("Pairing was cancelled.")),
      /** A mistyped code is noticed here and never reaches the TV, so it can simply be typed again. */
      enter(code) {
        const secret = secretFor(new X509Certificate(identity.cert), tvCert, code);
        if (secret[0] !== parseInt(code.slice(0, 2), 16)) return Promise.reject(new Error("That code doesn’t match. Check the TV and try again."));
        return new Promise((res, rej) => {
          finished = { resolve: res, reject: rej };
          socket.write(message({ 40: { 1: secret } }));
        });
      },
    };
    // The TV shows the code for a few minutes at most.
    setTimeout(() => end(new Error("Pairing took too long. Start again.")), 180_000).unref();
    socket.setTimeout(10_000, () => end(new Error("The TV didn’t answer. Make sure it’s switched on.")));
    socket.once("error", () => end(new Error("The TV ended the connection. Make sure it’s switched on, then try again.")));
    socket.once("close", () => end(new Error("The TV closed the pairing screen. Start again.")));
    socket.once("secureConnect", () => {
      tvCert = socket.getPeerX509Certificate();
      if (tvCert?.fingerprint256 !== expectedId) return end(new Error("A different device answered. Search again."));
      socket.write(message({ 10: { 1: "atvremote", 2: "Home dashboard" } }));
    });
    const read = reader((m) => {
      if (m[2] !== OK) return end(new Error(m[2] === 402 ? "The TV didn’t accept that code. Start again." : "The TV refused to pair. Start again."));
      if (m[11]) socket.write(message({ 20: { 1: HEX_CODE, 3: 1 } }));
      else if (m[20]) socket.write(message({ 30: { 1: HEX_CODE, 2: 1 } }));
      else if (m[31]) { socket.setTimeout(0); resolve(session); }
      else if (m[41]) { over = true; socket.destroy(); finished?.resolve(); }
    });
    socket.on("data", (chunk) => { try { read(chunk); } catch (e) { end(e); } });
  });
}
