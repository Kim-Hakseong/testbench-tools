// ASAM MDF reader: MF4 (MDF 4.x) and MDF 3.x / 2.x (.mdf, .dat). Pure TS, no DOM.
//
// Reads groups, channels, units, comments and values. Never writes. Everything
// is read through MdfSource in pieces, so a caller can hand over a File without
// loading it whole; a compressed block is unpacked when a value in it is needed.
// Every read is bounds checked: a damaged file gives fewer samples and a
// warning, or an MdfError, never another exception.
//
// The block layout follows the public descriptions of the format (ASAM MDF 4.1
// introduction, Vector's MDF 3.3.1 specification) and was checked against
// asammdf, an independent reader (see mdf.test.ts).
//
// NOT supported (named, not guessed): blocks compressed with Zstandard or LZ4
// (MDF 4.3), VAX floating point (MDF 2.x).

import { InflateError, inflateZlib } from "./inflate";
import { compileFormula, convert, type Conversion, type Phys } from "./mdfconvert";

type Params = Record<string, string | number>;

export type MdfErrorCode = "not-mdf" | "damaged" | "no-data" | "unsupported";

/** `template` keeps {placeholders} so that a page can translate it. */
export class MdfError extends Error {
  constructor(readonly code: MdfErrorCode, readonly template: string, readonly params: Params = {}) {
    super(template.replace(/\{(\w+)\}/g, (all, k: string) => (k in params ? String(params[k]) : all)));
    this.name = "MdfError";
  }
}

export interface MdfWarning { template: string; params: Params }

/** Where the bytes come from. `read` may return fewer bytes than asked for at the end. */
export interface MdfSource {
  readonly size: number;
  read(at: number, length: number): Uint8Array;
}

export interface MdfChannel {
  name: string;
  unit: string;
  comment: string;
  /** How the raw value is stored, e.g. "uint16", "float64", "text". */
  type: string;
  /** Holds texts or bytes rather than numbers. */
  isText: boolean;
  /** Numbers that each stand for a text, such as 0 = closed, 1 = open. */
  isState: boolean;
  isMaster: boolean;
}

export interface MdfGroup {
  name: string;
  comment: string;
  samples: number;
  channels: MdfChannel[];
  /** The channel the others are recorded against, usually time. */
  master: { group: number; channel: number } | null;
}

/**
 * One stretch of a channel. `texts[i]`, where set, is the value; the number is
 * then the raw one for a state, NaN for other texts.
 */
export interface MdfColumn {
  numbers: Float64Array;
  texts: (string | undefined)[] | null;
  /** 1 = the recorder marked the sample as invalid, or the file no longer holds it. */
  invalid: Uint8Array | null;
  /** The numbers were stored as 32-bit floats and not converted. */
  single: boolean;
}

// ---------------------------------------------------------------------------
// Raw data types, the same set for both generations of the format

const enum T { UintLE, UintBE, IntLE, IntBE, FloatLE, FloatBE, Latin1, Utf8, Utf16LE, Utf16BE, Bytes, Date, Time, ComplexLE, ComplexBE, Unknown }

const enum Kind { Fixed, Vlsd, Mlsd, Virtual }

interface Raw {
  /** Address of the channel's description, by which others refer to it. */
  at: number;
  kind: Kind;
  type: T;
  byte: number;
  bit: number;
  bits: number;
  invalidBit: number;
  allInvalid: boolean;
  conversion: Conversion | null;
  /** Vlsd: where the values are. */
  data: number;
  /** Mlsd: the channel that holds the length, by address. */
  sizeAt: number;
  array: { count: number; stride: number; shape: number[] } | null;
}

interface RawGroup {
  data: DataGroup;
  recordId: number;
  dataBytes: number;
  invalidBytes: number;
  cycles: number;
  channels: Raw[];
}

interface DataGroup {
  idBytes: number;
  /** The record ID is repeated after the record (MDF 3). */
  idAfter: boolean;
  bigEndian: boolean;
  stream: Stream;
  /** Record layouts by ID, for groups whose records are mixed. */
  layouts: Map<number, { bytes: number; vlsd: boolean; at: number }>;
  sorted: boolean;
  index: Map<number, RecordIndex> | null;
  /** Invalidation bytes kept apart (MDF 4.2 column storage). */
  invalid: Stream | null;
}

/** Positions of records in a mixed stream, or of values in a list of varying length. */
class RecordIndex {
  private chunks: Float64Array[] = [];
  count = 0;
  push(v: number) {
    const c = this.count & 0xffff;
    if (c === 0) this.chunks.push(new Float64Array(0x10000));
    this.chunks[this.chunks.length - 1]![c] = v;
    this.count++;
  }
  at(i: number): number {
    return this.chunks[i >>> 16]![i & 0xffff]!;
  }
}

const NONE = new Uint8Array(0);
const latin1 = new TextDecoder("latin1");
const utf8 = new TextDecoder("utf-8");
const utf16le = new TextDecoder("utf-16le");
const utf16be = new TextDecoder("utf-16be");

const untilNul = (b: Uint8Array) => {
  const n = b.indexOf(0);
  return n < 0 ? b : b.subarray(0, n);
};
const wideUntilNul = (b: Uint8Array) => {
  for (let i = 0; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i + 1] === 0) return b.subarray(0, i);
  return b.subarray(0, b.length & ~1);
};

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).toUpperCase().padStart(2, "0"));
const hex = (b: Uint8Array) => Array.from(b, (x) => HEX[x]).join(" ");

/** The text of a comment block: plain, or the first <TX> of the XML in it. */
function commentText(s: string, isXml: boolean): string {
  if (!isXml && !/^\s*<\w+comment/.test(s)) return s.trim();
  const m = /<TX\b[^>]*>([\s\S]*?)<\/TX>/.exec(s);
  const inner = m ? m[1]! : /^\s*</.test(s) ? "" : s;
  return inner
    .replace(/<[^>]*>/g, "")
    .replace(/&(lt|gt|quot|apos|#\d+|#x[0-9a-f]+|amp);/gi, (all, e: string) => {
      const known: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
      if (e in known) return known[e]!;
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .trim();
}

// ---------------------------------------------------------------------------
// A list of data blocks seen as one run of bytes

interface Part { start: number; length: number; at: number; packed: null | { bytes: number; columns: number; zip: number } }

class Stream {
  readonly parts: Part[] = [];
  length = 0;
  constructor(private readonly file: MdfReader) {}

  add(at: number, length: number, packed: Part["packed"] = null) {
    if (length <= 0) return;
    this.parts.push({ start: this.length, length, at, packed });
    this.length += length;
  }

  private find(offset: number): number {
    let lo = 0, hi = this.parts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.parts[mid]!.start <= offset) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  /** Up to `length` bytes; fewer where the data ends or cannot be unpacked. */
  read(offset: number, length: number): Uint8Array {
    if (!(offset >= 0 && offset < this.length) || !(length > 0)) return NONE;
    length = Math.min(length, this.length - offset);
    let i = this.find(offset);
    const p = this.parts[i]!;
    if (offset + length <= p.start + p.length) return this.file.partBytes(p, offset - p.start, length);
    const out = new Uint8Array(length);
    let got = 0;
    while (got < length && i < this.parts.length) {
      const q = this.parts[i++]!;
      const from = offset + got - q.start;
      const piece = this.file.partBytes(q, from, Math.min(length - got, q.length - from));
      out.set(piece, got);
      if (piece.length < Math.min(length - got, q.length - from)) return out.subarray(0, got + piece.length);
      got += piece.length;
    }
    return out;
  }
}

const CACHE_BYTES = 96 * 1024 * 1024;
const MAX_PART = 1 << 30;
const MAX_BLOCKS = 5_000_000;

// ---------------------------------------------------------------------------

export class MdfReader {
  version = "";
  program = "";
  comment = "";
  /** Start of the recording as written in the file: local time of the recorder, or UTC. */
  start: { ms: number; utc: boolean } | null = null;
  readonly groups: MdfGroup[] = [];
  readonly warnings: MdfWarning[] = [];

  private readonly raw: RawGroup[] = [];
  private readonly unpacked = new Map<number, Uint8Array>();
  private unpackedBytes = 0;
  private readonly streams = new Map<number, Stream>();
  private readonly lists = new Map<number, RecordIndex>();
  private readonly conversions = new Map<number, Conversion | null>();
  /** Address of a channel group (MDF 4) to its place in `raw`; for text lists kept as records. */
  private readonly listGroups = new Map<number, { data: DataGroup; recordId: number }>();
  private unfinished = 0;
  private big = false;
  private blocks = 0;

  private constructor(private readonly src: MdfSource) {}

  static open(src: MdfSource): MdfReader {
    const r = new MdfReader(src);
    r.readHead();
    return r;
  }

  // ---- bytes

  private bytes(at: number, length: number): Uint8Array {
    if (!(at >= 0) || at >= this.src.size || length <= 0) return NONE;
    return this.src.read(at, Math.min(length, this.src.size - at));
  }

  private view(at: number, length: number): DataView {
    const b = this.bytes(at, length);
    if (b.length < length) throw new MdfError("damaged", "The file ends in the middle of its own description. It is probably cut short.");
    return new DataView(b.buffer, b.byteOffset, b.length);
  }

  private warn(template: string, params: Params = {}) {
    if (this.warnings.length < 20 && !this.warnings.some((w) => w.template === template)) this.warnings.push({ template, params });
  }

  private count() {
    if (++this.blocks > MAX_BLOCKS) throw new MdfError("damaged", "This file could not be read. It may be damaged.");
  }

  /** @internal Bytes of one data block, unpacked when it is compressed. */
  partBytes(p: Part, from: number, length: number): Uint8Array {
    if (!p.packed) return this.bytes(p.at + from, length);
    let b = this.unpacked.get(p.at);
    if (b) this.unpacked.delete(p.at); // put back below, as the newest
    else {
      b = this.unpack(p);
      this.unpackedBytes += b.length;
      for (const [k, old] of this.unpacked) {
        if (this.unpackedBytes <= CACHE_BYTES) break;
        this.unpacked.delete(k);
        this.unpackedBytes -= old.length;
      }
    }
    this.unpacked.set(p.at, b);
    return b.subarray(from, from + length);
  }

  private unpack(p: Part): Uint8Array {
    const { bytes, columns, zip } = p.packed!;
    if (zip > 1) {
      this.warn("Part of the data is compressed with a method of MDF 4.3 that this page cannot read. Those values are left out.");
      return NONE;
    }
    try {
      const flat = inflateZlib(this.bytes(p.at, bytes), p.length);
      if (flat.length < p.length) throw new InflateError("short");
      if (zip === 0 || columns < 2 || columns > p.length) return flat;
      const rows = Math.floor(p.length / columns);
      const out = new Uint8Array(p.length);
      for (let c = 0, i = 0; c < columns; c++) for (let o = c, r = 0; r < rows; r++, o += columns) out[o] = flat[i++]!;
      out.set(flat.subarray(rows * columns), rows * columns);
      return out;
    } catch (e) {
      if (!(e instanceof InflateError)) throw e;
      this.warn("Part of the data is damaged. Those values are left out.");
      return NONE;
    }
  }

  // ---- file head

  private readHead() {
    const id = this.bytes(0, 64);
    const magic = latin1.decode(id.subarray(0, 8));
    if (id.length < 64 || (magic !== "MDF     " && magic !== "UnFinMF ")) {
      throw new MdfError("not-mdf", "This is not an MDF file. MF4, MDF and INCA .dat files start with the letters MDF.");
    }
    const v = new DataView(id.buffer, id.byteOffset, 64);
    this.version = latin1.decode(untilNul(id.subarray(8, 16))).trim();
    this.program = latin1.decode(untilNul(id.subarray(16, 24))).trim();
    const number = v.getUint16(28, true) || parseInt(this.version.replace(/\D/g, ""), 10) || 0;
    if (magic === "UnFinMF ") {
      this.unfinished = v.getUint16(60, true) || 0xffff;
      this.warn("The recorder did not close this file properly. The number of samples was counted from the data.");
    }
    // A big-endian file of version 3 also writes the version number that way round.
    this.big = v.getUint16(24, true) !== 0;
    const major = number >= 1000 ? Math.floor(v.getUint16(28, false) / 100) : Math.floor(number / 100);
    if (major === 4) this.readV4();
    else if (major === 2 || major === 3) this.readV3();
    else throw new MdfError("unsupported", "MDF version {v} is not supported. This page reads versions 2, 3 and 4.", { v: this.version || number });
    this.countSamples();
  }

  // ---- MDF 4

  /** Header of a block: its links and where its data starts. */
  private block(at: number, id: string): { links: number[]; data: number; end: number } | null {
    if (at <= 0) return null;
    this.count();
    const h = this.bytes(at, 24);
    if (h.length < 24 || latin1.decode(h.subarray(0, 4)) !== id) {
      this.warn("Part of the file's description is damaged. Some channels may be missing.");
      return null;
    }
    const v = new DataView(h.buffer, h.byteOffset, 24);
    const length = Number(v.getBigUint64(8, true)), n = Number(v.getBigUint64(16, true));
    if (length < 24 + n * 8 || at + 24 + n * 8 > this.src.size) return null;
    const l = this.view(at + 24, n * 8);
    const links = Array.from({ length: n }, (_, i) => Number(l.getBigUint64(i * 8, true)));
    return { links, data: at + 24 + n * 8, end: Math.min(at + length, this.src.size) };
  }

  private kindAt(at: number): string {
    return latin1.decode(this.bytes(at, 4));
  }

  private text4(at: number | undefined, isComment = false): string {
    if (!at) return "";
    const kind = this.kindAt(at);
    if (kind !== "##TX" && kind !== "##MD") return "";
    const b = this.block(at, kind);
    if (!b) return "";
    const s = utf8.decode(untilNul(this.bytes(b.data, Math.min(b.end - b.data, 1 << 20))));
    return isComment || kind === "##MD" ? commentText(s, kind === "##MD") : s;
  }

  private readV4() {
    const hd = this.block(64, "##HD");
    if (!hd) throw new MdfError("damaged", "This file could not be read. It may be damaged.");
    const h = this.view(hd.data, 16);
    const ns = h.getBigUint64(0, true);
    if (ns > 0n) {
      const local = (h.getUint8(12) & 1) !== 0, known = (h.getUint8(12) & 2) !== 0;
      const shift = known && !local ? h.getInt16(8, true) + h.getInt16(10, true) : 0;
      this.start = { ms: Number(ns / 1_000_000n) + shift * 60_000, utc: !local && !known };
    }
    this.comment = this.text4(hd.links[5], true);
    const groupAt = new Map<number, number>(), masters: [number, number][] = [];
    const seen = new Set<number>();
    for (let dgAt = hd.links[0] ?? 0; dgAt; ) {
      if (seen.has(dgAt)) break;
      seen.add(dgAt);
      const dg = this.block(dgAt, "##DG");
      if (!dg) break;
      const data: DataGroup = {
        idBytes: this.view(dg.data, 1).getUint8(0), idAfter: false, bigEndian: false,
        stream: new Stream(this), invalid: null, layouts: new Map(), sorted: true, index: null,
      };
      const cgs: { at: number; block: NonNullable<ReturnType<MdfReader["block"]>>; v: DataView }[] = [];
      for (let cgAt = dg.links[1] ?? 0; cgAt && !seen.has(cgAt); ) {
        seen.add(cgAt);
        const cg = this.block(cgAt, "##CG");
        if (!cg) break;
        cgs.push({ at: cgAt, block: cg, v: this.view(cg.data, 32) });
        cgAt = cg.links[0] ?? 0;
      }
      try {
        this.collect(dg.links[2] ?? 0, data.stream, data);
      } catch (e) {
        if (!(e instanceof MdfError)) throw e;
        this.warn("Part of the data is damaged. Those values are left out.");
      }
      data.sorted = cgs.length === 1;
      for (const { at, v } of cgs) {
        const id = Number(v.getBigUint64(0, true)), vlsd = (v.getUint16(16, true) & 1) !== 0;
        data.layouts.set(id, { bytes: v.getUint32(24, true) + v.getUint32(28, true), vlsd, at });
        if (vlsd) this.listGroups.set(at, { data, recordId: id });
      }
      for (const { at, block, v } of cgs) {
        if (v.getUint16(16, true) & 1) continue; // only holds the texts of another group
        const channels: MdfChannel[] = [], raw: Raw[] = [];
        this.channels4(block.links[1] ?? 0, channels, raw, seen, 0);
        const own = channels.findIndex((c) => c.isMaster);
        const index = this.groups.length;
        groupAt.set(at, index);
        if (own < 0 && v.getUint16(16, true) & 8 && block.links[6]) masters.push([index, block.links[6]]);
        const source = block.links[3] ? this.block(block.links[3], "##SI") : null;
        this.groups.push({
          name: this.text4(block.links[2]) || this.text4(source?.links[0]),
          comment: this.text4(block.links[5], true),
          samples: 0, channels,
          master: own < 0 ? null : { group: index, channel: own },
        });
        this.raw.push({
          data, recordId: Number(v.getBigUint64(0, true)), cycles: Number(v.getBigUint64(8, true)),
          dataBytes: v.getUint32(24, true), invalidBytes: v.getUint32(28, true), channels: raw,
        });
      }
      dgAt = dg.links[0] ?? 0;
    }
    for (const [group, at] of masters) {
      const g = groupAt.get(at), channel = g === undefined ? -1 : this.groups[g]!.channels.findIndex((c) => c.isMaster);
      if (g !== undefined && channel >= 0) this.groups[group]!.master = { group: g, channel };
    }
  }

  private channels4(at: number, out: MdfChannel[], raw: Raw[], seen: Set<number>, depth: number) {
    while (at && !seen.has(at)) {
      seen.add(at);
      const cn = this.block(at, "##CN");
      if (!cn) return;
      const v = this.view(cn.data, 24);
      const cnType = v.getUint8(0), dataType = v.getUint8(2);
      const flags = v.getUint32(12, true);
      const bits = v.getUint32(8, true);
      const type = [T.UintLE, T.UintBE, T.IntLE, T.IntBE, T.FloatLE, T.FloatBE, T.Latin1, T.Utf8, T.Utf16LE, T.Utf16BE, T.Bytes, T.Bytes, T.Bytes, T.Date, T.Time, T.ComplexLE, T.ComplexBE][dataType] ?? T.Unknown;
      const r: Raw = {
        at, kind: cnType === 1 ? Kind.Vlsd : cnType === 5 ? Kind.Mlsd : cnType === 3 || cnType === 6 ? Kind.Virtual : Kind.Fixed,
        type, byte: v.getUint32(4, true), bit: v.getUint8(3), bits,
        invalidBit: flags & 2 ? v.getUint32(16, true) : -1,
        allInvalid: (flags & 1) !== 0,
        conversion: this.conversion4(cn.links[4] ?? 0, 0),
        data: cnType === 1 ? cn.links[5] ?? 0 : 0,
        sizeAt: cnType === 5 ? cn.links[5] ?? 0 : 0,
        array: null,
      };
      const composition = cn.links[1] ?? 0;
      const kind = composition ? this.kindAt(composition) : "";
      const isStructure = kind === "##CN";
      if (kind === "##CA") r.array = this.array4(composition);
      const name = this.text4(cn.links[2]);
      // A structure is only the frame around its members: list the members instead.
      if (!isStructure || type !== T.Bytes) {
        out.push({
          name, unit: this.text4(cn.links[6]) || conversionUnit(r.conversion), comment: this.text4(cn.links[7], true),
          type: typeName(r), isText: givesText(r), isState: isState(r), isMaster: depth === 0 && (cnType === 2 || cnType === 3),
        });
        raw.push(r);
      }
      if (isStructure && depth < 8) this.channels4(composition, out, raw, seen, depth + 1);
      at = cn.links[0] ?? 0;
    }
  }

  private array4(at: number): Raw["array"] {
    const ca = this.block(at, "##CA");
    if (!ca) return null;
    const v = this.view(ca.data, 16);
    const storage = v.getUint8(1), nd = v.getUint16(2, true);
    if (storage !== 0 || nd === 0 || nd > 8) return null;
    const d = this.view(ca.data + 16, nd * 8);
    const shape = Array.from({ length: nd }, (_, i) => Number(d.getBigUint64(i * 8, true)));
    const count = shape.reduce((a, b) => a * b, 1);
    if (count < 1 || count > 1e6) return null;
    return { count, stride: v.getInt32(8, true), shape };
  }

  private conversion4(at: number, depth: number): Conversion | null {
    if (!at || depth > 6) return null;
    const known = this.conversions.get(at);
    if (known !== undefined) return known;
    this.conversions.set(at, null); // a conversion that leads back to itself ends here
    const cc = this.block(at, "##CC");
    if (!cc) return null;
    const v = this.view(cc.data, 24);
    const kind = v.getUint8(0), refs = v.getUint16(4, true), vals = v.getUint16(6, true);
    const d = this.view(cc.data + 24, vals * 8);
    const val = Array.from({ length: vals }, (_, i) => d.getFloat64(i * 8, true));
    const links = cc.links.slice(4, 4 + refs);
    const phys = (link: number | undefined): Conversion | string | null => {
      if (!link) return null;
      return this.kindAt(link) === "##CC" ? this.conversion4(link, depth + 1) : this.text4(link);
    };
    const every = (n: number, from = 0) => Array.from({ length: Math.floor((vals - from) / n) }, (_, i) => i * n + from);
    let c: Conversion | null = null;
    if (kind === 1 && vals >= 2) c = { kind: "linear", offset: val[0]!, factor: val[1]! };
    else if (kind === 2 && vals >= 6) c = { kind: "rational", p: val.slice(0, 6) };
    else if (kind === 3) c = this.formula(this.text4(links[0]));
    else if (kind === 4 || kind === 5) c = { kind: "table", interpolate: kind === 4, keys: every(2).map((i) => val[i]!), values: every(2).map((i) => val[i + 1]!) };
    else if (kind === 6) {
      const n = Math.floor(vals / 3);
      c = { kind: "ranges", low: every(3).slice(0, n).map((i) => val[i]!), high: every(3).slice(0, n).map((i) => val[i + 1]!), out: every(3).slice(0, n).map((i) => val[i + 2]!), other: vals % 3 ? val[n * 3]! : null };
    } else if (kind === 7) c = { kind: "ranges", low: val, high: val, out: links.slice(0, vals).map(phys), other: phys(links[vals]) };
    else if (kind === 8) {
      const n = Math.floor(vals / 2);
      c = { kind: "ranges", low: every(2).slice(0, n).map((i) => val[i]!), high: every(2).slice(0, n).map((i) => val[i + 1]!), out: links.slice(0, n).map(phys), other: phys(links[n]) };
    } else if (kind === 9) c = { kind: "from-text", keys: links.map((l) => this.text4(l)), out: val.slice(0, refs), other: val[refs] ?? null };
    else if (kind === 10) {
      const n = Math.floor(refs / 2);
      c = { kind: "from-text", keys: Array.from({ length: n }, (_, i) => this.text4(links[i * 2])), out: Array.from({ length: n }, (_, i) => this.text4(links[i * 2 + 1])), other: links[n * 2] ? this.text4(links[n * 2]) : null };
    } else if (kind === 11) {
      const parts = links.slice(0, vals).map((l, i) => ({ mask: d.getBigUint64(i * 8, true), to: this.conversion4(l, depth + 1), name: l ? this.text4(this.block(l, "##CC")?.links[0]) : "" }));
      c = { kind: "bits", parts };
    }
    if (c) c.unit = this.text4(cc.links[1]);
    this.conversions.set(at, c);
    return c;
  }

  private formula(source: string): Conversion | null {
    const f = compileFormula(source);
    if (f) return { kind: "formula", f };
    this.warn("A conversion formula was not understood: {f}. That channel shows raw values.", { f: source.slice(0, 80) });
    return null;
  }

  /** Follows a chain of data blocks and lists. */
  private collect(at: number, to: Stream, group: DataGroup | null, depth = 0) {
    const seen = new Set<number>();
    while (at && !seen.has(at)) {
      seen.add(at);
      const kind = this.kindAt(at);
      if (kind === "##HL" && depth < 3) {
        const hl = this.block(at, kind);
        if (hl?.links[0]) this.collect(hl.links[0], to, group, depth + 1);
        return;
      }
      if (kind === "##DL") {
        const dl = this.block(at, kind);
        if (!dl) return;
        for (const l of dl.links.slice(1)) if (l) this.dataBlock(l, to);
        at = dl.links[0] ?? 0;
        continue;
      }
      if (kind === "##LD") {
        const ld = this.block(at, kind);
        if (!ld) return;
        const v = this.view(ld.data, 8);
        const n = v.getUint32(4, true);
        for (const l of ld.links.slice(1, 1 + n)) if (l) this.dataBlock(l, to);
        if (v.getUint32(0, true) & 0x80000000 && group) {
          group.invalid ??= new Stream(this);
          for (const l of ld.links.slice(1 + n, 1 + 2 * n)) if (l) this.dataBlock(l, group.invalid);
        }
        at = ld.links[0] ?? 0;
        continue;
      }
      this.dataBlock(at, to);
      return;
    }
  }

  private dataBlock(at: number, to: Stream) {
    this.count();
    const h = this.bytes(at, 48);
    if (h.length < 24) return this.warn("Part of the data is missing. The file is probably cut short.");
    const v = new DataView(h.buffer, h.byteOffset, h.length);
    const kind = latin1.decode(h.subarray(0, 4));
    let length = Number(v.getBigUint64(8, true)) - 24;
    if (kind === "##DZ" && h.length === 48) {
      const original = Number(v.getBigUint64(32, true)), bytes = Number(v.getBigUint64(40, true));
      // Deflate packs at most 1032 to 1, so a longer block is a damaged number, not data.
      if (original > Math.min(MAX_PART, bytes * 1033) || at + 48 + bytes > this.src.size) return this.warn("Part of the data is missing. The file is probably cut short.");
      return to.add(at + 48, original, { bytes, columns: v.getUint32(28, true), zip: v.getUint8(26) });
    }
    if (!/^##(DT|SD|DV|DI|RD)$/.test(kind)) return this.warn("Part of the data is damaged. Those values are left out.");
    const rest = this.src.size - at - 24;
    // The last block of a file that was not closed still says it is empty.
    if (this.unfinished & 4 && length <= 0) length = rest;
    if (length > rest) {
      if (!this.unfinished) this.warn("Part of the data is missing. The file is probably cut short.");
      length = rest;
    }
    to.add(at + 24, length);
  }

  // ---- MDF 3

  private text3(at: number): string {
    if (!at || at + 4 > this.src.size || latin1.decode(this.bytes(at, 2)) !== "TX") return "";
    const n = this.view(at + 2, 2).getUint16(0, !this.big);
    return latin1.decode(untilNul(this.bytes(at + 4, n - 4))).trim();
  }

  private readV3() {
    const le = !this.big;
    const head = (at: number, id: string, min: number): DataView | null => {
      if (!at) return null;
      this.count();
      const h = this.bytes(at, 4);
      if (h.length < 4 || latin1.decode(h.subarray(0, 2)) !== id) {
        this.warn("Part of the file's description is damaged. Some channels may be missing.");
        return null;
      }
      const size = new DataView(h.buffer, h.byteOffset, 4).getUint16(2, le);
      return size < min || at + size > this.src.size ? null : this.view(at, size);
    };
    const str = (v: DataView, at: number, n: number) => latin1.decode(untilNul(new Uint8Array(v.buffer, v.byteOffset + at, n))).trim();
    const hd = head(64, "HD", 164);
    if (!hd) throw new MdfError("damaged", "This file could not be read. It may be damaged.");
    const [day, month, year] = str(hd, 18, 10).split(":").map(Number), [hh, mm, ss] = str(hd, 28, 8).split(":").map(Number);
    if (year && month && day) this.start = { ms: Date.UTC(year, month - 1, day, hh || 0, mm || 0, ss || 0), utc: false };
    this.comment = commentText(this.text3(hd.getUint32(8, le)), false);
    const seen = new Set<number>();
    for (let dgAt = hd.getUint32(4, le); dgAt && !seen.has(dgAt); ) {
      seen.add(dgAt);
      const dg = head(dgAt, "DG", 24);
      if (!dg) break;
      const ids = dg.getUint16(22, le);
      const data: DataGroup = {
        idBytes: ids > 0 ? 1 : 0, idAfter: ids === 2, bigEndian: this.big,
        stream: new Stream(this), invalid: null, layouts: new Map(), sorted: true, index: null,
      };
      const dataAt = dg.getUint32(16, le);
      const own: RawGroup[] = [];
      let total = 0;
      for (let cgAt = dg.getUint32(8, le); cgAt && !seen.has(cgAt); ) {
        seen.add(cgAt);
        const cg = head(cgAt, "CG", 26);
        if (!cg) break;
        const channels: MdfChannel[] = [], raw: Raw[] = [];
        this.channels3(cg.getUint32(8, le), channels, raw, seen, head, str);
        const recordId = cg.getUint16(16, le), dataBytes = cg.getUint16(20, le), cycles = cg.getUint32(22, le);
        data.layouts.set(recordId, { bytes: dataBytes, vlsd: false, at: cgAt });
        const master = channels.findIndex((c) => c.isMaster), index = this.groups.length;
        const comment = this.text3(cg.getUint32(12, le));
        this.groups.push({ name: "", comment, samples: 0, channels, master: master < 0 ? null : { group: index, channel: master } });
        const g: RawGroup = { data, recordId, dataBytes, invalidBytes: 0, cycles, channels: raw };
        this.raw.push(g);
        own.push(g);
        total += cycles * (dataBytes + ids);
        cgAt = cg.getUint32(4, le);
      }
      data.sorted = own.length === 1;
      // The data block has no header in this version: its length follows from the counts.
      if (dataAt) {
        const rest = Math.max(0, this.src.size - dataAt);
        if (total > rest) this.warn("Part of the data is missing. The file is probably cut short.");
        data.stream.add(dataAt, this.unfinished ? rest : Math.min(total, rest));
      }
      dgAt = dg.getUint32(4, le);
    }
  }

  private channels3(at: number, out: MdfChannel[], raw: Raw[], seen: Set<number>, head: (at: number, id: string, min: number) => DataView | null, str: (v: DataView, at: number, n: number) => string) {
    const le = !this.big;
    while (at && !seen.has(at)) {
      seen.add(at);
      const cn = head(at, "CN", 194);
      if (!cn) return;
      const u32 = (o: number) => (o + 4 <= cn.byteLength ? cn.getUint32(o, le) : 0);
      const start = cn.getUint16(186, le), bits = cn.getUint16(188, le), code = cn.getUint16(190, le);
      const more = cn.byteLength >= 228 ? cn.getUint16(226, le) : 0;
      const be = this.big;
      const type: T = ({
        0: be ? T.UintBE : T.UintLE, 1: be ? T.IntBE : T.IntLE, 2: be ? T.FloatBE : T.FloatLE, 3: be ? T.FloatBE : T.FloatLE,
        7: T.Latin1, 8: T.Bytes, 9: T.UintBE, 10: T.IntBE, 11: T.FloatBE, 12: T.FloatBE, 13: T.UintLE, 14: T.IntLE, 15: T.FloatLE, 16: T.FloatLE,
      } as Record<number, T>)[code] ?? T.Unknown;
      const unit: { text: string } = { text: "" };
      const conversion = this.conversion3(cn.getUint32(8, le), head, str, unit);
      const r: Raw = {
        at, kind: Kind.Fixed, type, byte: Math.floor(start / 8) + more, bit: start % 8, bits, invalidBit: -1, allInvalid: false,
        conversion, data: 0, sizeAt: 0, array: null,
      };
      const long = this.text3(u32(218)) || str(cn, 26, 32);
      const comment = this.text3(cn.getUint32(20, le)) || str(cn, 58, 128);
      // INCA writes the device behind a backslash: "nEngine\ETKC:1".
      const name = long.split("\\")[0]!.trim() || long;
      out.push({ name, unit: unit.text, comment: comment === long ? "" : comment, type: typeName(r), isText: givesText(r), isState: isState(r), isMaster: cn.getUint16(24, le) === 1 });
      raw.push(r);
      at = cn.getUint32(4, le);
    }
  }

  private conversion3(at: number, head: (at: number, id: string, min: number) => DataView | null, str: (v: DataView, at: number, n: number) => string, unit: { text: string }): Conversion | null {
    const cc = head(at, "CC", 46);
    if (!cc) return null;
    const le = !this.big;
    unit.text = str(cc, 22, 20);
    const kind = cc.getUint16(42, le), n = cc.getUint16(44, le), room = cc.byteLength - 46;
    const p = Array.from({ length: Math.min(7, Math.floor(room / 8)) }, (_, i) => cc.getFloat64(46 + i * 8, le));
    switch (kind) {
      case 0: return p.length >= 2 ? { kind: "linear", offset: p[0]!, factor: p[1]! } : null;
      case 1:
      case 2: {
        const m = Math.min(n, Math.floor(room / 16));
        const at2 = (i: number, k: number) => cc.getFloat64(46 + i * 16 + k * 8, le);
        return { kind: "table", interpolate: kind === 1, keys: Array.from({ length: m }, (_, i) => at2(i, 0)), values: Array.from({ length: m }, (_, i) => at2(i, 1)) };
      }
      case 6: return p.length >= 6 ? { kind: "polynomial", p } : null;
      case 7:
      case 8: return p.length >= 7 ? { kind: "exp-log", log: kind === 8, p } : null;
      case 9: return p.length >= 6 ? { kind: "rational", p } : null;
      case 10: return this.formula(str(cc, 46, room));
      case 11: {
        const m = Math.min(n, Math.floor(room / 40));
        const keys = Array.from({ length: m }, (_, i) => cc.getFloat64(46 + i * 40, le));
        return { kind: "ranges", low: keys, high: keys, out: keys.map((_, i) => str(cc, 54 + i * 40, 32)), other: null };
      }
      case 12: {
        const m = Math.min(n, Math.floor(room / 20));
        const text = (i: number) => this.text3(cc.getUint32(46 + i * 20 + 16, le));
        const rows = Array.from({ length: Math.max(0, m - 1) }, (_, i) => i + 1);
        return { kind: "ranges", low: rows.map((i) => cc.getFloat64(46 + i * 20, le)), high: rows.map((i) => cc.getFloat64(54 + i * 20, le)), out: rows.map(text), other: m > 0 ? text(0) : null };
      }
      default: return null;
    }
  }

  // ---- where the records are

  private countSamples() {
    this.groups.forEach((g, i) => {
      const r = this.raw[i]!;
      const stride = r.dataBytes + r.invalidBytes + r.data.idBytes * (r.data.idAfter ? 2 : 1);
      if (!r.data.sorted) {
        // Counted when the group is read: that takes a pass over the data. A file
        // that was closed properly has the right number already.
        g.samples = this.unfinished ? -1 : r.cycles;
        return;
      }
      const inline = r.data.invalid ? stride - r.invalidBytes : stride;
      const fit = inline > 0 ? Math.floor(r.data.stream.length / inline) : r.cycles;
      const virtualOnly = r.channels.every((c) => c.kind === Kind.Virtual);
      g.samples = virtualOnly ? r.cycles : this.unfinished & 1 ? fit : Math.min(r.cycles, fit);
      if (!this.unfinished && fit < r.cycles && !virtualOnly) this.warn("Part of the data is missing. The file is probably cut short.");
    });
    if (this.groups.some((g) => g.samples < 0)) {
      for (const r of this.raw) if (!r.data.sorted) this.indexRecords(r.data);
    }
    this.groups.forEach((g, i) => { if (g.samples < 0) g.samples = this.raw[i]!.data.index?.get(this.raw[i]!.recordId)?.count ?? 0; });
  }

  /** Walks through mixed records once and notes where each one starts. */
  private indexRecords(d: DataGroup): Map<number, RecordIndex> {
    if (d.index) return d.index;
    const index = (d.index = new Map<number, RecordIndex>());
    for (const id of d.layouts.keys()) index.set(id, new RecordIndex());
    const total = d.stream.length, WINDOW = 1 << 20, n = d.idBytes;
    let at = 0, from = 0, w: Uint8Array = NONE, v: DataView = new DataView(new ArrayBuffer(0));
    const have = (bytes: number) => {
      if (at + bytes <= from + w.length) return true;
      from = at;
      w = d.stream.read(at, Math.max(WINDOW, bytes));
      v = new DataView(w.buffer, w.byteOffset, w.length);
      return bytes <= w.length;
    };
    while (at < total) {
      if (!have(n)) break;
      const o = at - from;
      const id = n === 1 ? v.getUint8(o) : n === 2 ? v.getUint16(o, !d.bigEndian) : n === 4 ? v.getUint32(o, !d.bigEndian) : n === 8 ? Number(v.getBigUint64(o, !d.bigEndian)) : 0;
      const layout = d.layouts.get(id);
      if (!layout) {
        // Zeros at the end are space the recorder reserved and did not use.
        if (id !== 0 || !this.unfinished) this.warn("Part of the data is damaged. Those values are left out.");
        break;
      }
      let size = layout.bytes;
      if (layout.vlsd) {
        if (!have(n + 4)) break;
        size = 4 + v.getUint32(at - from + n, true);
      }
      const end = at + n + size + (d.idAfter ? 1 : 0);
      if (end > total) {
        if (!this.unfinished) this.warn("Part of the data is missing. The file is probably cut short.");
        break;
      }
      index.get(id)!.push(at + n);
      at = end;
    }
    this.groups.forEach((g, i) => {
      const r = this.raw[i]!;
      if (r.data === d) g.samples = index.get(r.recordId)?.count ?? 0;
    });
    return index;
  }

  // ---- values

  /** Samples `from` up to `from + count` of a channel, converted to physical values. */
  read(group: number, channel: number, from: number, count: number): MdfColumn {
    const g = this.groups[group], r = this.raw[group], c = r?.channels[channel];
    if (!g || !r || !c) throw new MdfError("no-data", "This file could not be read. It may be damaged.");
    if (!r.data.sorted) this.indexRecords(r.data);
    from = Math.max(0, from);
    count = Math.max(0, Math.min(count, g.samples - from));
    const conv = c.conversion;
    const numbers = new Float64Array(count);
    const out: MdfColumn = { numbers, texts: null, invalid: null, single: !conv && (c.type === T.FloatLE || c.type === T.FloatBE) && c.bits === 32 && !c.array };
    const isInt = c.type <= T.IntBE || c.kind === Kind.Virtual;
    const state = isState(c);
    const put = (i: number, value: Phys) => {
      const p = conv ? convert(conv, value, isInt) : value;
      if (typeof p === "number") numbers[i] = p;
      else {
        numbers[i] = typeof p === "bigint" ? Number(p) : state ? Number(value) : NaN;
        (out.texts ??= new Array<string | undefined>(count))[i] = String(p);
      }
    };
    const bad = (i: number) => {
      numbers[i] = NaN;
      (out.invalid ??= new Uint8Array(count))[i] = 1;
    };
    if (c.kind === Kind.Virtual) {
      for (let i = 0; i < count; i++) put(i, from + i);
      return out;
    }
    const size = c.array ? c.byte + c.array.stride * (c.array.count - 1) + Math.ceil(c.bits / 8) : c.byte + (c.type >= T.Latin1 || c.bits > 64 ? Math.ceil(c.bits / 8) : Math.ceil((c.bit + c.bits) / 8));
    const get = getter(c.kind === Kind.Vlsd ? { ...c, type: T.UintLE } : c); // of a text kept elsewhere, the record holds the place
    const list = c.kind === Kind.Vlsd ? this.valueList(c.data) : null;
    const sizeOf = c.kind === Kind.Mlsd ? r.channels.find((x) => x.at === c.sizeAt) : undefined;
    const lengthOf = sizeOf ? getter(sizeOf) : null;
    const inlineInvalid = r.data.invalid === null && r.invalidBytes > 0;
    const apart = r.data.invalid && r.invalidBytes > 0 && c.invalidBit >= 0 ? r.data.invalid.read(from * r.invalidBytes, count * r.invalidBytes) : null;
    const recordBytes = r.dataBytes + (inlineInvalid ? r.invalidBytes : 0);

    const one = (i: number, b: Uint8Array, v: DataView, at: number) => {
      if (at + recordBytes > b.length || size > recordBytes) return bad(i);
      if (c.allInvalid) return bad(i);
      if (c.invalidBit >= 0) {
        const m = apart ? apart[i * r.invalidBytes + (c.invalidBit >> 3)] : inlineInvalid ? b[at + r.dataBytes + (c.invalidBit >> 3)] : 0;
        if (m === undefined || (m >> (c.invalidBit & 7)) & 1) return bad(i);
      }
      if (list) {
        const bytes = list(this.unfinished & 0x40 ? null : Number(get(b, v, at) as number | bigint), from + i);
        return bytes ? put(i, decodeText(c.type, bytes)) : bad(i);
      }
      if (lengthOf) {
        const n = Number(lengthOf(b, v, at));
        return put(i, decodeText(c.type, b.subarray(at + c.byte, at + c.byte + Math.min(n, c.bits / 8))));
      }
      if (c.array) {
        const items: string[] = [];
        for (let k = 0; k < c.array.count; k++) {
          const raw = get(b, v, at + k * c.array.stride);
          items.push(phText(conv ? convert(conv, raw, isInt) : raw, c.bits === 32 && !conv && !isInt));
        }
        numbers[i] = NaN;
        (out.texts ??= new Array<string | undefined>(count))[i] = `[${items.join(", ")}]`;
        return;
      }
      put(i, get(b, v, at));
    };

    if (r.data.sorted) {
      const stride = recordBytes + r.data.idBytes * (r.data.idAfter ? 2 : 1);
      if (stride === 0) return out;
      const step = Math.max(1, Math.floor((1 << 20) / stride));
      for (let i = 0; i < count; i += step) {
        const n = Math.min(step, count - i);
        const b = r.data.stream.read((from + i) * stride, n * stride);
        const v = new DataView(b.buffer, b.byteOffset, b.length);
        for (let k = 0; k < n; k++) one(i + k, b, v, k * stride + r.data.idBytes);
      }
      return out;
    }
    const at = r.data.index!.get(r.recordId)!;
    let start = 0, b: Uint8Array = NONE, v: DataView = new DataView(new ArrayBuffer(0));
    for (let i = 0; i < count; i++) {
      const p = at.at(from + i);
      if (p < start || p + recordBytes > start + b.length) {
        start = p;
        b = r.data.stream.read(p, Math.max(1 << 18, recordBytes));
        v = new DataView(b.buffer, b.byteOffset, b.length);
      }
      one(i, b, v, p - start);
    }
    return out;
  }

  /** Values of varying length: by their offset in the list, or, where the recorder left the offsets open, by order. */
  private valueList(at: number): (offset: number | null, order: number) => Uint8Array | null {
    const from = this.listGroups.get(at);
    if (from) {
      // The list is spread over the records of a group of its own. Its offsets count each entry with its length.
      const index = this.indexRecords(from.data).get(from.recordId)!;
      const s = from.data.stream;
      const read = (i: number) => {
        if (i < 0 || i >= index.count) return null;
        const p = index.at(i), n = s.read(p, 4);
        if (n.length < 4) return null;
        const length = new DataView(n.buffer, n.byteOffset, 4).getUint32(0, true);
        const b = s.read(p + 4, length);
        return b.length < length ? null : b;
      };
      let offsets = this.lists.get(at);
      if (!offsets) {
        offsets = new RecordIndex();
        for (let i = 0, o = 0; i < index.count; i++) {
          offsets.push(o);
          const n = s.read(index.at(i), 4);
          o += 4 + new DataView(n.buffer, n.byteOffset, 4).getUint32(0, true);
        }
        this.lists.set(at, offsets);
      }
      const known = offsets;
      return (offset, order) => {
        if (offset === null) return read(order);
        if (order < known.count && known.at(order) === offset) return read(order);
        let lo = 0, hi = known.count - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (known.at(mid) < offset) lo = mid + 1; else hi = mid; }
        return known.count && known.at(lo) === offset ? read(lo) : null;
      };
    }
    let s = this.streams.get(at);
    if (!s) {
      s = new Stream(this);
      if (at) this.collect(at, s, null);
      this.streams.set(at, s);
    }
    const stream = s;
    return (offset) => {
      if (offset === null) return null;
      const n = stream.read(offset, 4);
      if (n.length < 4) return null;
      const length = new DataView(n.buffer, n.byteOffset, 4).getUint32(0, true);
      const b = stream.read(offset + 4, length);
      return b.length < length ? null : b;
    };
  }
}

// ---------------------------------------------------------------------------
// One raw value out of a record

function typeName(r: Raw): string {
  const n = r.kind === Kind.Virtual ? "index"
    : r.type <= T.UintBE ? `uint${r.bits}` : r.type <= T.IntBE ? `int${r.bits}` : r.type <= T.FloatBE ? `float${r.bits}`
    : r.type <= T.Utf16BE ? "text" : r.type === T.Bytes ? "bytes" : r.type === T.Date ? "date" : r.type === T.Time ? "time"
    : r.type === T.Unknown ? "?" : `complex${r.bits}`;
  return r.array ? `${n}[${r.array.shape.join("×")}]` : n;
}

const conversionUnit = (c: Conversion | null) => c?.unit ?? "";

function givesText(r: Raw): boolean {
  if (r.array) return true;
  if (r.kind === Kind.Virtual || r.type <= T.FloatBE) return false; // texts from a table stand beside the numbers
  return !(r.conversion?.kind === "from-text" && typeof r.conversion.out[0] === "number");
}

const isState = (r: Raw) => !r.array && r.type <= T.FloatBE && r.conversion?.kind === "ranges" && r.conversion.out.length > 0 && r.conversion.out.every((x) => typeof x === "string");

function decodeText(type: T, b: Uint8Array): string {
  switch (type) {
    case T.Latin1: return latin1.decode(untilNul(b));
    case T.Utf8: return utf8.decode(untilNul(b));
    case T.Utf16LE: return utf16le.decode(wideUntilNul(b));
    case T.Utf16BE: return utf16be.decode(wideUntilNul(b));
    default: return hex(b);
  }
}

const two = (n: number) => String(n).padStart(2, "0");

const half = (h: number) => {
  const e = (h >> 10) & 31, m = h & 1023, s = h & 0x8000 ? -1 : 1;
  return e === 31 ? (m ? NaN : s * Infinity) : s * (e ? 2 ** (e - 15) * (1 + m / 1024) : (2 ** -14 * m) / 1024);
};

function getter(c: Raw): (b: Uint8Array, v: DataView, at: number) => Phys {
  const { type, byte: o, bit, bits } = c;
  const little = type === T.UintLE || type === T.IntLE || type === T.FloatLE || type === T.ComplexLE;
  if (type <= T.IntBE) {
    const signed = type >= T.IntLE;
    if (bit === 0 && bits === 8) return signed ? (_, v, at) => v.getInt8(at + o) : (_, v, at) => v.getUint8(at + o);
    if (bit === 0 && bits === 16) return signed ? (_, v, at) => v.getInt16(at + o, little) : (_, v, at) => v.getUint16(at + o, little);
    if (bit === 0 && bits === 32) return signed ? (_, v, at) => v.getInt32(at + o, little) : (_, v, at) => v.getUint32(at + o, little);
    const n = Math.ceil((bit + bits) / 8);
    if (bits < 1 || n > 9) return () => NaN;
    const narrow = (x: bigint): Phys => (x >= BigInt(Number.MIN_SAFE_INTEGER) && x <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(x) : x);
    if (n <= 6) {
      const down = 2 ** bit, mod = 2 ** bits, sign = 2 ** (bits - 1);
      return (b, _, at) => {
        let x = 0;
        if (little) for (let k = n - 1; k >= 0; k--) x = x * 256 + b[at + o + k]!;
        else for (let k = 0; k < n; k++) x = x * 256 + b[at + o + k]!;
        x = Math.floor(x / down) % mod;
        return signed && x >= sign ? x - mod : x;
      };
    }
    return (b, _, at) => {
      let x = 0n;
      if (little) for (let k = n - 1; k >= 0; k--) x = (x << 8n) | BigInt(b[at + o + k]!);
      else for (let k = 0; k < n; k++) x = (x << 8n) | BigInt(b[at + o + k]!);
      x >>= BigInt(bit);
      return narrow(signed ? BigInt.asIntN(bits, x) : BigInt.asUintN(bits, x));
    };
  }
  if (type === T.FloatLE || type === T.FloatBE) {
    if (bits === 64) return (_, v, at) => v.getFloat64(at + o, little);
    if (bits === 32) return (_, v, at) => v.getFloat32(at + o, little);
    if (bits === 16) return (_, v, at) => half(v.getUint16(at + o, little));
    return () => NaN;
  }
  if (type === T.ComplexLE || type === T.ComplexBE) {
    const f = bits === 128 ? 8 : bits === 64 ? 4 : 2;
    const part = (v: DataView, at: number) => (f === 8 ? v.getFloat64(at, little) : f === 4 ? v.getFloat32(at, little) : half(v.getUint16(at, little)));
    return (_, v, at) => { const im = part(v, at + o + f); return `${part(v, at + o)}${im < 0 ? "-" : "+"}${Math.abs(im)}j`; };
  }
  if (type === T.Date) {
    return (_, v, at) => {
      const ms = v.getUint16(at + o, true), d = v.getUint8(at + o + 4) & 31;
      return `20${two(v.getUint8(at + o + 6) & 127)}-${two(v.getUint8(at + o + 5) & 63)}-${two(d)} ${two(v.getUint8(at + o + 3) & 31)}:${two(v.getUint8(at + o + 2) & 63)}:${(ms / 1000).toFixed(3).padStart(6, "0")}`;
    };
  }
  if (type === T.Time) {
    return (_, v, at) => new Date(Date.UTC(1984, 0, 1) + v.getUint16(at + o + 4, true) * 86_400_000 + (v.getUint32(at + o, true) & 0xfffffff)).toISOString().slice(0, 23).replace("T", " ");
  }
  if (type === T.Unknown) return () => NaN;
  const n = Math.ceil(bits / 8);
  return (b, _, at) => decodeText(type, b.subarray(at + o, at + o + n));
}

// ---------------------------------------------------------------------------
// Numbers as text

/** The shortest decimal that reads back as the same 32-bit float: 0.1, not 0.10000000149011612. */
export function shortSingle(x: number): string {
  if (!Number.isFinite(x) || Number.isInteger(x)) return String(x);
  for (let p = 6; p < 9; p++) {
    const s = Number(x.toPrecision(p));
    if (Math.fround(s) === x) return String(s);
  }
  return String(Number(x.toPrecision(9)));
}

const phText = (p: Phys, single: boolean) => (typeof p === "number" && single ? shortSingle(p) : String(p));

/** Sample `i` of a column as text; empty for an invalid one. */
export function mdfText(c: MdfColumn, i: number): string {
  if (c.invalid?.[i]) return "";
  const t = c.texts?.[i];
  if (t !== undefined) return t;
  const n = c.numbers[i]!;
  return Number.isNaN(n) ? "NaN" : c.single ? shortSingle(n) : String(n);
}
