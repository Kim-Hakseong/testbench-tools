// Firmware images: Intel HEX, Motorola S-Record and raw binary, in and out, and
// the comparison of two of them. Pure TS, no DOM.

export interface MemSegment {
  address: number;
  data: Uint8Array;
}

export interface FirmwareImage {
  segments: MemSegment[];
  /** Entry/start address if the file declared one. For an Intel HEX record 03 it is CS in the upper, IP in the lower 16 bits. */
  startAddress: number | null;
  /** true: startAddress is a CS:IP pair (Intel HEX record 03). */
  startIsSegmented?: boolean;
  format: "ihex" | "srec";
  /** Text of the S0 record. */
  header?: string;
  /** Data bytes that a later record of the file overwrites with another value. */
  conflicts?: number;
  /** The S5/S6 record names another number of data records than the file has. */
  countMismatch?: { said: number; found: number };
}

export type FirmwareParseResult =
  | { ok: true; image: FirmwareImage }
  | {
      ok: false;
      /** In English, with the values filled in. */
      error: string;
      line: number;
      /** The same with places for the values, for translation. */
      template: string;
      params: Record<string, string>;
      /** Set where everything before the fault was read and only the end is missing. */
      partial?: FirmwareImage;
    };

const failure = (line: number, template: string, params: Record<string, string> = {}, partial?: FirmwareImage): FirmwareParseResult =>
  ({ ok: false, line, template, params, error: template.replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? ""), ...(partial ? { partial } : {}) });

const h2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");
const HEX2 = Array.from({ length: 256 }, (_, n) => h2(n));

// ---------------------------------------------------------------------------
// Segments
// ---------------------------------------------------------------------------

/**
 * Sorted segments without gaps or overlaps between them. Where pieces overlap the
 * later one of the list wins, as it does in a programmer that writes record by
 * record; `conflicts` counts the bytes that changed that way.
 */
export function mergeSegments(raw: MemSegment[]): { segments: MemSegment[]; conflicts: number } {
  const order = raw.map((_, i) => i).filter((i) => raw[i]!.data.length > 0).sort((a, b) => raw[a]!.address - raw[b]!.address || a - b);
  const segments: MemSegment[] = [];
  let conflicts = 0;
  for (let i = 0; i < order.length; ) {
    const from = raw[order[i]!]!.address;
    let to = from, sum = 0, j = i;
    for (; j < order.length && raw[order[j]!]!.address <= to; j++) {
      const s = raw[order[j]!]!;
      to = Math.max(to, s.address + s.data.length);
      sum += s.data.length;
    }
    const data = new Uint8Array(to - from), group = order.slice(i, j);
    if (sum === data.length) for (const k of group) data.set(raw[k]!.data, raw[k]!.address - from);
    else {
      const used = new Uint8Array(data.length);
      for (const k of group.sort((a, b) => a - b)) {
        const s = raw[k]!, at = s.address - from;
        for (let b = 0; b < s.data.length; b++) {
          if (used[at + b] && data[at + b] !== s.data[b]) conflicts++;
          used[at + b] = 1;
          data[at + b] = s.data[b]!;
        }
      }
    }
    segments.push({ address: from, data });
    i = j;
  }
  return { segments, conflicts };
}

/** Merge byte runs that touch, keep segments sorted. */
export const normalizeSegments = (raw: MemSegment[]): MemSegment[] => mergeSegments(raw).segments;

/** Collects records in file order. Records that follow one another share a buffer, so a file of megabytes takes milliseconds. */
class Runs {
  readonly list: MemSegment[] = [];
  private buf = new Uint8Array(4096);
  private from = 0;
  private len = 0;

  add(address: number, bytes: Uint8Array, start: number, end: number) {
    const n = end - start;
    if (n <= 0) return;
    if (this.len === 0 || address !== this.from + this.len) {
      this.flush();
      this.from = address;
    }
    if (this.len + n > this.buf.length) {
      const more = new Uint8Array(Math.max(this.buf.length * 2, this.len + n));
      more.set(this.buf.subarray(0, this.len));
      this.buf = more;
    }
    for (let i = start; i < end; i++) this.buf[this.len++] = bytes[i]!;
  }

  private flush() {
    if (this.len) this.list.push({ address: this.from, data: this.buf.slice(0, this.len) });
    this.len = 0;
  }

  done(): { segments: MemSegment[]; conflicts: number } {
    this.flush();
    return mergeSegments(this.list);
  }
}

const NIBBLE = new Int8Array(128).fill(-1);
for (let i = 0; i < 16; i++) {
  NIBBLE["0123456789abcdef".charCodeAt(i)] = i;
  NIBBLE["0123456789ABCDEF".charCodeAt(i)] = i;
}

/** Hex digits of `line` from `at` into `out`: the number of bytes, -1 for a character that is no hex digit, -2 for an odd count. */
function decodeHex(line: string, at: number, out: Uint8Array): number {
  const digits = line.length - at;
  let bad = false;
  for (let i = 0; i + 1 < digits; i += 2) {
    const a = NIBBLE[line.charCodeAt(at + i)] ?? -1, b = NIBBLE[line.charCodeAt(at + i + 1)] ?? -1;
    if (a < 0 || b < 0) return -1;
    if (i >> 1 < out.length) out[i >> 1] = (a << 4) | b;
  }
  if (digits % 2) bad = (NIBBLE[line.charCodeAt(line.length - 1)] ?? -1) < 0;
  return bad ? -1 : digits % 2 ? -2 : digits / 2;
}

/** Longest record: 255 data bytes and 5 more. */
const RECORD = 260;

// ---------------------------------------------------------------------------
// Intel HEX
// ---------------------------------------------------------------------------

export function parseIntelHex(text: string): FirmwareParseResult {
  const runs = new Runs(), bytes = new Uint8Array(RECORD);
  let upper = 0; // extended linear/segment offset
  let startAddress: number | null = null, startIsSegmented = false;
  const image = (): FirmwareImage => {
    const { segments, conflicts } = runs.done();
    return { segments, startAddress, format: "ihex", ...(startIsSegmented ? { startIsSegmented } : {}), ...(conflicts ? { conflicts } : {}) };
  };
  const lines = text.split(/\r\n|\n|\r/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line === "") continue;
    if (!line.startsWith(":")) return failure(i + 1, "Line must start with ':'");
    const got = decodeHex(line, 1, bytes);
    if (got < 1) return failure(i + 1, "Non-hex characters or odd digit count.");
    const len = bytes[0]!;
    if (got !== len + 5) return failure(i + 1, "Record length mismatch (LL={len}).", { len: String(len) });
    let sum = 0;
    for (let b = 0; b < got - 1; b++) sum += bytes[b]!;
    const right = -sum & 0xff;
    if (right !== bytes[got - 1]) return failure(i + 1, "Checksum mismatch: the line ends in {found}, its bytes need {right}.", { found: HEX2[bytes[got - 1]!]!, right: HEX2[right]! });
    const addr = (bytes[1]! << 8) | bytes[2]!;
    const type = bytes[3]!;
    if (type >= 1 && type <= 5 && len !== [0, 0, 2, 4, 2, 4][type]) return failure(i + 1, "Record length mismatch (LL={len}).", { len: String(len) });
    switch (type) {
      case 0x00:
        runs.add(upper + addr, bytes, 4, 4 + len);
        break;
      case 0x01:
        return { ok: true, image: image() };
      case 0x02:
        upper = ((bytes[4]! << 8) | bytes[5]!) << 4;
        break;
      case 0x04:
        upper = ((bytes[4]! << 8) | bytes[5]!) * 0x10000;
        break;
      case 0x03:
      case 0x05:
        startAddress = ((bytes[4]! << 24) | (bytes[5]! << 16) | (bytes[6]! << 8) | bytes[7]!) >>> 0;
        startIsSegmented = type === 0x03;
        break;
      default:
        return failure(i + 1, "Unknown record type 0x{type}.", { type: type.toString(16) });
    }
  }
  return failure(lines.length, "Missing end-of-file record (:00000001FF).", {}, image());
}

export interface RecordOptions {
  bytesPerLine?: number;
  startAddress?: number | null;
  startIsSegmented?: boolean;
}

const endianBytes = (v: number, n: number): number[] => Array.from({ length: n }, (_, i) => Math.floor(v / 256 ** (n - 1 - i)) % 256);

export function toIntelHex(segments: MemSegment[], options: number | RecordOptions = {}): string {
  const { bytesPerLine = 16, startAddress = null, startIsSegmented = false } = typeof options === "number" ? { bytesPerLine: options } : options;
  const lines: string[] = [];
  let upper = -1;
  const rec = (head: number[], data: Uint8Array | number[] = []): string => {
    let sum = 0, s = ":";
    for (const b of head) { sum += b; s += HEX2[b]!; }
    for (let i = 0; i < data.length; i++) { sum += data[i]!; s += HEX2[data[i]!]!; }
    return s + HEX2[-sum & 0xff]!;
  };
  for (const seg of normalizeSegments(segments)) {
    for (let off = 0; off < seg.data.length; ) {
      const addr = seg.address + off, hi = Math.floor(addr / 0x10000), low = addr % 0x10000;
      if (hi !== upper) {
        lines.push(rec([2, 0, 0, 4, (hi >> 8) & 0xff, hi & 0xff]));
        upper = hi;
      }
      // A record ends at the 64 KB border: the address in the next one starts at 0 again.
      const n = Math.min(bytesPerLine, seg.data.length - off, 0x10000 - low);
      lines.push(rec([n, low >> 8, low & 0xff, 0], seg.data.subarray(off, off + n)));
      off += n;
    }
  }
  if (startAddress !== null) lines.push(rec([4, 0, 0, startIsSegmented ? 3 : 5], endianBytes(startAddress, 4)));
  lines.push(":00000001FF");
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Motorola S-Record
// ---------------------------------------------------------------------------

const SREC_ADDR_BYTES: Record<string, number> = { "0": 2, "1": 2, "2": 3, "3": 4, "5": 2, "6": 3, "7": 4, "8": 3, "9": 2 };

export function parseSrec(text: string): FirmwareParseResult {
  const runs = new Runs(), bytes = new Uint8Array(RECORD);
  let startAddress: number | null = null, header = "", records = 0;
  let countMismatch: FirmwareImage["countMismatch"];
  const lines = text.split(/\r\n|\n|\r/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line === "") continue;
    const type = line[1] ?? "";
    if (!/^S[0-9]/i.test(line)) return failure(i + 1, "Line must be S<type><hex>.");
    const got = decodeHex(line, 2, bytes);
    if (got === -2) return failure(i + 1, "Odd hex digit count.");
    if (got < 1) return failure(i + 1, "Line must be S<type><hex>.");
    if (got !== bytes[0]! + 1) return failure(i + 1, "Byte count mismatch.");
    const addrBytes = SREC_ADDR_BYTES[type];
    if (addrBytes === undefined) return failure(i + 1, "Unsupported record S{type}.", { type });
    if (got < addrBytes + 2) return failure(i + 1, "Byte count mismatch.");
    let sum = 0;
    for (let b = 0; b < got - 1; b++) sum += bytes[b]!;
    const right = ~sum & 0xff;
    if (right !== bytes[got - 1]) return failure(i + 1, "Checksum mismatch: the line ends in {found}, its bytes need {right}.", { found: HEX2[bytes[got - 1]!]!, right: HEX2[right]! });
    let addr = 0;
    for (let b = 1; b <= addrBytes; b++) addr = addr * 256 + bytes[b]!;
    if (type === "0") header = String.fromCharCode(...bytes.subarray(1 + addrBytes, got - 1)).replace(/[^\x20-\x7e]+/g, " ").trim();
    else if (type <= "3") {
      runs.add(addr, bytes, 1 + addrBytes, got - 1);
      records++;
    } else if (type === "5" || type === "6") countMismatch = addr === records ? undefined : { said: addr, found: records };
    else startAddress = addr;
  }
  if (!records) return failure(lines.length, "No data records (S1/S2/S3) found.");
  const { segments, conflicts } = runs.done();
  return { ok: true, image: { segments, startAddress, format: "srec", ...(header ? { header } : {}), ...(conflicts ? { conflicts } : {}), ...(countMismatch ? { countMismatch } : {}) } };
}

export interface SrecOptions extends RecordOptions {
  /** 2 for S1/S9, 3 for S2/S8, 4 for S3/S7. Left out: the shortest that reaches the highest address. */
  addressBytes?: 2 | 3 | 4;
  header?: string;
}

export function toSrec(segments: MemSegment[], options: number | SrecOptions = {}): string {
  const { bytesPerLine = 16, startAddress = null, startIsSegmented = false, addressBytes, header = "TB" } = typeof options === "number" ? { bytesPerLine: options } as SrecOptions : options;
  const norm = normalizeSegments(segments);
  // CS:IP of an Intel HEX record 03 is the address CS·16 + IP.
  const start = startAddress === null ? 0 : startIsSegmented ? Math.floor(startAddress / 0x10000) * 16 + (startAddress % 0x10000) : startAddress;
  const end = norm.reduce((m, s) => Math.max(m, s.address + s.data.length), start + 1);
  const addrBytes = Math.max(addressBytes ?? 2, end <= 0x10000 ? 2 : end <= 0x1000000 ? 3 : 4);
  const rec = (type: number, addr: number, data: Uint8Array | number[]): string => {
    const head = [(type === 0 ? 2 : addrBytes) + data.length + 1, ...endianBytes(addr, type === 0 ? 2 : addrBytes)];
    let sum = 0, s = `S${type}`;
    for (const b of head) { sum += b; s += HEX2[b]!; }
    for (let i = 0; i < data.length; i++) { sum += data[i]!; s += HEX2[data[i]!]!; }
    return s + HEX2[~sum & 0xff]!;
  };
  const lines: string[] = [rec(0, 0, new TextEncoder().encode(header).subarray(0, 60))];
  for (const seg of norm)
    for (let off = 0; off < seg.data.length; off += bytesPerLine) lines.push(rec(addrBytes - 1, seg.address + off, seg.data.subarray(off, off + bytesPerLine)));
  lines.push(rec(11 - addrBytes, start, []));
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Either of them, or binary
// ---------------------------------------------------------------------------

/** What a file holds, from its first characters. */
export function firmwareKind(b: Uint8Array): "ihex" | "srec" | "bin" {
  let i = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0;
  while (i < b.length && (b[i] === 0x20 || b[i] === 0x09 || b[i] === 0x0a || b[i] === 0x0d)) i++;
  const hex = (at: number) => /[0-9a-f]/i.test(String.fromCharCode(b[at] ?? 0));
  if (b[i] === 0x3a && hex(i + 1) && hex(i + 2)) return "ihex";
  return (b[i] === 0x53 || b[i] === 0x73) && b[i + 1]! >= 0x30 && b[i + 1]! <= 0x39 && hex(i + 2) && hex(i + 3) ? "srec" : "bin";
}

export const parseFirmwareText = (text: string): FirmwareParseResult => {
  const s = text.replace(/^﻿/, "");
  return s.trimStart().startsWith(":") ? parseIntelHex(s) : parseSrec(s);
};

/** Gives every record the checksum its bytes need; lines that are no whole record stay as they are. */
export function repairChecksums(text: string): { text: string; repaired: number } {
  let repaired = 0;
  const bytes = new Uint8Array(RECORD);
  const out = text.replace(/^([ \t]*)(:|S[0-9])([0-9a-f]+)([ \t]*)$/gim, (all, before: string, mark: string, body: string, after: string) => {
    const n = decodeHex(body, 0, bytes);
    if (n < 1 || n > RECORD || n !== bytes[0]! + (mark === ":" ? 5 : 1)) return all;
    let sum = 0;
    for (let i = 0; i < n - 1; i++) sum += bytes[i]!;
    const right = (mark === ":" ? -sum : ~sum) & 0xff;
    if (right === bytes[n - 1]) return all;
    repaired++;
    return before + mark + body.slice(0, -2) + HEX2[right]! + after;
  });
  return { text: out, repaired };
}

/** The part of the segments from `from` up to and including `to`. */
export function cropSegments(segments: MemSegment[], from: number, to: number): MemSegment[] {
  return segments.flatMap((s) => {
    const a = Math.max(from, s.address), b = Math.min(to + 1, s.address + s.data.length);
    return a < b ? [{ address: a, data: s.data.subarray(a - s.address, b - s.address) }] : [];
  });
}

/** Flatten segments to one contiguous binary (gaps filled), returning the base address. */
export function segmentsToBin(segments: MemSegment[], fill = 0xff): { base: number; data: Uint8Array } {
  const norm = normalizeSegments(segments);
  if (norm.length === 0) return { base: 0, data: new Uint8Array(0) };
  const base = norm[0]!.address;
  const end = norm[norm.length - 1]!.address + norm[norm.length - 1]!.data.length;
  const data = new Uint8Array(end - base).fill(fill);
  for (const seg of norm) data.set(seg.data, seg.address - base);
  return { base, data };
}

/** The bytes as a C array, with the address they belong to in a comment. */
export function toCArray(segments: MemSegment[], name: string, perLine = 12): string {
  const id = name.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^(?=\d)/, "_").replace(/^_*$/, "firmware"), norm = normalizeSegments(segments);
  const lines = ["#include <stdint.h>", ""];
  norm.forEach((s, k) => {
    const n = norm.length > 1 ? `${id}_${k + 1}` : id;
    lines.push(`/* 0x${s.address.toString(16).toUpperCase().padStart(8, "0")}, ${s.data.length} bytes */`, `const uint8_t ${n}[${s.data.length}] = {`);
    for (let i = 0; i < s.data.length; i += perLine) lines.push(`    ${Array.from(s.data.subarray(i, i + perLine), (b) => `0x${HEX2[b]}`).join(", ")},`);
    lines.push("};", "");
  });
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Comparing two images by address
// ---------------------------------------------------------------------------

export interface FirmwareDifference {
  kind: "changed" | "onlyA" | "onlyB";
  /** First and last address. */
  from: number;
  to: number;
  /** Bytes in it that differ; fewer than its length where equal bytes in between were included. */
  bytes: number;
}

export interface FirmwareComparison {
  equal: number;
  changed: number;
  onlyA: number;
  onlyB: number;
  differences: FirmwareDifference[];
  /** There are more than `limit` differences; the counts above still cover all of them. */
  more: boolean;
}

export interface CompareOptions {
  /** Changes with at most this many equal bytes between them become one. */
  join?: number;
  /** A byte that one file lacks counts as this value: 0xFF for erased flash. */
  missing?: number | null;
  limit?: number;
}

/** Compares what the two images put at each address; how the records are cut and ordered does not matter. */
export function compareFirmware(rawA: MemSegment[], rawB: MemSegment[], { join = 0, missing = null, limit = 10_000 }: CompareOptions = {}): FirmwareComparison {
  const a = normalizeSegments(rawA), b = normalizeSegments(rawB);
  const out: FirmwareComparison = { equal: 0, changed: 0, onlyA: 0, onlyB: 0, differences: [], more: false };
  let last: FirmwareDifference | null = null;
  const note = (kind: FirmwareDifference["kind"], from: number, to: number, bytes: number) => {
    out[kind] += bytes;
    if (last && last.kind === kind && from - last.to - 1 <= (kind === "changed" ? join : 0)) {
      last.to = to;
      last.bytes += bytes;
      return;
    }
    last = { kind, from, to, bytes };
    if (out.differences.length < limit) out.differences.push(last);
    else out.more = true;
  };
  let i = 0, j = 0, at = Math.min(a[0]?.address ?? Infinity, b[0]?.address ?? Infinity);
  while (i < a.length || j < b.length) {
    const s = a[i], t = b[j];
    const inA = !!s && s.address <= at, inB = !!t && t.address <= at;
    // Up to where the same files have data.
    const stop = Math.min(s ? (inA ? s.address + s.data.length : s.address) : Infinity, t ? (inB ? t.address + t.data.length : t.address) : Infinity);
    if (inA && inB) {
      const x = s.data, y = t.data, dx = at - s.address, dy = at - t.address, n = stop - at;
      for (let k = 0; k < n; k++) {
        if (x[dx + k] === y[dy + k]) { out.equal++; continue; }
        let e = k + 1;
        while (e < n && x[dx + e] !== y[dy + e]) e++;
        note("changed", at + k, at + e - 1, e - k);
        k = e - 1;
      }
    } else if (inA || inB) {
      const kind = inA ? "onlyA" : "onlyB", d = inA ? s!.data : t!.data, off = at - (inA ? s!.address : t!.address);
      if (missing === null) note(kind, at, stop - 1, stop - at);
      else for (let k = 0; k < stop - at; k++) {
        if (d[off + k] === missing) { out.equal++; continue; }
        let e = k + 1;
        while (e < stop - at && d[off + e] !== missing) e++;
        note(kind, at + k, at + e - 1, e - k);
        k = e - 1;
      }
    }
    if (inA && s.address + s.data.length === stop) i++;
    if (inB && t.address + t.data.length === stop) j++;
    at = stop;
  }
  return out;
}

/** The byte an image has at an address, or null. */
export function byteAt(segments: MemSegment[], address: number): number | null {
  let lo = 0, hi = segments.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1, s = segments[m]!;
    if (address < s.address) hi = m - 1;
    else if (address >= s.address + s.data.length) lo = m + 1;
    else return s.data[address - s.address]!;
  }
  return null;
}
