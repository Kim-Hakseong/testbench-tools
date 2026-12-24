// What password-protected OpenDocument files need, for reading only. Pure TS, no DOM.
//
// Written from the published standards: FIPS 180-4 and 197, RFC 2898, 7693 and
// 9106, NIST SP 800-38D and Schneier's description of Blowfish. The browser has
// some of this built in, but not Argon2id and Blowfish, and only on https.

const rotl = (v: number, n: number): number => (v << n) | (v >>> (32 - n));

function be32(v: Uint32Array | Int32Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  for (let i = 0; i < size; i++) out[i] = v[i >> 2]! >>> (24 - 8 * (i & 3));
  return out;
}

/** The message with its end mark and length, in whole blocks of 64 bytes. */
function padded(m: Uint8Array, extra = 0): Uint8Array {
  const p = new Uint8Array((((m.length + 8) >> 6) + 1 + extra) * 64);
  p.set(m);
  p[m.length] = 0x80;
  const v = new DataView(p.buffer);
  v.setUint32(p.length - 8, Math.floor(m.length / 0x20000000));
  v.setUint32(p.length - 4, (m.length << 3) >>> 0);
  return p;
}

function read32(b: Uint8Array, at: number, to: Int32Array, words: number): void {
  for (let i = 0; i < words; i++, at += 4) to[i] = (b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!;
}

// Hashes

const w80 = new Int32Array(80);

/** One round over the 16 words in `w`. */
function sha1Block(h: Int32Array, w: Int32Array): void {
  for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3]! ^ w[i - 8]! ^ w[i - 14]! ^ w[i - 16]!, 1);
  let a = h[0]!, b = h[1]!, c = h[2]!, d = h[3]!, e = h[4]!;
  let i = 0;
  let t = 0;
  for (; i < 20; i++) { t = (rotl(a, 5) + ((b & c) | (~b & d)) + e + 0x5a827999 + w[i]!) | 0; e = d; d = c; c = rotl(b, 30); b = a; a = t; }
  for (; i < 40; i++) { t = (rotl(a, 5) + (b ^ c ^ d) + e + 0x6ed9eba1 + w[i]!) | 0; e = d; d = c; c = rotl(b, 30); b = a; a = t; }
  for (; i < 60; i++) { t = (rotl(a, 5) + ((b & c) | (b & d) | (c & d)) + e + 0x8f1bbcdc + w[i]!) | 0; e = d; d = c; c = rotl(b, 30); b = a; a = t; }
  for (; i < 80; i++) { t = (rotl(a, 5) + (b ^ c ^ d) + e + 0xca62c1d6 + w[i]!) | 0; e = d; d = c; c = rotl(b, 30); b = a; a = t; }
  h[0] = (h[0]! + a) | 0;
  h[1] = (h[1]! + b) | 0;
  h[2] = (h[2]! + c) | 0;
  h[3] = (h[3]! + d) | 0;
  h[4] = (h[4]! + e) | 0;
}

const SHA1_START = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];

/**
 * `faulty`: with the mistake of old versions of LibreOffice and OpenOffice, which began a block too many
 * where 52 to 55 bytes stood in the last one. Files protected with such a long password need it.
 */
export function sha1(m: Uint8Array, faulty = false): Uint8Array {
  const h = Int32Array.from(SHA1_START, (v) => v | 0);
  const p = padded(m, faulty && (m.length & 63) >= 52 && (m.length & 63) <= 55 ? 1 : 0);
  for (let at = 0; at < p.length; at += 64) {
    read32(p, at, w80, 16);
    sha1Block(h, w80);
  }
  return be32(h, 20);
}

/** The first 32 bits of the fraction of a square or cube root, by integer search. */
function rootBits(n: number, power: bigint): number {
  const want = BigInt(n) << (32n * power);
  let low = 0n, high = 1n << 40n;
  while (high - low > 1n) {
    const m = (low + high) >> 1n;
    if (m ** power <= want) low = m;
    else high = m;
  }
  return Number(low & 0xffffffffn);
}

let sha256Tables: { k: Int32Array; h: Int32Array } | null = null;

export function sha256(m: Uint8Array): Uint8Array {
  if (!sha256Tables) {
    const primes: number[] = [];
    for (let n = 2; primes.length < 64; n++) if (!primes.some((p) => n % p === 0)) primes.push(n);
    sha256Tables = { k: Int32Array.from(primes, (p) => rootBits(p, 3n) | 0), h: Int32Array.from(primes.slice(0, 8), (p) => rootBits(p, 2n) | 0) };
  }
  const { k } = sha256Tables;
  const h = sha256Tables.h.slice();
  const p = padded(m);
  const w = new Int32Array(64);
  const rotr = (v: number, n: number) => (v >>> n) | (v << (32 - n));
  for (let at = 0; at < p.length; at += 64) {
    read32(p, at, w, 16);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15]!, y = w[i - 2]!;
      w[i] = (w[i - 16]! + (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) + w[i - 7]! + (rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10))) | 0;
    }
    let [a, b, c, d, e, f, g, q] = h as unknown as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (q + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + k[i]! + w[i]!) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      q = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, q].forEach((v, i) => (h[i] = (h[i]! + v) | 0));
  }
  return be32(h, 32);
}

export function pbkdf2Sha1(password: Uint8Array, salt: Uint8Array, rounds: number, length: number): Uint8Array {
  const key = new Uint8Array(64);
  key.set(password.length > 64 ? sha1(password) : password);
  const w = new Int32Array(80);
  const start = (x: number): Int32Array => {
    const h = Int32Array.from(SHA1_START, (v) => v | 0);
    read32(key.map((v) => v ^ x), 0, w, 16);
    sha1Block(h, w);
    return h;
  };
  const inner = start(0x36), outer = start(0x5c);
  const a = new Int32Array(5), b = new Int32Array(5);
  /** outer(inner(the 20 bytes in `b`)): every message after the first fits in one block. */
  const last = (from: Int32Array) => {
    for (let i = 0; i < 5; i++) w[i] = from[i]!;
    w[5] = 0x80000000 | 0;
    for (let i = 6; i < 15; i++) w[i] = 0;
    w[15] = 672; // (64 + 20) * 8
  };
  const out = new Uint8Array(length);
  for (let n = 1, at = 0; at < length; n++, at += 20) {
    // The first message: salt and block number, behind the key block.
    const first = new Uint8Array(64 + salt.length + 4);
    first.set(key.map((v) => v ^ 0x36));
    first.set(salt, 64);
    new DataView(first.buffer).setUint32(64 + salt.length, n);
    const h = sha1(first);
    read32(h, 0, a, 5);
    b.set(outer);
    last(a);
    sha1Block(b, w);
    const t = b.slice();
    for (let r = 1; r < rounds; r++) {
      a.set(inner);
      last(b);
      sha1Block(a, w);
      b.set(outer);
      last(a);
      sha1Block(b, w);
      for (let i = 0; i < 5; i++) t[i] = t[i]! ^ b[i]!;
    }
    out.set(be32(t, 20).subarray(0, length - at), at);
  }
  return out;
}

// AES

let aesTables: { s: Uint8Array; v: Uint8Array; e: Uint32Array; d: Uint32Array } | null = null;

const times = (a: number, b: number): number => {
  let r = 0;
  for (; b > 0; b >>= 1) {
    if (b & 1) r ^= a;
    a = (a << 1) ^ (a & 0x80 ? 0x11b : 0);
  }
  return r & 255;
};

function tables() {
  if (aesTables) return aesTables;
  const s = new Uint8Array(256), v = new Uint8Array(256), e = new Uint32Array(256), d = new Uint32Array(256);
  let p = 1, q = 1;
  do {
    p = (p ^ (p << 1) ^ (p & 0x80 ? 0x11b : 0)) & 255;
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255;
    if (q & 0x80) q ^= 0x09;
    const r = (n: number) => ((q << n) | (q >> (8 - n))) & 255;
    s[p] = q ^ r(1) ^ r(2) ^ r(3) ^ r(4) ^ 0x63;
  } while (p !== 1);
  s[0] = 0x63;
  for (let i = 0; i < 256; i++) v[s[i]!] = i;
  for (let i = 0; i < 256; i++) {
    const x = s[i]!, y = v[i]!;
    e[i] = ((times(x, 2) << 24) | (x << 16) | (x << 8) | times(x, 3)) >>> 0;
    d[i] = ((times(y, 14) << 24) | (times(y, 9) << 16) | (times(y, 13) << 8) | times(y, 11)) >>> 0;
  }
  return (aesTables = { s, v, e, d });
}

const rotr = (v: number, n: number): number => (v >>> n) | (v << (32 - n));

export class Aes {
  private readonly rounds: number;
  private readonly keys: Int32Array;
  /** The round keys for decryption, with their columns mixed. */
  private readonly back: Int32Array;

  /** 16, 24 or 32 bytes. */
  constructor(key: Uint8Array) {
    const { s, d } = tables();
    const n = key.length >> 2;
    this.rounds = n + 6;
    const w = (this.keys = new Int32Array(4 * (this.rounds + 1)));
    read32(key, 0, w, n);
    const sub = (t: number) => (s[t >>> 24]! << 24) | (s[(t >>> 16) & 255]! << 16) | (s[(t >>> 8) & 255]! << 8) | s[t & 255]!;
    for (let i = n, rc = 1; i < w.length; i++) {
      let t = w[i - 1]!;
      if (i % n === 0) {
        t = sub(rotl(t, 8)) ^ (rc << 24);
        rc = times(rc, 2);
      } else if (n > 6 && i % n === 4) t = sub(t);
      w[i] = w[i - n]! ^ t;
    }
    this.back = w.map((t, i) => (i < 4 || i >= w.length - 4 ? t : d[s[t >>> 24]!]! ^ rotr(d[s[(t >>> 16) & 255]!]!, 8) ^ rotr(d[s[(t >>> 8) & 255]!]!, 16) ^ rotr(d[s[t & 255]!]!, 24)));
  }

  /** One block of four words, in place. */
  encrypt(x: Int32Array): void {
    const { s, e } = tables();
    const { keys: k, rounds } = this;
    let a = x[0]! ^ k[0]!, b = x[1]! ^ k[1]!, c = x[2]! ^ k[2]!, d = x[3]! ^ k[3]!;
    let i = 4;
    for (let r = 1; r < rounds; r++, i += 4) {
      const p = e[a >>> 24]! ^ rotr(e[(b >>> 16) & 255]!, 8) ^ rotr(e[(c >>> 8) & 255]!, 16) ^ rotr(e[d & 255]!, 24) ^ k[i]!;
      const q = e[b >>> 24]! ^ rotr(e[(c >>> 16) & 255]!, 8) ^ rotr(e[(d >>> 8) & 255]!, 16) ^ rotr(e[a & 255]!, 24) ^ k[i + 1]!;
      const u = e[c >>> 24]! ^ rotr(e[(d >>> 16) & 255]!, 8) ^ rotr(e[(a >>> 8) & 255]!, 16) ^ rotr(e[b & 255]!, 24) ^ k[i + 2]!;
      d = e[d >>> 24]! ^ rotr(e[(a >>> 16) & 255]!, 8) ^ rotr(e[(b >>> 8) & 255]!, 16) ^ rotr(e[c & 255]!, 24) ^ k[i + 3]!;
      a = p; b = q; c = u;
    }
    const last = (p: number, q: number, u: number, v: number, key: number) => ((s[p >>> 24]! << 24) | (s[(q >>> 16) & 255]! << 16) | (s[(u >>> 8) & 255]! << 8) | s[v & 255]!) ^ key;
    x[0] = last(a, b, c, d, k[i]!);
    x[1] = last(b, c, d, a, k[i + 1]!);
    x[2] = last(c, d, a, b, k[i + 2]!);
    x[3] = last(d, a, b, c, k[i + 3]!);
  }

  decryptCbc(data: Uint8Array, iv: Uint8Array): Uint8Array {
    const { v, d: t } = tables();
    const { back: k, rounds } = this;
    const out = new Uint8Array(data.length & ~15);
    const view = new DataView(out.buffer);
    const before = new Int32Array(4), x = new Int32Array(4);
    read32(iv, 0, before, 4);
    for (let at = 0; at + 16 <= data.length; at += 16) {
      read32(data, at, x, 4);
      let i = rounds * 4;
      let a = x[0]! ^ k[i]!, b = x[1]! ^ k[i + 1]!, c = x[2]! ^ k[i + 2]!, d = x[3]! ^ k[i + 3]!;
      for (i -= 4; i > 0; i -= 4) {
        const p = t[a >>> 24]! ^ rotr(t[(d >>> 16) & 255]!, 8) ^ rotr(t[(c >>> 8) & 255]!, 16) ^ rotr(t[b & 255]!, 24) ^ k[i]!;
        const q = t[b >>> 24]! ^ rotr(t[(a >>> 16) & 255]!, 8) ^ rotr(t[(d >>> 8) & 255]!, 16) ^ rotr(t[c & 255]!, 24) ^ k[i + 1]!;
        const u = t[c >>> 24]! ^ rotr(t[(b >>> 16) & 255]!, 8) ^ rotr(t[(a >>> 8) & 255]!, 16) ^ rotr(t[d & 255]!, 24) ^ k[i + 2]!;
        d = t[d >>> 24]! ^ rotr(t[(c >>> 16) & 255]!, 8) ^ rotr(t[(b >>> 8) & 255]!, 16) ^ rotr(t[a & 255]!, 24) ^ k[i + 3]!;
        a = p; b = q; c = u;
      }
      const last = (p: number, q: number, u: number, w: number, n: number) => ((v[p >>> 24]! << 24) | (v[(q >>> 16) & 255]! << 16) | (v[(u >>> 8) & 255]! << 8) | v[w & 255]!) ^ k[n]! ^ before[n]!;
      view.setInt32(at, last(a, d, c, b, 0));
      view.setInt32(at + 4, last(b, a, d, c, 1));
      view.setInt32(at + 8, last(c, b, a, d, 2));
      view.setInt32(at + 12, last(d, c, b, a, 3));
      before.set(x);
    }
    return out;
  }

  /** null when the tag does not match, which means a wrong password or a damaged file. */
  openGcm(data: Uint8Array, iv: Uint8Array, tag: Uint8Array): Uint8Array | null {
    if (iv.length !== 12 || tag.length !== 16) return null;
    const h = new Int32Array(4);
    this.encrypt(h);
    // Four bits at a time: `table[n]` is h times n, `reduce[n]` what falls out at the end.
    const table = new Int32Array(64);
    const half = (x: Int32Array) => {
      const carry = x[3]! & 1;
      for (let i = 3; i > 0; i--) x[i] = (x[i]! >>> 1) | (x[i - 1]! << 31);
      x[0] = (x[0]! >>> 1) ^ (carry ? 0xe1000000 : 0);
    };
    const x = h.slice();
    for (const i of [8, 4, 2, 1]) {
      table.set(x, 4 * i);
      half(x);
    }
    for (const i of [2, 4, 8]) for (let j = 1; j < i; j++) for (let w = 0; w < 4; w++) table[4 * (i + j) + w] = table[4 * i + w]! ^ table[4 * j + w]!;
    const reduce = Int32Array.from({ length: 16 }, (_, n) => {
      const v = Int32Array.of(0, 0, 0, n);
      for (let i = 0; i < 4; i++) half(v);
      return v[0]!;
    });
    const y = new Int32Array(4);
    const multiply = () => {
      let a = 0, b = 0, c = 0, d = 0;
      for (let w = 3; w >= 0; w--) {
        const v = y[w]!;
        for (let s = 0; s < 32; s += 4) {
          const out = d & 15;
          d = (d >>> 4) | (c << 28);
          c = (c >>> 4) | (b << 28);
          b = (b >>> 4) | (a << 28);
          a = (a >>> 4) ^ reduce[out]!;
          const t = 4 * ((v >>> s) & 15);
          a ^= table[t]!; b ^= table[t + 1]!; c ^= table[t + 2]!; d ^= table[t + 3]!;
        }
      }
      y[0] = a; y[1] = b; y[2] = c; y[3] = d;
    };
    const start = new Int32Array(4);
    read32(iv, 0, start, 3);
    const k = new Int32Array(4), block = new Uint8Array(16), w = new Int32Array(4);
    const out = new Uint8Array(data.length);
    for (let at = 0, n = 2; at < data.length; at += 16, n++) {
      const part = data.subarray(at, at + 16);
      block.fill(0);
      block.set(part);
      read32(block, 0, w, 4);
      k.set(start);
      k[3] = n;
      this.encrypt(k);
      for (let i = 0; i < part.length; i++) out[at + i] = part[i]! ^ (k[i >> 2]! >>> (24 - 8 * (i & 3)));
      for (let i = 0; i < 4; i++) y[i] = y[i]! ^ w[i]!;
      multiply();
    }
    y[2] = y[2]! ^ Math.floor(data.length / 0x20000000);
    y[3] = y[3]! ^ (data.length << 3);
    multiply();
    k.set(start);
    k[3] = 1;
    this.encrypt(k);
    let wrong = 0;
    for (let i = 0; i < 16; i++) wrong |= tag[i]! ^ (((y[i >> 2]! ^ k[i >> 2]!) >>> (24 - 8 * (i & 3))) & 255);
    return wrong === 0 ? out : null;
  }
}

// Blowfish (OpenOffice.org and OpenDocument 1.0 and 1.1)

let piWords: Uint32Array | null = null;

/** The tables are the hexadecimal digits of pi: 18 + 4 * 256 words, by Machin's formula. */
function pi(): Uint32Array {
  if (piWords) return piWords;
  const bits = 32n * (18n + 1024n + 4n);
  const one = 1n << bits;
  const arctan = (factor: bigint, x: bigint): bigint => {
    let term = (factor * one) / x;
    let sum = term;
    for (let k = 3n, minus = true; term > 0n; k += 2n, minus = !minus) {
      term /= x * x;
      sum += minus ? -(term / k) : term / k;
    }
    return sum;
  };
  const p = arctan(16n, 5n) - arctan(4n, 239n) - 3n * one;
  const digits = p.toString(16).padStart(Number(bits / 4n), "0");
  return (piWords = Uint32Array.from({ length: 1042 }, (_, i) => parseInt(digits.slice(8 * i, 8 * i + 8), 16)));
}

export class Blowfish {
  private readonly p: Int32Array;
  private readonly s: Int32Array;

  constructor(key: Uint8Array) {
    const t = Int32Array.from(pi(), (v) => v | 0);
    this.p = t.slice(0, 18);
    this.s = t.slice(18);
    if (key.length > 0) for (let i = 0; i < 72; i++) this.p[i >> 2] = this.p[i >> 2]! ^ (key[i % key.length]! << (24 - 8 * (i & 3)));
    const x = new Int32Array(2);
    for (const list of [this.p, this.s]) for (let i = 0; i < list.length; i += 2) {
      this.encrypt(x);
      list[i] = x[0]!;
      list[i + 1] = x[1]!;
    }
  }

  encrypt(x: Int32Array): void {
    const { p, s } = this;
    let l = x[0]!, r = x[1]!;
    for (let i = 0; i < 16; i++) {
      l ^= p[i]!;
      r ^= (((s[l >>> 24]! + s[256 + ((l >>> 16) & 255)]!) ^ s[512 + ((l >>> 8) & 255)]!) + s[768 + (l & 255)]!) | 0;
      const t = l;
      l = r;
      r = t;
    }
    x[0] = r ^ p[17]!;
    x[1] = l ^ p[16]!;
  }

  decryptCfb(data: Uint8Array, iv: Uint8Array): Uint8Array {
    const out = new Uint8Array(data.length);
    if (iv.length !== 8) return out.subarray(0, 0);
    const v = iv.slice();
    const x = new Int32Array(2);
    for (let at = 0; at < data.length; at += 8) {
      read32(v, 0, x, 2);
      this.encrypt(x);
      for (let j = 0; j < 8 && at + j < data.length; j++) {
        const c = data[at + j]!;
        out[at + j] = c ^ (x[j >> 2]! >>> (24 - 8 * (j & 3)));
        v[j] = c;
      }
    }
    return out;
  }
}

// Argon2id (LibreOffice 24.8 and later). Words of 64 bits are pairs of 32, the low half first.

const IV512 = Uint32Array.of(
  0xf3bcc908, 0x6a09e667, 0x84caa73b, 0xbb67ae85, 0xfe94f82b, 0x3c6ef372, 0x5f1d36f1, 0xa54ff53a,
  0xade682d1, 0x510e527f, 0x2b3e6c1f, 0x9b05688c, 0xfb41bd6b, 0x1f83d9ab, 0x137e2179, 0x5be0cd19,
);
const SIGMA = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4], [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13], [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11], [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5], [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
];

export function blake2b(m: Uint8Array, size: number): Uint8Array {
  const h = IV512.slice();
  h[0] = h[0]! ^ 0x01010000 ^ size;
  const v = new Uint32Array(32), w = new Uint32Array(32), block = new Uint8Array(128);
  const add = (a: number, l: number, u: number) => {
    const low = v[a]! + l;
    v[a + 1] = v[a + 1]! + u + (low > 0xffffffff ? 1 : 0);
    v[a] = low;
  };
  /** v[d] = (v[d] ^ v[a]) turned right by n */
  const turn = (d: number, a: number, n: number) => {
    let l = v[d]! ^ v[a]!, u = v[d + 1]! ^ v[a + 1]!;
    if (n >= 32) [l, u, n] = [u, l, n - 32];
    if (n > 0) [l, u] = [(l >>> n) | (u << (32 - n)), (u >>> n) | (l << (32 - n))];
    v[d] = l;
    v[d + 1] = u;
  };
  const g = (a: number, b: number, c: number, d: number, x: number, y: number) => {
    a *= 2; b *= 2; c *= 2; d *= 2; x *= 2; y *= 2;
    add(a, v[b]!, v[b + 1]!); add(a, w[x]!, w[x + 1]!); turn(d, a, 32); add(c, v[d]!, v[d + 1]!); turn(b, c, 24);
    add(a, v[b]!, v[b + 1]!); add(a, w[y]!, w[y + 1]!); turn(d, a, 16); add(c, v[d]!, v[d + 1]!); turn(b, c, 63);
  };
  for (let at = 0; ;) {
    const part = m.subarray(at, at + 128);
    at += part.length;
    block.fill(0);
    block.set(part);
    for (let i = 0; i < 32; i++) w[i] = block[4 * i]! | (block[4 * i + 1]! << 8) | (block[4 * i + 2]! << 16) | (block[4 * i + 3]! << 24);
    v.set(h);
    v.set(IV512, 16);
    v[24] = v[24]! ^ at;
    const last = at === m.length;
    if (last) {
      v[28] = ~v[28]!;
      v[29] = ~v[29]!;
    }
    for (let r = 0; r < 12; r++) {
      const s = SIGMA[r % 10]!;
      g(0, 4, 8, 12, s[0]!, s[1]!); g(1, 5, 9, 13, s[2]!, s[3]!); g(2, 6, 10, 14, s[4]!, s[5]!); g(3, 7, 11, 15, s[6]!, s[7]!);
      g(0, 5, 10, 15, s[8]!, s[9]!); g(1, 6, 11, 12, s[10]!, s[11]!); g(2, 7, 8, 13, s[12]!, s[13]!); g(3, 4, 9, 14, s[14]!, s[15]!);
    }
    for (let i = 0; i < 16; i++) h[i] = h[i]! ^ v[i]! ^ v[i + 16]!;
    if (last) break;
  }
  return little(h).slice(0, size);
}

function little(words: Uint32Array): Uint8Array {
  const out = new Uint8Array(words.length * 4);
  const v = new DataView(out.buffer);
  words.forEach((w, i) => v.setUint32(4 * i, w, true));
  return out;
}

const join = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

export interface Argon2 {
  passes: number;
  kibibytes: number;
  lanes: number;
  length: number;
  secret?: Uint8Array;
  extra?: Uint8Array;
}

/** The 16 words of a row or column of a block, as they enter the mixing. */
const WORDS: Int32Array[] = [];
for (let k = 0; k < 8; k++) WORDS.push(Int32Array.from({ length: 16 }, (_, i) => 2 * (16 * k + i)));
for (let k = 0; k < 8; k++) WORDS.push(Int32Array.from({ length: 16 }, (_, i) => 2 * (2 * k + 16 * (i >> 1) + (i & 1))));

export function argon2id(password: Uint8Array, salt: Uint8Array, o: Argon2): Uint8Array {
  const { passes, lanes } = o;
  const le = (v: number) => little(Uint32Array.of(v));
  const long = (m: Uint8Array, n: number): Uint8Array => {
    if (n <= 64) return blake2b(join(le(n), m), n);
    let v = blake2b(join(le(n), m), 64);
    const out = [v.slice(0, 32)];
    let left = n - 32;
    for (; left > 64; left -= 32) {
      v = blake2b(v, 64);
      out.push(v.slice(0, 32));
    }
    return join(...out, blake2b(v, left));
  };
  const with4 = (b: Uint8Array = new Uint8Array(0)) => join(le(b.length), b);
  const h0 = blake2b(join(le(lanes), le(o.length), le(o.kibibytes), le(passes), le(0x13), le(2), with4(password), with4(salt), with4(o.secret), with4(o.extra)), 64);
  const segment = Math.max(2, Math.floor(o.kibibytes / (4 * lanes)));
  const lane = 4 * segment;
  const blocks = lane * lanes;
  const memory = new Uint32Array(blocks * 256);
  for (let l = 0; l < lanes; l++) for (let i = 0; i < 2; i++) {
    const b = long(join(h0, le(i), le(l)), 1024);
    const v = new DataView(b.buffer, b.byteOffset);
    for (let k = 0; k < 256; k++) memory[(l * lane + i) * 256 + k] = v.getUint32(4 * k, true);
  }
  const r = new Uint32Array(256), z = new Uint32Array(256);

  /** a = a + b + 2 * low(a) * low(b), then d = (d ^ a) turned right by n */
  const step = (a: number, b: number, d: number, n: number): void => {
    const x = z[a]!, y = z[b]!;
    const x0 = x & 0xffff, x1 = x >>> 16, y0 = y & 0xffff, y1 = y >>> 16;
    const p00 = x0 * y0, p01 = x0 * y1, p10 = x1 * y0;
    const mid = (p00 >>> 16) + (p01 & 0xffff) + (p10 & 0xffff);
    const low = Math.imul(x, y) >>> 0;
    const high = x1 * y1 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16);
    const sum = x + y + ((low << 1) >>> 0);
    const l = sum >>> 0;
    const u = (z[a + 1]! + z[b + 1]! + ((high << 1) | (low >>> 31)) + (sum - l) / 0x100000000) >>> 0;
    z[a] = l;
    z[a + 1] = u;
    const p = z[d]! ^ l, q = z[d + 1]! ^ u;
    if (n === 32) { z[d] = q; z[d + 1] = p; }
    else if (n === 63) { z[d] = (p << 1) | (q >>> 31); z[d + 1] = (q << 1) | (p >>> 31); }
    else { z[d] = (p >>> n) | (q << (32 - n)); z[d + 1] = (q >>> n) | (p << (32 - n)); }
  };
  const g = (a: number, b: number, c: number, d: number): void => {
    step(a, b, d, 32); step(c, d, b, 24); step(a, b, d, 16); step(c, d, b, 63);
  };
  /** to = compress(x, y), xor with what is there after the first pass */
  const fill = (x: Uint32Array, xAt: number, y: Uint32Array, yAt: number, to: Uint32Array, at: number, xor: boolean): void => {
    for (let k = 0; k < 256; k++) z[k] = r[k] = x[xAt + k]! ^ y[yAt + k]!;
    for (let k = 0; k < 16; k++) {
      const i = WORDS[k]!;
      g(i[0]!, i[4]!, i[8]!, i[12]!); g(i[1]!, i[5]!, i[9]!, i[13]!); g(i[2]!, i[6]!, i[10]!, i[14]!); g(i[3]!, i[7]!, i[11]!, i[15]!);
      g(i[0]!, i[5]!, i[10]!, i[15]!); g(i[1]!, i[6]!, i[11]!, i[12]!); g(i[2]!, i[7]!, i[8]!, i[13]!); g(i[3]!, i[4]!, i[9]!, i[14]!);
    }
    if (xor) for (let k = 0; k < 256; k++) to[at + k] = to[at + k]! ^ r[k]! ^ z[k]!;
    else for (let k = 0; k < 256; k++) to[at + k] = r[k]! ^ z[k]!;
  };

  const zero = new Uint32Array(256), address = new Uint32Array(256), counter = new Uint32Array(256);
  for (let pass = 0; pass < passes; pass++) for (let slice = 0; slice < 4; slice++) for (let l = 0; l < lanes; l++) {
    const independent = pass === 0 && slice < 2;
    const next = () => {
      counter[12]!++;
      fill(zero, 0, counter, 0, address, 0, false);
      fill(zero, 0, address, 0, address, 0, false);
    };
    if (independent) {
      counter.fill(0);
      [pass, l, slice, blocks, passes, 2].forEach((v, i) => (counter[2 * i] = v));
      if (slice === 0) next();
    }
    for (let i = pass === 0 && slice === 0 ? 2 : 0; i < segment; i++) {
      const column = slice * segment + i;
      const before = l * lane + (column === 0 ? lane - 1 : column - 1);
      if (independent && i % 128 === 0) next();
      const j1 = independent ? address[2 * (i % 128)]! : memory[before * 256]!;
      const j2 = independent ? address[2 * (i % 128) + 1]! : memory[before * 256 + 1]!;
      const from = pass === 0 && slice === 0 ? l : j2 % lanes;
      let area = pass === 0
        ? slice === 0 ? i - 1 : from === l ? column - 1 : slice * segment - (i === 0 ? 1 : 0)
        : from === l ? lane - segment + i - 1 : lane - segment - (i === 0 ? 1 : 0);
      area = Math.max(1, area);
      const x = high32(j1, j1), y = high32(area, x);
      const begin = pass === 0 || slice === 3 ? 0 : (slice + 1) * segment;
      const reference = from * lane + ((begin + area - 1 - y) % lane);
      fill(memory, before * 256, memory, reference * 256, memory, (l * lane + column) * 256, pass > 0);
    }
  }
  const last = new Uint32Array(256);
  for (let l = 0; l < lanes; l++) for (let k = 0; k < 256; k++) last[k] = last[k]! ^ memory[(l * lane + lane - 1) * 256 + k]!;
  return long(little(last), o.length);
}

/** The upper half of a product of two numbers of 32 bits. */
function high32(x: number, y: number): number {
  const x0 = x & 0xffff, x1 = x >>> 16, y0 = y & 0xffff, y1 = y >>> 16;
  const p01 = x0 * y1, p10 = x1 * y0;
  return x1 * y1 + (p01 >>> 16) + (p10 >>> 16) + ((((x0 * y0) >>> 16) + (p01 & 0xffff) + (p10 & 0xffff)) >>> 16);
}
