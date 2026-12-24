// TIFF pictures as .bmp, because most browsers do not show TIFF. For the plain kinds that Office stores: strips, up to 8 bits a sample,
// uncompressed, PackBits, LZW or Deflate. Other kinds (fax, tiles, JPEG inside) give null.

import { inflate } from "./pubstream";

const MAX_PIXELS = 60_000_000;

function lzw(d: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  const prefix = new Uint16Array(4097), last = new Uint8Array(4097), length = new Uint16Array(4097);
  for (let i = 0; i < 256; i++) { last[i] = i; length[i] = 1; }
  let n = 0, bits = 9, next = 258, old = -1, acc = 0, have = 0;
  const write = (code: number): number => {
    let first = 0;
    for (let c = code, at = n + length[code]! - 1; at >= n; at--, c = prefix[c]!) {
      if (at < size) out[at] = last[c]!;
      first = last[c]!;
    }
    n += length[code]!;
    return first;
  };
  for (let i = 0; n < size;) {
    while (have < bits && i < d.length) { acc = ((acc << 8) | d[i++]!) & 0xffffff; have += 8; }
    if (have < bits) break;
    const code = (acc >> (have - bits)) & ((1 << bits) - 1);
    have -= bits;
    if (code === 257) break;
    if (code === 256) { bits = 9; next = 258; old = -1; continue; }
    if (old < 0) {
      if (code > 255) break;
      write(code);
    } else {
      if (code > next || next > 4096) break;
      if (code === next) {
        let c = old;
        while (length[c]! > 1) c = prefix[c]!;
        prefix[next] = old; last[next] = last[c]!; length[next] = length[old]! + 1;
        write(code);
      } else {
        const first = write(code);
        prefix[next] = old; last[next] = first; length[next] = length[old]! + 1;
      }
      next++;
      if (next + 1 >= 1 << bits && bits < 12) bits++;
    }
    old = code;
  }
  return out;
}

function packBits(d: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  for (let i = 0, n = 0; i < d.length && n < size;) {
    const c = d[i++]!;
    if (c < 128) {
      out.set(d.subarray(i, i + Math.min(c + 1, size - n)), n);
      i += c + 1;
      n += c + 1;
    } else if (c > 128) {
      out.fill(d[i++] ?? 0, n, n + 257 - c);
      n += 257 - c;
    }
  }
  return out;
}

export function tiffToBmp(data: Uint8Array): Uint8Array | null {
  try {
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const little = data[0] === 0x49;
    const u16 = (at: number): number => v.getUint16(at, little), u32 = (at: number): number => v.getUint32(at, little);
    if (u16(2) !== 42) return null;
    const tags = new Map<number, number[]>();
    const at = u32(4);
    for (let i = 0; i < u16(at); i++) {
      const e = at + 2 + i * 12, type = u16(e + 2), count = u32(e + 4), size = type === 3 ? 2 : type === 4 ? 4 : type === 1 ? 1 : 0;
      if (!size || count > 100_000) continue;
      const from = count * size > 4 ? u32(e + 8) : e + 8;
      tags.set(u16(e), Array.from({ length: count }, (_, k) => (size === 2 ? u16(from + k * 2) : size === 4 ? u32(from + k * 4) : data[from + k]!)));
    }
    const one = (tag: number, or: number): number => tags.get(tag)?.[0] ?? or;
    const w = one(256, 0), h = one(257, 0), packed = one(259, 1), kind = one(262, 1), samples = one(277, 1), depth = one(258, 1), rows = Math.min(one(278, h), h) || h;
    const strips = tags.get(273), sizes = tags.get(279);
    if (!strips || w < 1 || h < 1 || w * h > MAX_PIXELS || one(284, 1) !== 1 || one(266, 1) !== 1 || samples > 8 || (samples > 1 && depth !== 8) || ![1, 2, 4, 8].includes(depth)) return null;
    if (kind > 3 && kind !== 5) return null;
    if ((kind === 2 && samples < 3) || (kind === 5 && samples < 4)) return null;
    const line = Math.ceil((w * samples * depth) / 8);
    const pixels = new Uint8Array(line * h);
    for (const [i, start] of strips.entries()) {
      const top = i * rows, want = Math.min(rows, h - top) * line;
      if (want <= 0) break;
      const raw = data.subarray(start, start + (sizes?.[i] ?? want));
      const strip = packed === 1 ? raw : packed === 5 ? lzw(raw, want) : packed === 32773 ? packBits(raw, want) : packed === 8 || packed === 32946 ? inflate(raw, want + 64) : null;
      if (!strip) return null;
      if (one(317, 1) === 2 && depth === 8) for (let y = 0; y * line < strip.length; y++) for (let x = samples; x < line; x++) strip[y * line + x] = (strip[y * line + x]! + strip[y * line + x - samples]!) & 0xff;
      pixels.set(strip.subarray(0, want), top * line);
    }
    // One sample a pixel keeps its size, with a table of colours; everything else becomes 24 bits.
    const table = samples === 1 && depth !== 2;
    const colors = table ? 2 ** depth : 0;
    const row = Math.ceil((w * (table ? depth : 24)) / 32) * 4;
    const out = new Uint8Array(54 + colors * 4 + row * h);
    const o = new DataView(out.buffer);
    out[0] = 0x42;
    out[1] = 0x4d;
    o.setUint32(2, out.length, true);
    o.setUint32(10, 54 + colors * 4, true);
    o.setUint32(14, 40, true);
    o.setInt32(18, w, true);
    o.setInt32(22, h, true);
    o.setUint16(26, 1, true);
    o.setUint16(28, table ? depth : 24, true);
    const map = tags.get(320), levels = 2 ** depth - 1;
    const gray = (s: number): [number, number, number] => {
      if (kind === 3 && map) return [map[s]! >> 8, map[s + levels + 1]! >> 8, map[s + 2 * (levels + 1)]! >> 8];
      const g = Math.round(((kind === 0 ? levels - s : s) * 255) / levels);
      return [g, g, g];
    };
    for (let i = 0; i < colors; i++) {
      const [r, g, b] = gray(i);
      out.set([b, g, r, 0], 54 + i * 4);
    }
    for (let y = 0; y < h; y++) {
      const to = 54 + colors * 4 + (h - 1 - y) * row, from = y * line;
      if (table) { out.set(pixels.subarray(from, from + line), to); continue; }
      for (let x = 0; x < w; x++) {
        const p = from + x * samples;
        let c: [number, number, number];
        if (samples === 1) c = gray((pixels[from + (x >> 2)]! >> (6 - (x & 3) * 2)) & 3);
        else if (kind === 2) c = [pixels[p]!, pixels[p + 1]!, pixels[p + 2]!];
        else if (kind === 5) { const k = 255 - pixels[p + 3]!; c = [((255 - pixels[p]!) * k) / 255, ((255 - pixels[p + 1]!) * k) / 255, ((255 - pixels[p + 2]!) * k) / 255]; } else c = gray(pixels[p]!);
        out[to + x * 3] = c[2];
        out[to + x * 3 + 1] = c[1];
        out[to + x * 3 + 2] = c[0];
      }
    }
    return out;
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}
