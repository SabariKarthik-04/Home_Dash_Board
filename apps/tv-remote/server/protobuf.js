// The small part of Google's protobuf format that the TV protocol uses.
// A message is written as { fieldNumber: value }; numbers, strings, Buffers and nested messages are supported.

function varint(n) {
  const out = [];
  for (n = BigInt.asUintN(64, BigInt(n)); n > 127n; n >>= 7n) out.push(Number(n & 127n) | 128);
  return Buffer.from([...out, Number(n)]);
}
export function encode(message) {
  return Buffer.concat(Object.entries(message).map(([field, value]) => {
    if (typeof value === "number") return Buffer.concat([varint(field << 3), varint(value)]);
    const body = Buffer.isBuffer(value) ? value : typeof value === "string" ? Buffer.from(value) : encode(value);
    return Buffer.concat([varint((field << 3) | 2), varint(body.length), body]);
  }));
}
/** Messages are sent with their length in front. */
export const frame = (message) => {
  const body = encode(message);
  return Buffer.concat([varint(body.length), body]);
};

function readVarint(data, at) {
  let value = 0n;
  for (let shift = 0n; shift < 70n; shift += 7n) {
    if (at >= data.length) return null;
    const byte = data[at++];
    value |= BigInt(byte & 127) << shift;
    if (byte < 128) return { value: Number(BigInt.asIntN(64, value)), at };
  }
  throw new Error("Bad number in message");
}
/** Field number → value. Nested messages stay as Buffers; decode them again when needed. */
export function decode(data) {
  const out = {};
  for (let at = 0; at < data.length; ) {
    const tag = readVarint(data, at);
    if (!tag) break;
    at = tag.at;
    const field = tag.value >>> 3, type = tag.value & 7;
    if (type === 0) {
      const v = readVarint(data, at);
      if (!v) break;
      out[field] = v.value;
      at = v.at;
    } else if (type === 2) {
      const size = readVarint(data, at);
      if (!size) break;
      out[field] = data.subarray(size.at, size.at + size.value);
      at = size.at + size.value;
    } else if (type === 5) at += 4;
    else if (type === 1) at += 8;
    else throw new Error("Unknown field type");
  }
  return out;
}
/** Collects incoming data and calls `onMessage` for each complete message. */
export function reader(onMessage) {
  let pending = Buffer.alloc(0);
  return (chunk) => {
    pending = Buffer.concat([pending, chunk]);
    for (;;) {
      const size = readVarint(pending, 0);
      if (!size) return;
      if (size.value < 0 || size.value > 1 << 20) throw new Error("Message too large");
      if (pending.length < size.at + size.value) return;
      const body = pending.subarray(size.at, size.at + size.value);
      pending = pending.subarray(size.at + size.value);
      onMessage(decode(body));
    }
  };
}
