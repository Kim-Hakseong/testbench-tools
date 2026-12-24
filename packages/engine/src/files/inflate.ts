// DEFLATE decompression (RFC 1951) and the zlib wrapper (RFC 1950). Pure TS, synchronous.
//
// The browser's DecompressionStream is asynchronous, which does not fit a reader
// that decodes one block in the middle of reading a value. The caller says how
// long the result may be, so a damaged or hostile block cannot grow without end.

export class InflateError extends Error {}

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** One lookup by the next `bits` bits: symbol << 4 | length of its code; 0 = no such code. */
interface Codes { table: Uint16Array; bits: number }

function buildCodes(lengths: Uint8Array): Codes {
  let bits = 0;
  const count = new Uint16Array(16);
  for (const l of lengths) if (l) { count[l]!++; if (l > bits) bits = l; }
  if (bits === 0) return { table: new Uint16Array(1), bits: 0 };
  const next = new Uint16Array(16);
  let code = 0;
  for (let l = 1; l <= bits; l++) {
    code = (code + count[l - 1]!) << 1;
    next[l] = code;
    if (code + count[l]! > 1 << l) throw new InflateError("over-full code");
  }
  const table = new Uint16Array(1 << bits);
  for (let s = 0; s < lengths.length; s++) {
    const l = lengths[s]!;
    if (!l) continue;
    let c = next[l]!++, r = 0;
    for (let i = 0; i < l; i++) { r = (r << 1) | (c & 1); c >>= 1; }
    for (let i = r; i < table.length; i += 1 << l) table[i] = (s << 4) | l;
  }
  return { table, bits };
}

let fixed: { lit: Codes; dist: Codes } | null = null;
function fixedCodes() {
  if (!fixed) {
    const l = new Uint8Array(288).fill(8, 0, 144).fill(9, 144, 256).fill(7, 256, 280).fill(8, 280, 288);
    fixed = { lit: buildCodes(l), dist: buildCodes(new Uint8Array(30).fill(5)) };
  }
  return fixed;
}

/** Decompresses a raw DEFLATE stream to at most `maxLength` bytes. */
export function inflateRaw(src: Uint8Array, maxLength: number): Uint8Array {
  const out = new Uint8Array(maxLength);
  let at = 0, hold = 0, have = 0, pos = 0;

  // Bits past the end read as zero; running far past it is an error.
  const need = (n: number) => {
    while (have < n) {
      if (pos > src.length + 4) throw new InflateError("data ends too early");
      hold |= (src[pos++] ?? 0) << have;
      have += 8;
    }
  };
  const take = (n: number) => {
    if (n === 0) return 0;
    need(n);
    const v = hold & ((1 << n) - 1);
    hold >>>= n;
    have -= n;
    return v;
  };
  const symbol = (c: Codes) => {
    need(c.bits);
    const e = c.table[hold & ((1 << c.bits) - 1)]!;
    const l = e & 15;
    if (l === 0) throw new InflateError("invalid code");
    hold >>>= l;
    have -= l;
    return e >> 4;
  };

  for (let last = 0; !last; ) {
    last = take(1);
    const kind = take(2);
    if (kind === 0) {
      hold >>>= have & 7;
      have -= have & 7;
      const len = take(16), inv = take(16);
      if ((len ^ inv) !== 0xffff) throw new InflateError("invalid stored block");
      pos -= have >> 3; // whole bytes already taken into `hold`
      hold = 0;
      have = 0;
      if (pos + len > src.length || at + len > maxLength) throw new InflateError("stored block too long");
      out.set(src.subarray(pos, pos + len), at);
      pos += len;
      at += len;
      continue;
    }
    if (kind === 3) throw new InflateError("invalid block type");
    let lit: Codes, dist: Codes;
    if (kind === 1) ({ lit, dist } = fixedCodes());
    else {
      const nLit = take(5) + 257, nDist = take(5) + 1, nCode = take(4) + 4;
      const lengths = new Uint8Array(19);
      for (let i = 0; i < nCode; i++) lengths[CODE_ORDER[i]!] = take(3);
      const codes = buildCodes(lengths);
      const all = new Uint8Array(nLit + nDist);
      for (let i = 0; i < all.length; ) {
        const s = symbol(codes);
        if (s < 16) { all[i++] = s; continue; }
        if (s === 16 && i === 0) throw new InflateError("invalid repeat");
        const value = s === 16 ? all[i - 1]! : 0;
        const times = s === 16 ? 3 + take(2) : s === 17 ? 3 + take(3) : 11 + take(7);
        if (i + times > all.length) throw new InflateError("invalid repeat");
        all.fill(value, i, i + times);
        i += times;
      }
      lit = buildCodes(all.subarray(0, nLit));
      dist = buildCodes(all.subarray(nLit));
    }
    for (;;) {
      const s = symbol(lit);
      if (s < 256) {
        if (at >= maxLength) throw new InflateError("more data than announced");
        out[at++] = s;
        continue;
      }
      if (s === 256) break;
      if (s > 285) throw new InflateError("invalid length");
      const len = LENGTH_BASE[s - 257]! + take(LENGTH_EXTRA[s - 257]!);
      const d = symbol(dist);
      if (d > 29) throw new InflateError("invalid distance");
      const back = DIST_BASE[d]! + take(DIST_EXTRA[d]!);
      if (back > at) throw new InflateError("distance too far back");
      if (at + len > maxLength) throw new InflateError("more data than announced");
      if (back >= len) { out.copyWithin(at, at - back, at - back + len); at += len; }
      else for (const end = at + len; at < end; at++) out[at] = out[at - back]!;
    }
  }
  return at === maxLength ? out : out.subarray(0, at);
}

/** The same for a stream with the two-byte zlib header. The checksum at the end is not verified. */
export function inflateZlib(src: Uint8Array, maxLength: number): Uint8Array {
  if (src.length < 2 || (src[0]! & 15) !== 8 || ((src[0]! << 8) | src[1]!) % 31 !== 0 || src[1]! & 32) throw new InflateError("not a zlib stream");
  return inflateRaw(src.subarray(2), maxLength);
}
