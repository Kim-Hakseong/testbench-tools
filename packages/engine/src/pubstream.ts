// Reading of bytes for the Publisher reader, with a limit on the work a file may cause, and the unpacking of zlib data.

import { PubError } from "./pubtypes";

export class EndOfData extends Error {}

/** Counts the steps of all streams of one file. Damaged lengths can make a reader go over the same bytes again and again. */
export class Budget {
  constructor(private left: number) {}
  spend(n: number): void {
    this.left -= n;
    if (this.left < 0) throw new PubError("too-complex");
  }
}

export class ByteStream {
  at = 0;
  readonly length: number;
  constructor(readonly data: Uint8Array, readonly budget: Budget) {
    this.length = data.length;
  }
  seek(to: number): void {
    this.at = Math.min(Math.max(0, to), this.length);
  }
  skip(n: number): void {
    this.seek(this.at + n);
  }
  /** True while there is something to read before `end`. */
  before(end: number): boolean {
    this.budget.spend(1);
    return this.at < this.length && this.at < end;
  }
  u8(): number {
    if (this.at >= this.length) throw new EndOfData();
    return this.data[this.at++]!;
  }
  u16(): number {
    if (this.at + 2 > this.length) { this.at = this.length; throw new EndOfData(); }
    const v = this.data[this.at]! | (this.data[this.at + 1]! << 8);
    this.at += 2;
    return v;
  }
  s16(): number {
    return (this.u16() << 16) >> 16;
  }
  u32(): number {
    if (this.at + 4 > this.length) { this.at = this.length; throw new EndOfData(); }
    const d = this.data, i = this.at;
    this.at += 4;
    return (d[i]! | (d[i + 1]! << 8) | (d[i + 2]! << 16) | (d[i + 3]! << 24)) >>> 0;
  }
  s32(): number {
    return this.u32() | 0;
  }
  /** The next `n` bytes, or nothing when the stream does not have so many. */
  bytes(n: number): Uint8Array {
    if (n <= 0 || this.at + n > this.length) return new Uint8Array(0);
    this.at += n;
    return this.data.subarray(this.at - n, this.at);
  }
  /** The next `n` bytes, or as many as there are. */
  upTo(n: number): Uint8Array {
    const from = this.at;
    this.seek(from + Math.max(0, n));
    return this.data.subarray(from, this.at);
  }
}

const BASE_LENGTH = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const EXTRA_LENGTH = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const BASE_DISTANCE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const EXTRA_DISTANCE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

interface Codes { counts: Uint16Array; symbols: Uint16Array }
function codes(lengths: number[]): Codes {
  const counts = new Uint16Array(16), starts = new Uint16Array(16), symbols = new Uint16Array(lengths.length);
  for (const l of lengths) counts[l]!++;
  counts[0] = 0;
  for (let i = 1; i < 16; i++) starts[i] = starts[i - 1]! + counts[i - 1]!;
  lengths.forEach((l, s) => { if (l) symbols[starts[l]!++] = s; });
  return { counts, symbols };
}

/**
 * Deflate data without a check of the sum at its end. Gives what could be unpacked before an error, and never more than `limit` bytes.
 */
export function inflate(data: Uint8Array, limit = 64 << 20): Uint8Array {
  let out = new Uint8Array(Math.min(limit, Math.max(1024, data.length * 4)));
  let n = 0, at = 0, acc = 0, have = 0;
  const bits = (count: number): number => {
    while (have < count) {
      if (at >= data.length) throw new EndOfData();
      acc |= data[at++]! << have;
      have += 8;
    }
    const v = acc & ((1 << count) - 1);
    acc >>>= count;
    have -= count;
    return v;
  };
  const symbol = (c: Codes): number => {
    let code = 0, first = 0, index = 0;
    for (let l = 1; l < 16; l++) {
      code |= bits(1);
      const count = c.counts[l]!;
      if (code - count < first) return c.symbols[index + code - first]!;
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new EndOfData();
  };
  const room = (more: number): void => {
    if (n + more > limit) throw new EndOfData();
    if (n + more <= out.length) return;
    const bigger = new Uint8Array(Math.min(limit, Math.max(out.length * 2, n + more)));
    bigger.set(out);
    out = bigger;
  };
  try {
    if (data.length > 2 && (data[0]! & 15) === 8 && ((data[0]! << 8) | data[1]!) % 31 === 0) at = 2; // zlib header
    for (let final = 0; !final;) {
      final = bits(1);
      const type = bits(2);
      if (type === 0) {
        acc = have = 0;
        const length = data[at]! | (data[at + 1]! << 8);
        at += 4;
        if (!(at + length <= data.length)) throw new EndOfData();
        room(length);
        out.set(data.subarray(at, at + length), n);
        n += length;
        at += length;
        continue;
      }
      if (type === 3) throw new EndOfData();
      let literal: Codes, distance: Codes;
      if (type === 1) {
        literal = codes(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
        distance = codes(Array.from({ length: 30 }, () => 5));
      } else {
        const l = bits(5) + 257, d = bits(5) + 1, c = bits(4) + 4;
        const first = new Array<number>(19).fill(0);
        for (let i = 0; i < c; i++) first[ORDER[i]!] = bits(3);
        const table = codes(first);
        const all: number[] = [];
        while (all.length < l + d) {
          const s = symbol(table);
          if (s < 16) { all.push(s); continue; }
          const value = s === 16 ? all[all.length - 1] ?? 0 : 0;
          for (let r = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); r > 0; r--) all.push(value);
        }
        literal = codes(all.slice(0, l));
        distance = codes(all.slice(l, l + d));
      }
      for (;;) {
        const s = symbol(literal);
        if (s === 256) break;
        if (s < 256) {
          room(1);
          out[n++] = s;
          continue;
        }
        const i = s - 257;
        if (i > 28) throw new EndOfData();
        const length = BASE_LENGTH[i]! + bits(EXTRA_LENGTH[i]!);
        const k = symbol(distance);
        if (k > 29) throw new EndOfData();
        const from = n - BASE_DISTANCE[k]! - bits(EXTRA_DISTANCE[k]!);
        if (from < 0) throw new EndOfData();
        room(length);
        for (let j = 0; j < length; j++) out[n + j] = out[from + j]!;
        n += length;
      }
    }
  } catch (e) {
    if (!(e instanceof EndOfData)) throw e;
  }
  return out.subarray(0, n);
}
