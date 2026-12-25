// Numbers in bytes and back, in the four orders found in practice. Pure TS, no DOM.

export const NUMBER_KINDS = ["unsigned", "signed", "float"] as const;
export type NumberKind = (typeof NUMBER_KINDS)[number];

/**
 * How the bytes A B C D of a value (A is the most significant) stand in memory:
 * big = A B C D, little = D C B A, wordSwap = C D A B (low word first),
 * byteSwap = B A D C. The last two need whole 16-bit words.
 */
export const BYTE_ORDERS = ["big", "little", "wordSwap", "byteSwap"] as const;
export type ByteOrder = (typeof BYTE_ORDERS)[number];

/** Reverses the bytes inside every group of `size`; a rest shorter than a group stays as it is. */
export function reverseInGroups(b: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(b);
  for (let i = 0; i + size <= b.length; i += size) out.subarray(i, i + size).reverse();
  return out;
}

/** The bytes of one value in the order A B C D …, whatever order they came in. Its own inverse. */
export function toBigEndian(b: Uint8Array, order: ByteOrder): Uint8Array {
  if (order === "big") return new Uint8Array(b);
  if (order === "little") return reverseInGroups(b, b.length);
  if (order === "byteSwap") return reverseInGroups(b, 2);
  return reverseInGroups(reverseInGroups(b, b.length), 2);
}

/** The shortest decimal that is stored as the same float32. */
export function shortFloat32(v: number): string {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? "NaN" : v < 0 ? "-Infinity" : "Infinity";
  if (Object.is(v, -0)) return "-0";
  for (let digits = 1; digits < 9; digits++) {
    const s = Number(v.toPrecision(digits));
    if (Math.fround(s) === v) return String(s);
  }
  return String(Number(v.toPrecision(9)));
}

/** One value of 1 to 8 bytes as text; a float only in 4 or 8 bytes. */
export function readNumber(b: Uint8Array, order: ByteOrder, kind: NumberKind): string {
  const be = toBigEndian(b, order);
  if (kind === "float") {
    const view = new DataView(be.buffer);
    if (b.length === 4) return shortFloat32(view.getFloat32(0));
    if (b.length !== 8) return "";
    const v = view.getFloat64(0);
    return Object.is(v, -0) ? "-0" : String(v);
  }
  let v = 0n;
  for (const x of be) v = (v << 8n) | BigInt(x);
  return String(kind === "signed" ? BigInt.asIntN(8 * b.length, v) : v);
}

export type NumberBytes = { ok: true; bytes: Uint8Array } | { ok: false; reason: "syntax" | "range"; min?: string; max?: string };

/** A typed number as big-endian bytes. Integers in decimal, or in hex with 0x. */
export function numberToBytes(text: string, bytes: number, kind: NumberKind): NumberBytes {
  const s = text.trim().replace(/−/g, "-").replace(/_/g, "");
  if (kind === "float") {
    const special = /^([+-]?)(inf|infinity|nan)$/i.exec(s);
    if (!special && !/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return { ok: false, reason: "syntax" };
    const v = special ? (/nan/i.test(special[2]!) ? NaN : special[1] === "-" ? -Infinity : Infinity) : Number(s);
    const view = new DataView(new ArrayBuffer(bytes));
    if (bytes === 4) {
      if (!special && !Number.isFinite(Math.fround(v))) return { ok: false, reason: "range", min: "-3.4028235e+38", max: "3.4028235e+38" };
      view.setFloat32(0, v);
    } else {
      if (!special && !Number.isFinite(v)) return { ok: false, reason: "range", min: String(-Number.MAX_VALUE), max: String(Number.MAX_VALUE) };
      view.setFloat64(0, v);
    }
    return { ok: true, bytes: new Uint8Array(view.buffer) };
  }
  const m = /^([+-]?)(\d+|0x[0-9a-f]+)$/i.exec(s);
  if (!m) return { ok: false, reason: "syntax" };
  const bits = BigInt(8 * bytes), v = m[1] === "-" ? -BigInt(m[2]!) : BigInt(m[2]!);
  const min = kind === "signed" ? -(1n << (bits - 1n)) : 0n, max = (1n << (kind === "signed" ? bits - 1n : bits)) - 1n;
  if (v < min || v > max) return { ok: false, reason: "range", min: String(min), max: String(max) };
  const u = BigInt.asUintN(Number(bits), v), out = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i++) out[i] = Number((u >> BigInt(8 * (bytes - 1 - i))) & 0xffn);
  return { ok: true, bytes: out };
}
