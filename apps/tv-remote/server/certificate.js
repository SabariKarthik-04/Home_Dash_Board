import { generateKeyPairSync, randomBytes, sign } from "node:crypto";

// The TV remembers a remote by its certificate, so this app needs one of its own.
// Node can read certificates but not create them, so the few fields needed are written out here (X.509, DER).

const tlv = (tag, ...parts) => {
  const body = Buffer.concat(parts);
  const size = body.length < 128 ? Buffer.from([body.length])
    : body.length < 256 ? Buffer.from([0x81, body.length]) : Buffer.from([0x82, body.length >> 8, body.length & 255]);
  return Buffer.concat([Buffer.from([tag]), size, body]);
};
const sequence = (...parts) => tlv(0x30, ...parts);
const SHA256_RSA = sequence(tlv(0x06, Buffer.from("2a864886f70d01010b", "hex")), tlv(0x05));
const COMMON_NAME = tlv(0x06, Buffer.from("550403", "hex"));

export function createCertificate(name) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const serial = randomBytes(16);
  serial[0] = (serial[0] & 0x7f) | 0x40; // positive, with no leading zero
  const who = sequence(tlv(0x31, sequence(COMMON_NAME, tlv(0x0c, Buffer.from(name)))));
  const details = sequence(
    tlv(0xa0, tlv(0x02, Buffer.from([2]))), // version 3
    tlv(0x02, serial),
    SHA256_RSA,
    who,
    sequence(tlv(0x17, Buffer.from("240101000000Z")), tlv(0x17, Buffer.from("491231235959Z"))), // 2024 to 2049
    who,
    publicKey.export({ type: "spki", format: "der" }),
  );
  const der = sequence(details, SHA256_RSA, tlv(0x03, Buffer.from([0]), sign("sha256", details, privateKey)));
  return {
    key: privateKey.export({ type: "pkcs8", format: "pem" }),
    cert: `-----BEGIN CERTIFICATE-----\n${der.toString("base64").match(/.{1,64}/g).join("\n")}\n-----END CERTIFICATE-----\n`,
  };
}
