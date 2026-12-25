// CRCs of 1 to 64 bits, for data that arrives in pieces (a file), and the same
// calculation written out as C. checksum.ts stays the engine for the fixed
// models up to 32 bits; this one keeps the register in two 32-bit halves,
// because BigInt arithmetic per byte is about a hundred times slower.
import { CRC_PRESETS } from "./checksum";

export interface WideCrcParams {
  width: number; // 1..64
  poly: bigint;
  init: bigint;
  refin: boolean;
  refout: boolean;
  xorout: bigint;
}

export interface WideCrcPreset extends WideCrcParams {
  name: string;
}

const wide = (name: string, width: number, poly: bigint, init: bigint, ref: boolean, xorout: bigint): WideCrcPreset =>
  ({ name, width, poly, init, refin: ref, refout: ref, xorout });
const F40 = 0xffffffffffn, F64 = 0xffffffffffffffffn;

/** All models of the tool: those of checksum.ts, then the RevEng catalogue's models of 40 and 64 bits. */
export const WIDE_CRC_PRESETS: WideCrcPreset[] = [
  ...CRC_PRESETS.map((p) => ({ ...p, poly: BigInt(p.poly), init: BigInt(p.init), xorout: BigInt(p.xorout) })),
  wide("CRC-40/GSM", 40, 0x0004820009n, 0n, false, F40),
  wide("CRC-64/ECMA-182", 64, 0x42f0e1eba9ea3693n, 0n, false, 0n),
  wide("CRC-64/XZ", 64, 0x42f0e1eba9ea3693n, F64, true, F64),
  wide("CRC-64/WE", 64, 0x42f0e1eba9ea3693n, F64, false, F64),
  wide("CRC-64/GO-ISO", 64, 0x1bn, F64, true, F64),
  wide("CRC-64/NVME", 64, 0xad93d23594c93659n, F64, true, F64),
  wide("CRC-64/REDIS", 64, 0xad93d23594c935a9n, 0n, true, 0n),
  wide("CRC-64/MS", 64, 0x259c84cba6426349n, F64, true, 0n),
];

export const widthMaskBig = (width: number): bigint => (1n << BigInt(width)) - 1n;

/** Reverses the low `width` bits. */
export function reflectBig(value: bigint, width: number): bigint {
  let out = 0n;
  for (let i = 0; i < width; i++) out = (out << 1n) | ((value >> BigInt(i)) & 1n);
  return out;
}

const lo32 = (v: bigint) => Number(v & 0xffffffffn) >>> 0;
const hi32 = (v: bigint) => Number((v >> 32n) & 0xffffffffn) >>> 0;

/** A CRC over data that arrives in pieces. */
export class CrcStream {
  private readonly tableHi = new Uint32Array(256);
  private readonly tableLo = new Uint32Array(256);
  private hi: number;
  private lo: number;

  constructor(private readonly p: WideCrcParams) {
    const mask = widthMaskBig(p.width), up = BigInt(64 - p.width);
    // Reflected input: the register runs to the right, bits reversed. Otherwise it
    // runs to the left, moved up to bit 63. Either way one step takes a whole byte
    // at any width, below 8 bits too.
    const poly = p.refin ? reflectBig(p.poly & mask, p.width) : (p.poly & mask) << up;
    const start = p.refin ? reflectBig(p.init & mask, p.width) : (p.init & mask) << up;
    for (let n = 0; n < 256; n++) {
      let r = p.refin ? BigInt(n) : BigInt(n) << 56n;
      for (let b = 0; b < 8; b++) {
        if (p.refin) r = r & 1n ? (r >> 1n) ^ poly : r >> 1n;
        else r = (r >> 63n ? (r << 1n) ^ poly : r << 1n) & 0xffffffffffffffffn;
      }
      this.tableHi[n] = hi32(r);
      this.tableLo[n] = lo32(r);
    }
    this.hi = hi32(start);
    this.lo = lo32(start);
  }

  update(data: Uint8Array): this {
    const { tableHi, tableLo } = this;
    let hi = this.hi, lo = this.lo;
    if (this.p.refin) {
      for (let i = 0; i < data.length; i++) {
        const n = (lo ^ data[i]!) & 0xff;
        lo = ((lo >>> 8) | (hi << 24)) ^ tableLo[n]!;
        hi = (hi >>> 8) ^ tableHi[n]!;
      }
    } else {
      for (let i = 0; i < data.length; i++) {
        const n = (hi >>> 24) ^ data[i]!;
        hi = ((hi << 8) | (lo >>> 24)) ^ tableHi[n]!;
        lo = (lo << 8) ^ tableLo[n]!;
      }
    }
    this.hi = hi >>> 0;
    this.lo = lo >>> 0;
    return this;
  }

  value(): bigint {
    const { width, refin, refout, xorout } = this.p;
    let r = (BigInt(this.hi) << 32n) | BigInt(this.lo);
    if (!refin) r >>= BigInt(64 - width);
    if (refin !== refout) r = reflectBig(r, width);
    return (r ^ xorout) & widthMaskBig(width);
  }
}

export const crcWide = (data: Uint8Array, p: WideCrcParams): bigint => new CrcStream(p).update(data).value();

/** The CRC as bytes in both orders; a width such as 12 bits fills the upper byte with zeros. */
export function crcWideBytes(value: bigint, width: number): { le: number[]; be: number[] } {
  const le: number[] = [];
  for (let i = 0; i < Math.ceil(width / 8); i++) le.push(Number((value >> BigInt(8 * i)) & 0xffn));
  return { le, be: [...le].reverse() };
}

/** The name of the model with exactly these parameters. */
export function wideCrcName(p: WideCrcParams): string | null {
  return WIDE_CRC_PRESETS.find((q) => q.width === p.width && q.poly === p.poly && q.init === p.init && q.xorout === p.xorout && q.refin === p.refin && q.refout === p.refout)?.name ?? null;
}

/**
 * Data sheets and C code often print the polynomial with its bits reversed (0xA001
 * for 0x8005). Returns the normal form if `poly` is the reversed form of a known
 * polynomial and is not one itself.
 */
export function unreversedPoly(poly: bigint, width: number): bigint | null {
  const known = WIDE_CRC_PRESETS.filter((q) => q.width === width);
  if (known.some((q) => q.poly === poly)) return null;
  const turned = reflectBig(poly, width);
  return known.some((q) => q.poly === turned) ? turned : null;
}

// ---------------------------------------------------------------------------
// The same calculation in C
// ---------------------------------------------------------------------------

const cName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

/**
 * C99 source of a function that returns this CRC. `table`: 256 entries, one step
 * for each byte, instead of eight for each byte without a table.
 */
export function crcAsC(p: WideCrcParams, table: boolean, name = wideCrcName(p) ?? `crc${p.width}`): string {
  const bits = p.width <= 8 ? 8 : p.width <= 16 ? 16 : p.width <= 32 ? 32 : 64;
  const T = `uint${bits}_t`, digits = bits / 4, fn = cName(name), up = BigInt(bits - p.width), mask = widthMaskBig(p.width);
  const hex = (v: bigint) => `0x${v.toString(16).toUpperCase().padStart(digits, "0")}${bits === 64 ? "ULL" : bits === 32 ? "UL" : "U"}`;
  const poly = p.refin ? reflectBig(p.poly & mask, p.width) : (p.poly & mask) << up;
  const init = p.refin ? reflectBig(p.init & mask, p.width) : (p.init & mask) << up;
  const top = hex(1n << BigInt(bits - 1));
  const step = p.refin ? `(crc & 1U) ? (${T})((crc >> 1) ^ ${hex(poly)}) : (${T})(crc >> 1)` : `(crc & ${top}) ? (${T})((crc << 1) ^ ${hex(poly)}) : (${T})(crc << 1)`;
  const hexIn = (v: bigint) => `0x${v.toString(16).toUpperCase().padStart(Math.ceil(p.width / 4), "0")}`;
  const check = crcWide(new TextEncoder().encode("123456789"), p);
  const lines = [
    "#include <stdint.h>",
    "#include <stddef.h>",
    "",
    `/* ${name}: width ${p.width}, poly ${hexIn(p.poly & mask)}, init ${hexIn(p.init & mask)}, refin ${p.refin}, refout ${p.refout}, xorout ${hexIn(p.xorout & mask)}`,
    ` * The nine characters "123456789" give ${hexIn(check)}. */`,
  ];
  if (table) {
    const entries: string[] = [];
    for (let n = 0; n < 256; n++) {
      let r = p.refin ? BigInt(n) : BigInt(n) << BigInt(bits - 8);
      for (let b = 0; b < 8; b++) {
        if (p.refin) r = r & 1n ? (r >> 1n) ^ poly : r >> 1n;
        else r = (r >> BigInt(bits - 1) ? (r << 1n) ^ poly : r << 1n) & widthMaskBig(bits);
      }
      entries.push(hex(r));
    }
    const per = bits === 64 ? 4 : bits === 32 ? 6 : 8;
    lines.push(`static const ${T} ${fn}_table[256] = {`);
    for (let i = 0; i < 256; i += per) lines.push(`    ${entries.slice(i, i + per).join(", ")}${i + per < 256 ? "," : ""}`);
    lines.push("};", "");
  }
  lines.push(`${T} ${fn}(const uint8_t *data, size_t len)`, "{", `    ${T} crc = ${hex(init)};`, "", "    while (len--) {");
  if (table) {
    if (bits === 8) lines.push(`        crc = ${fn}_table[crc ^ *data++];`);
    else if (p.refin) lines.push(`        crc = (${T})((crc >> 8) ^ ${fn}_table[(crc ^ *data++) & 0xFFU]);`);
    else lines.push(`        crc = (${T})((crc << 8) ^ ${fn}_table[((crc >> ${bits - 8}) ^ *data++) & 0xFFU]);`);
  } else {
    lines.push(
      p.refin || bits === 8 ? "        crc ^= *data++;" : `        crc ^= (${T})((${T})*data++ << ${bits - 8});`,
      "        for (int i = 0; i < 8; i++)",
      `            crc = ${step};`,
    );
  }
  lines.push("    }");
  if (!p.refin && up) lines.push(`    crc >>= ${up};`);
  if (p.refin !== p.refout) {
    lines.push("", `    ${T} out = 0;   /* RefIn and RefOut differ: reverse the ${p.width} bits */`, `    for (int i = 0; i < ${p.width}; i++)`, `        out = (${T})((out << 1) | ((crc >> i) & 1U));`, "    crc = out;");
  }
  lines.push((p.xorout & mask) === 0n ? "    return crc;" : `    return (${T})(crc ^ ${hex(p.xorout & mask)});`, "}", "");
  return lines.join("\n");
}
