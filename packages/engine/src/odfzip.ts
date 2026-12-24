// ZIP archives and DEFLATE (RFC 1951) for the OpenDocument reader. Reads only. Pure TS, no DOM.
//
// Both keep what was read before a fault, because half a letter is better than
// none. Nothing is unpacked before it is asked for, and never more than a limit.

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCE_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DISTANCE_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
/** DEFLATE cannot do better than this. */
const BEST_RATIO = 1032;

const FAST = 10;

/** A canonical Huffman code with a direct lookup for codes of up to ten bits. */
class Code {
  /** symbol << 4 | length; 0 where the code is longer or not used */
  readonly fast = new Uint16Array(1 << FAST);
  readonly count = new Uint16Array(16);
  readonly symbols: Uint16Array;

  constructor(lengths: ArrayLike<number>) {
    const count = this.count;
    for (let s = 0; s < lengths.length; s++) count[lengths[s]!]!++;
    count[0] = 0;
    let left = 1;
    for (let l = 1; l < 16; l++) {
      left = left * 2 - count[l]!;
      if (left < 0) {
        count.fill(0);
        this.symbols = new Uint16Array(0);
        return;
      }
    }
    const next = new Uint32Array(17), at = new Uint32Array(17);
    for (let l = 1, code = 0; l < 16; l++) {
      code = (code + count[l - 1]!) << 1;
      next[l] = code;
      at[l + 1] = at[l]! + count[l]!;
    }
    this.symbols = new Uint16Array(at[16]!);
    for (let s = 0; s < lengths.length; s++) {
      const l = lengths[s]!;
      if (l === 0) continue;
      this.symbols[at[l]!++] = s;
      const c = next[l]!++;
      if (l > FAST) continue;
      let r = 0;
      for (let i = 0; i < l; i++) if ((c >> i) & 1) r |= 1 << (l - 1 - i);
      for (; r < 1 << FAST; r += 1 << l) this.fast[r] = (s << 4) | l;
    }
  }
}

let fixed: [Code, Code] | null = null;
const fixedCodes = (): [Code, Code] =>
  (fixed ??= [new Code(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))), new Code(new Array<number>(30).fill(5))]);

export interface Unpacked {
  bytes: Uint8Array;
  complete: boolean;
}

export function inflate(src: Uint8Array, expected: number, limit: number): Unpacked {
  const end = src.length;
  const most = Math.min(limit, end * BEST_RATIO + 1024);
  let out = new Uint8Array(Math.max(256, Math.min(most, expected > 0 ? expected + 16 : end * 4)));
  let n = 0;
  let p = 0;
  let hold = 0;
  let held = 0;
  /** Bits behind the end of the data that were made up. */
  let made = 0;

  const room = (more: number): boolean => {
    if (n + more <= out.length) return true;
    if (n + more > most) return false;
    const bigger = new Uint8Array(Math.min(most, Math.max(n + more, out.length * 2)));
    bigger.set(out.subarray(0, n));
    out = bigger;
    return true;
  };
  const fill = (): void => {
    while (held <= 24) {
      if (p < end) hold |= src[p++]! << held;
      else made += 8;
      held += 8;
    }
  };
  const bits = (c: number): number => {
    if (held < c) fill();
    const v = hold & ((1 << c) - 1);
    hold >>>= c;
    held -= c;
    return v;
  };
  /** The next symbol, or -1 for a code that does not exist. */
  const symbol = (h: Code): number => {
    if (held < 15) fill();
    const f = h.fast[hold & 1023]!;
    if (f !== 0) {
      hold >>>= f & 15;
      held -= f & 15;
      return f >> 4;
    }
    for (let l = 1, code = 0, first = 0, index = 0; l < 16; l++) {
      code |= (hold >>> (l - 1)) & 1;
      const c = h.count[l]!;
      if (code - c < first) {
        hold >>>= l;
        held -= l;
        return h.symbols[index + code - first]!;
      }
      index += c;
      first = (first + c) << 1;
      code <<= 1;
    }
    return -1;
  };
  const result = (complete: boolean): Unpacked => ({ bytes: out.subarray(0, n), complete });

  for (;;) {
    const last = bits(1);
    const kind = bits(2);
    if (held < made) return result(false);
    if (kind === 0) {
      bits(held % 8);
      const size = bits(16);
      const check = bits(16);
      if (held < made || (size ^ 0xffff) !== check || !room(size)) return result(false);
      // Whole bytes that were taken in ahead go back.
      p -= (held - made) >> 3;
      hold = held = made = 0;
      const there = Math.min(size, end - p);
      out.set(src.subarray(p, p + there), n);
      n += there;
      p += there;
      if (there < size) return result(false);
      if (last) return result(true);
      continue;
    }
    let codes: [Code, Code];
    if (kind === 1) codes = fixedCodes();
    else if (kind === 2) {
      const a = bits(5) + 257;
      const b = bits(5) + 1;
      const c = bits(4) + 4;
      const small = new Uint8Array(19);
      for (let i = 0; i < c; i++) small[ORDER[i]!] = bits(3);
      const h = new Code(small);
      const all = new Uint8Array(a + b);
      for (let i = 0; i < a + b;) {
        const s = symbol(h);
        if (s < 0 || held < made) return result(false);
        if (s < 16) {
          all[i++] = s;
          continue;
        }
        if (s === 16 && i === 0) return result(false);
        const value = s === 16 ? all[i - 1]! : 0;
        let times = s === 16 ? bits(2) + 3 : s === 17 ? bits(3) + 3 : bits(7) + 11;
        if (i + times > a + b) return result(false);
        while (times-- > 0) all[i++] = value;
      }
      codes = [new Code(all.subarray(0, a)), new Code(all.subarray(a))];
    } else return result(false);

    const [literals, distances] = codes;
    for (;;) {
      const s = symbol(literals);
      if (s < 0 || held < made) return result(false);
      if (s < 256) {
        if (n === out.length && !room(1)) return result(false);
        out[n++] = s;
        continue;
      }
      if (s === 256) break;
      if (s > 285) return result(false);
      const length = LENGTH_BASE[s - 257]! + bits(LENGTH_EXTRA[s - 257]!);
      const d = symbol(distances);
      if (d < 0 || d > 29) return result(false);
      const distance = DISTANCE_BASE[d]! + bits(DISTANCE_EXTRA[d]!);
      if (held < made || distance > n || !room(length)) return result(false);
      if (distance >= length && length > 24) out.copyWithin(n, n - distance, n - distance + length);
      else for (let i = n, from = n - distance, stop = n + length; i < stop;) out[i++] = out[from++]!;
      n += length;
    }
    if (last) return result(true);
  }
}

let crcTables: Uint32Array[] | null = null;

export function crc32(b: Uint8Array): number {
  if (!crcTables) {
    crcTables = [0, 1, 2, 3].map(() => new Uint32Array(256));
    const [t0] = crcTables as [Uint32Array];
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
      t0[i] = c;
    }
    for (let k = 1; k < 4; k++) for (let i = 0; i < 256; i++) crcTables[k]![i] = (crcTables[k - 1]![i]! >>> 8) ^ t0[crcTables[k - 1]![i]! & 255]!;
  }
  const [t0, t1, t2, t3] = crcTables as [Uint32Array, Uint32Array, Uint32Array, Uint32Array];
  let c = 0xffffffff;
  let i = 0;
  for (const stop = b.length - 3; i < stop; i += 4) {
    c ^= b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16) | (b[i + 3]! << 24);
    c = t3[c & 255]! ^ t2[(c >>> 8) & 255]! ^ t1[(c >>> 16) & 255]! ^ t0[c >>> 24]!;
  }
  for (; i < b.length; i++) c = (c >>> 8) ^ t0[(c ^ b[i]!) & 255]!;
  return ~c >>> 0;
}

export interface ZipEntry {
  name: string;
  method: number;
  crc: number;
  start: number;
  end: number;
  size: number;
}

const LOCAL = 0x04034b50, CENTRAL = 0x02014b50, END = 0x06054b50, DESCRIPTOR = 0x08074b50;

/** An archive in memory. Falls back to walking the local headers when the directory at the end is missing. */
export class Zip {
  readonly entries: ZipEntry[] = [];
  /** The directory was missing or damaged. */
  repaired = false;
  private readonly index = new Map<string, ZipEntry>();

  private constructor(private readonly bytes: Uint8Array) {}

  /** null when this is no archive. */
  static open(bytes: Uint8Array): Zip | null {
    if (bytes.length <= 30) return null;
    const z = new Zip(bytes);
    if (!z.readDirectory()) {
      z.entries.length = 0;
      z.repaired = true;
      z.walk();
    }
    for (const e of z.entries) if (!z.index.has(e.name)) z.index.set(e.name, e);
    return z.entries.length > 0 ? z : null;
  }

  private le(at: number, n: number): number {
    if (at < 0 || at + n > this.bytes.length) return 0;
    let v = 0;
    for (let k = n - 1; k >= 0; k--) v = v * 256 + this.bytes[at + k]!;
    return v;
  }

  private text(from: number, to: number): string {
    return new TextDecoder().decode(this.bytes.subarray(from, to));
  }

  private readDirectory(): boolean {
    const { length } = this.bytes;
    let e = length - 22;
    const stop = Math.max(0, e - 65_535);
    while (e >= stop && this.le(e, 4) !== END) e--;
    if (e < stop) return false;
    let at = this.le(e + 16, 4);
    let count = this.le(e + 10, 2);
    if ((at === 0xffffffff || count === 0xffff) && this.le(e - 20, 4) === 0x07064b50) {
      const z = this.le(e - 12, 8);
      if (this.le(z, 4) === 0x06064b50) {
        count = this.le(z + 32, 8);
        at = this.le(z + 48, 8);
      }
    }
    // Files with something in front of the archive have a directory offset that is too small.
    const size = this.le(e + 12, 4);
    let shift = 0;
    if (this.le(at, 4) !== CENTRAL && this.le(e - size, 4) === CENTRAL) {
      shift = e - size - at;
      at = e - size;
    }
    for (let i = 0; i < Math.min(count, 200_000); i++) {
      if (this.le(at, 4) !== CENTRAL) return false;
      const n = this.le(at + 28, 2), x = this.le(at + 30, 2), c = this.le(at + 32, 2);
      if (at + 46 + n + x + c > length) return false;
      let packed = this.le(at + 20, 4), full = this.le(at + 24, 4), local = this.le(at + 42, 4);
      if (packed === 0xffffffff || full === 0xffffffff || local === 0xffffffff) {
        for (let p = at + 46 + n; p + 4 <= at + 46 + n + x; p += 4 + this.le(p + 2, 2)) {
          if (this.le(p, 2) !== 1) continue;
          let q = p + 4;
          if (full === 0xffffffff) { full = this.le(q, 8); q += 8; }
          if (packed === 0xffffffff) { packed = this.le(q, 8); q += 8; }
          if (local === 0xffffffff) local = this.le(q, 8);
        }
      }
      local += shift;
      if (this.le(local, 4) === LOCAL) {
        const start = local + 30 + this.le(local + 26, 2) + this.le(local + 28, 2);
        if (start <= length) {
          this.entries.push({ name: this.text(at + 46, at + 46 + n), method: this.le(at + 10, 2), crc: this.le(at + 16, 4), start, end: Math.min(length, start + packed), size: full });
        }
      }
      at += 46 + n + x + c;
    }
    return this.entries.length > 0;
  }

  private walk(): void {
    const b = this.bytes, n = b.length;
    const signature = (i: number) => {
      if (b[i] !== 0x50 || b[i + 1] !== 0x4b) return false;
      const s = this.le(i, 4);
      return s === LOCAL || s === CENTRAL || s === DESCRIPTOR;
    };
    for (let i = 0; i + 30 <= n && this.entries.length < 200_000;) {
      i = b.indexOf(0x50, i);
      if (i < 0) return;
      if (this.le(i, 4) !== LOCAL) { i++; continue; }
      const flags = this.le(i + 6, 2), a = this.le(i + 26, 2), start = i + 30 + a + this.le(i + 28, 2);
      if (start > n) return;
      let end = start + this.le(i + 18, 4);
      const unknown = (flags & 8) !== 0 && end === start;
      if (end > n || unknown) {
        end = start;
        while (end + 4 <= n && !signature(end)) end++;
        if (end + 4 > n) end = n;
      }
      // With bit 3 the checksum stands behind the data; without a directory it is not worth looking for.
      this.entries.push({ name: this.text(i + 30, i + 30 + a), method: this.le(i + 8, 2), crc: (flags & 8) !== 0 ? 0 : this.le(i + 14, 4), start, end, size: this.le(i + 22, 4) });
      i = Math.max(end, i + 30);
    }
  }

  entry(name: string): ZipEntry | undefined {
    return this.index.get(name);
  }

  raw(e: ZipEntry): Uint8Array {
    return this.bytes.subarray(e.start, e.end);
  }

  /** An unpacked file, or null when there is none. `complete` is false when a part is missing or wrong. */
  file(name: string, limit: number): Unpacked | null {
    const e = this.index.get(name);
    if (!e) return null;
    if (e.method !== 0 && e.method !== 8) return null;
    const raw = this.raw(e);
    const u = e.method === 8
      ? inflate(raw, e.size, limit)
      : { bytes: raw.subarray(0, limit), complete: (e.size === 0 || e.size === raw.length) && raw.length <= limit };
    if (u.complete && e.crc !== 0 && crc32(u.bytes) !== e.crc) u.complete = false;
    return u;
  }
}
