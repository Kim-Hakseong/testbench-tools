// Microsoft Access database reader (.mdb Jet 3/Jet 4, .accdb ACE). Pure TS, no DOM.
//
// Reads tables, saved queries and links. Never writes. Everything is read
// through MdbSource in pages, so a caller can hand over a File without loading
// it whole. Every read is bounds checked: a damaged file gives fewer rows or an
// MdbError, never another exception.
//
// Exactness: Currency and Decimal are MdbDecimal (BigInt and a scale), Large
// Number is a bigint. A double is used only where Access itself stores one.
//
// NOT supported (explicit error): .accdb files encrypted with a password.
//
// The page and table layout follows the mdbtools HACKING notes; calculated
// columns and saved queries follow Jackcess (Apache License 2.0). See
// THIRD-PARTY-NOTICES.md.

import { queryToSql, type MdbQueryPart } from "./mdbquery";

// ---------------------------------------------------------------------------
// Errors and notes. `template` keeps {placeholders} so that a page can translate it.

export type MdbErrorCode =
  | "not-a-database" | "truncated" | "encrypted" | "unsupported-version" | "no-catalog";

type Params = Record<string, string | number>;

export function fillTemplate(template: string, params: Params): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) => (key in params ? String(params[key]) : all));
}

export class MdbError extends Error {
  readonly code: MdbErrorCode;
  readonly template: string;
  readonly params: Params;
  constructor(code: MdbErrorCode, template: string, params: Params = {}) {
    super(fillTemplate(template, params));
    this.name = "MdbError";
    this.code = code;
    this.template = template;
    this.params = params;
  }
}

export interface MdbWarning {
  code: "cut-short" | "cut-rows" | "damaged-table" | "links" | "password" | "codepage";
  template: string;
  params: Params;
}

// ---------------------------------------------------------------------------
// Bytes

/** Where the bytes come from. `read` may return fewer bytes than asked for at the end. */
export interface MdbSource {
  readonly size: number;
  read(at: number, length: number): Uint8Array;
}

const NONE = new Uint8Array(0);

const u8 = (b: Uint8Array, at: number): number => b[at] ?? 0;
const u16 = (b: Uint8Array, at: number): number => u8(b, at) | (u8(b, at + 1) << 8);
const u24 = (b: Uint8Array, at: number): number => u16(b, at) | (u8(b, at + 2) << 16);
const u32 = (b: Uint8Array, at: number): number => (u16(b, at) | (u16(b, at + 2) << 16)) >>> 0;
const u64 = (b: Uint8Array, at: number): bigint => (BigInt(u32(b, at + 4)) << 32n) | BigInt(u32(b, at));

function slice(b: Uint8Array, from: number, length: number): Uint8Array {
  const lower = Math.max(0, Math.min(from, b.length));
  return b.subarray(lower, Math.max(lower, Math.min(from + Math.max(0, length), b.length)));
}

const scratch = new DataView(new ArrayBuffer(8));
function f64(b: Uint8Array, at: number): number {
  for (let i = 0; i < 8; i++) scratch.setUint8(i, u8(b, at + i));
  return scratch.getFloat64(0, true);
}
function f32(b: Uint8Array, at: number): number {
  scratch.setUint32(0, u32(b, at), true);
  return scratch.getFloat32(0, true);
}

function concat(parts: Uint8Array[], length: number): Uint8Array {
  const out = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    out.set(p.subarray(0, length - at), at);
    at += Math.min(p.length, length - at);
  }
  return out;
}

function rc4(key: number[], input: Uint8Array): Uint8Array {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  for (let i = 0, j = 0; i < 256; i++) {
    const v = s[i]!;
    j = (j + v + key[i % key.length]!) & 0xff;
    s[i] = s[j]!;
    s[j] = v;
  }
  const out = new Uint8Array(input.length);
  for (let n = 0, a = 0, b = 0; n < input.length; n++) {
    a = (a + 1) & 0xff;
    const v = s[a]!;
    b = (b + v) & 0xff;
    s[a] = s[b]!;
    s[b] = v;
    out[n] = input[n]! ^ s[(s[a]! + v) & 0xff]!;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pages

const DELETED = 0x8000;
const OVERFLOW = 0x4000;

function formatName(version: number): string {
  if (version === 0) return "Access 97";
  if (version === 1) return "Access 2000–2003";
  if (version === 2) return "Access 2007";
  if (version === 3 || version === 4) return "Access 2010–2013";
  if (version === 5) return "Access 2016–2019";
  return "Access 2019 or later";
}

class JetFile {
  readonly version: number;
  readonly jet3: boolean;
  readonly pageSize: number;
  readonly pageCount: number;
  /** Pages the file holds in full. A copy that was cut short can end inside a page. */
  readonly fullPages: number;
  readonly codepage: number;
  readonly hasPassword: boolean;
  /** Long values that a damaged file no longer holds. */
  unreadable = 0;
  /** True when a table definition goes on past the end of the file. */
  isCut = false;
  private readonly source: MdbSource;
  private readonly key: number;
  private readonly cache = new Map<number, Uint8Array>();
  private owners: Map<number, number[]> | null = null;

  constructor(source: MdbSource) {
    this.source = source;
    const start = source.read(0, 0x20);
    const magic = String.fromCharCode(...slice(start, 4, 15));
    if (start.length < 0x20 || u32(start, 0) !== 0x100 || (magic !== "Standard Jet DB" && magic !== "Standard ACE DB")) {
      throw new MdbError("not-a-database", "This is not a Microsoft Access database. The file does not start with an Access header.");
    }
    this.version = u8(start, 0x14);
    if (this.version > 0x10) {
      throw new MdbError("unsupported-version", "This database was made by a version of Access this page does not know (format {n}).", { n: this.version });
    }
    this.jet3 = this.version === 0;
    this.pageSize = this.jet3 ? 2048 : 4096;
    if (source.size < this.pageSize * 3) {
      throw new MdbError("truncated", "This file is cut short. The database header or catalog is missing, so the copy or download is probably incomplete.");
    }
    this.pageCount = Math.ceil(source.size / this.pageSize);
    this.fullPages = Math.floor(source.size / this.pageSize);

    // The header itself is RC4 coded with a fixed key.
    const h = new Uint8Array(source.read(0, this.pageSize)); // a copy: the caller's bytes stay as they are
    const coded = h.subarray(0x18, 0x18 + (this.jet3 ? 126 : 128));
    coded.set(rc4([0xc7, 0xda, 0x39, 0x6b], coded));
    this.codepage = u16(h, 0x3c);
    this.key = u32(h, 0x3e);
    if (this.version > 1) {
      // From Access 2007 a password means real encryption, described on this page.
      if (this.key !== 0 || u16(h, 0x299) !== 0) {
        throw new MdbError("encrypted", "This database is encrypted with a password. Remove the password in Microsoft Access, then open the file again.");
      }
      this.hasPassword = false;
    } else {
      this.hasPassword = passwordIsSet(h, this.jet3);
    }
  }

  /** A page, or an empty one when the file ends before it. */
  page(number: number): Uint8Array {
    if (!(number > 0 && number < this.pageCount)) return NONE;
    const hit = this.cache.get(number);
    if (hit) return hit;
    let page = this.source.read(number * this.pageSize, this.pageSize);
    if (this.key !== 0) {
      const k = this.key ^ number;
      page = rc4([k & 0xff, (k >>> 8) & 0xff, (k >>> 16) & 0xff, k >>> 24], page);
    }
    this.cache.set(number, page);
    if (this.cache.size > 512) this.cache.delete(this.cache.keys().next().value!);
    return page;
  }

  /** Calls `visit` for each row slot of a data page, until it returns true. */
  private slots(page: Uint8Array, visit: (row: number, flags: number, start: number, length: number) => boolean | void): void {
    const countAt = this.jet3 ? 8 : 12;
    const count = Math.min(u16(page, countAt), (this.pageSize - countAt - 2) >> 1);
    let end = this.pageSize;
    for (let i = 0; i < count; i++) {
      const raw = u16(page, countAt + 2 + i * 2);
      const start = raw & 0x1fff;
      const length = start <= end ? end - start : 0;
      if (visit(i, raw & 0xc000, start, length)) return;
      if (start <= end) end = start;
    }
  }

  private slot(page: number, row: number): { flags: number; bytes: Uint8Array } | null {
    const p = this.page(page);
    if (u8(p, 0) !== 1) return null;
    let found: { flags: number; bytes: Uint8Array } | null = null;
    this.slots(p, (i, flags, start, length) => {
      if (i !== row) return false;
      found = { flags, bytes: slice(p, start, length) };
      return true;
    });
    return found;
  }

  /** Rows of a page that belong to a table and are not deleted. */
  liveRows(page: number, owner: number, out: number[]): void {
    const p = this.page(page);
    if (u8(p, 0) !== 1 || u32(p, 4) !== owner) return;
    this.slots(p, (i, flags, _start, length) => {
      if ((flags & DELETED) === 0 && length > 0) out.push(rowId(page, i));
    });
  }

  /** Follows overflow pointers to where the row's bytes really are. */
  rowBytes(page: number, row: number): Uint8Array | null {
    for (let i = 0; i < 8; i++) {
      const s = this.slot(page, row);
      if (!s) return null;
      if ((s.flags & OVERFLOW) === 0) return s.bytes;
      if (s.bytes.length < 4) return null;
      row = u8(s.bytes, 0);
      page = u24(s.bytes, 1);
    }
    return null;
  }

  /** Page numbers listed by a usage map, and how many of them the file ends before. */
  usedPages(mapPage: number, mapRow: number): { pages: number[]; lost: number } {
    const pages: number[] = [];
    let lost = mapPage >= this.fullPages ? 1 : 0;
    const map = this.slot(mapPage, mapRow)?.bytes;
    if (!map || map.length <= 5) return { pages, lost };
    const bits = (d: Uint8Array, from: number, base: number) => {
      for (let i = from; i < d.length; i++) {
        const byte = d[i]!;
        if (byte === 0) continue;
        for (let b = 0; b < 8; b++) {
          const n = base + (i - from) * 8 + b;
          if ((byte & (1 << b)) === 0 || n === 0) continue;
          if (n < this.pageCount) pages.push(n);
          if (n >= this.fullPages) lost++;
        }
      }
    };
    if (u8(map, 0) === 0) {
      bits(map, 5, u32(map, 1));
    } else {
      const perPage = (this.pageSize - 4) * 8;
      for (let i = 0; i < Math.floor((map.length - 1) / 4); i++) {
        const number = u32(map, 1 + i * 4);
        if (number === 0) continue;
        if (number >= this.fullPages) lost++;
        const p = this.page(number);
        if (u8(p, 0) === 5) bits(p, 4, i * perPage);
      }
    }
    return { pages, lost };
  }

  /** Every data page that names `owner` as its table, found by looking at the whole file once. */
  ownedPages(owner: number): number[] {
    if (!this.owners) {
      this.owners = new Map();
      for (let n = 1; n < this.pageCount; n++) {
        const p = this.page(n);
        if (u8(p, 0) !== 1) continue;
        const key = u32(p, 4);
        const list = this.owners.get(key);
        if (list) list.push(n);
        else this.owners.set(key, [n]);
      }
    }
    return this.owners.get(owner) ?? [];
  }

  /** Memo and OLE data: inline, on one other page, or chained over several. */
  longValue(field: Uint8Array): Uint8Array | null {
    if (field.length === 0) return NONE;
    const value = field.length < 12 ? null : this.readLongValue(field);
    if (!value) this.unreadable++;
    return value;
  }

  private readLongValue(field: Uint8Array): Uint8Array | null {
    const word = u32(field, 0);
    const length = word & 0x3fffffff;
    if (word & 0x80000000) return slice(field, 12, length);
    let row = u8(field, 4);
    let page = u24(field, 5);
    if (word & 0x40000000) {
      const s = this.slot(page, row);
      return s && slice(s.bytes, 0, length);
    }
    const parts: Uint8Array[] = [];
    const seen = new Set<number>();
    let got = 0;
    while (page !== 0 && got < length) {
      const at = rowId(page, row);
      const part = seen.has(at) ? undefined : this.slot(page, row)?.bytes;
      if (!part || part.length < 4) return null;
      seen.add(at);
      parts.push(part.subarray(4));
      got += part.length - 4;
      row = u8(part, 0);
      page = u24(part, 1);
    }
    return got >= length ? concat(parts, length) : null;
  }
}

function passwordIsSet(h: Uint8Array, jet3: boolean): boolean {
  if (jet3) return slice(h, 0x42, 20).some((b) => b !== 0);
  // Jet 4 masks the password with the creation date at 0x72.
  const days = f64(h, 0x72);
  if (!Number.isFinite(days) || Math.abs(days) >= 1e9) return false;
  const mask = Math.trunc(days);
  for (let i = 0; i < 20; i++) {
    if ((u16(h, 0x42 + i * 2) ^ ((mask >>> ((i % 2) * 16)) & 0xffff)) !== 0) return true;
  }
  return false;
}

// A row's address as one number. A page has at most 2,041 slots.
const rowId = (page: number, row: number): number => page * 2048 + row;

// ---------------------------------------------------------------------------
// Text

/** WHATWG encoding labels for the Windows code pages Access databases use. */
const CODEPAGES: Record<number, string> = {
  0: "windows-1252", 874: "windows-874", 932: "shift_jis", 936: "gbk", 949: "euc-kr", 950: "big5",
  1250: "windows-1250", 1251: "windows-1251", 1252: "windows-1252", 1253: "windows-1253", 1254: "windows-1254",
  1255: "windows-1255", 1256: "windows-1256", 1257: "windows-1257", 1258: "windows-1258",
  10000: "macintosh", 65001: "utf-8",
};

class JetText {
  /** False when there is no converter for the database's code page. */
  readonly isExact: boolean;
  private readonly narrow: TextDecoder | null;
  private readonly wide = new TextDecoder("utf-16le", { ignoreBOM: true });

  constructor(jet3: boolean, codepage: number) {
    const label = CODEPAGES[codepage];
    this.isExact = !jet3 || label !== undefined;
    this.narrow = jet3 ? new TextDecoder(label ?? "windows-1252", { ignoreBOM: true }) : null;
  }

  /** Jet 3: the code page. Later: UTF-16, or after an FF FE mark, runs of one byte per character switched by a zero. */
  decode(b: Uint8Array): string {
    if (this.narrow) return this.narrow.decode(b);
    if (!(b.length >= 2 && b[0] === 0xff && b[1] === 0xfe)) return this.wide.decode(b.subarray(0, b.length & ~1));
    const out = new Uint8Array(b.length * 2);
    let n = 0;
    let compressed = true;
    for (let i = 2; i < b.length; ) {
      const byte = b[i]!;
      if (byte === 0) {
        compressed = !compressed;
        i += 1;
      } else if (compressed) {
        out[n] = byte;
        n += 2;
        i += 1;
      } else if (i + 1 < b.length) {
        out[n] = byte;
        out[n + 1] = b[i + 1]!;
        n += 2;
        i += 2;
      } else {
        i += 1;
      }
    }
    return this.wide.decode(out.subarray(0, n));
  }
}

// ---------------------------------------------------------------------------
// Values

/** A decimal number kept as Access stores it: a whole number and a scale. */
export class MdbDecimal {
  readonly unscaled: bigint;
  readonly scale: number;
  constructor(unscaled: bigint, scale: number) {
    this.unscaled = unscaled;
    this.scale = scale;
  }
  /** Every digit, without trailing zeros after the point. */
  toString(): string {
    const negative = this.unscaled < 0n;
    let s = String(negative ? -this.unscaled : this.unscaled);
    if (this.scale > 0) {
      s = s.padStart(this.scale + 1, "0");
      s = `${s.slice(0, -this.scale)}.${s.slice(-this.scale)}`.replace(/\.?0+$/, "");
    }
    return negative ? `-${s}` : s;
  }
  compare(other: MdbDecimal): number {
    const scale = Math.max(this.scale, other.scale);
    const a = this.unscaled * 10n ** BigInt(scale - this.scale);
    const b = other.unscaled * 10n ** BigInt(scale - other.scale);
    return a < b ? -1 : a > b ? 1 : 0;
  }
  static parse(text: string): MdbDecimal | null {
    const m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(text.trim());
    if (!m || !(m[2] || m[3]) || text.length > 100) return null;
    const value = BigInt((m[2] ?? "") + (m[3] ?? ""));
    return new MdbDecimal(m[1] === "-" ? -value : value, (m[3] ?? "").length);
  }
}

/** A date and time as the wall clock showed it; Access stores no time zone. */
export class MdbDate {
  /** Milliseconds since 1970-01-01 00:00 on the same wall clock. */
  readonly ms: number;
  /** 100 ns steps below the millisecond, 0 to 9999. Only Date/Time Extended has them. */
  readonly ticks: number;
  /** A time of day without a date. Access stores it on its day zero, 1899-12-30, and shows the time alone. */
  readonly isTimeOnly: boolean;
  constructor(ms: number, ticks = 0, isTimeOnly = false) {
    this.ms = ms;
    this.ticks = ticks;
    this.isTimeOnly = isTimeOnly;
  }
  /** `2019-01-31`, with the time added when it is not midnight, or only `16:10:00`. */
  toString(): string {
    if (this.isTimeOnly) return this.full().slice(11).replace(/\.000$/, "");
    if (this.ticks === 0 && this.ms % 86_400_000 === 0) return this.full().slice(0, -13);
    return this.ticks === 0 ? this.full().replace(/\.000$/, "") : this.full();
  }
  /** Date and time to the last digit, whatever they are: `2019-01-31 00:00:00.000`. */
  full(): string {
    const d = new Date(this.ms);
    const two = (n: number) => String(n).padStart(2, "0");
    const year = d.getUTCFullYear();
    const date = `${year < 0 ? "-" : ""}${String(Math.abs(year)).padStart(4, "0")}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
    const time = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}.${String(d.getUTCMilliseconds()).padStart(3, "0")}`;
    return `${date} ${time}${this.ticks === 0 ? "" : String(this.ticks).padStart(4, "0")}`;
  }
}

export type MdbCell = null | boolean | number | bigint | string | MdbDecimal | MdbDate | Uint8Array;

/** Binary data longer than this is described, not written out. */
export const BLOB_LIMIT = 64 * 1024;

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).toUpperCase().padStart(2, "0"));

/** A cell as text: the form used for CSV, filters and the clipboard. */
export function mdbText(v: MdbCell): string {
  if (v === null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "1" : "0";
  if (v instanceof Uint8Array) {
    return v.length > BLOB_LIMIT ? `<BLOB ${v.length} bytes>` : `X'${Array.from(v, (b) => HEX[b]!).join("")}'`;
  }
  return String(v);
}

/** The shortest decimal that is this single, so that 0.1 does not read 0.10000000149011612. */
function single(f: number): number {
  if (!Number.isFinite(f) || (Number.isInteger(f) && Math.abs(f) < 1 << 24)) return f;
  for (let digits = Math.abs(f) < 1.2e-38 ? 1 : 6; digits < 9; digits++) {
    const n = Number(f.toPrecision(digits));
    if (Math.fround(n) === f) return n;
  }
  return Number(f.toPrecision(9));
}

const T = {
  bool: 1, byte: 2, int16: 3, int32: 4, money: 5, float: 6, double: 7, date: 8, binary: 9, text: 10,
  ole: 11, memo: 12, guid: 15, numeric: 16, complex: 18, int64: 19, dateTime2: 20,
} as const;

const TYPE_NAMES: Record<number, string> = {
  1: "Yes/No", 2: "Byte", 3: "Integer", 4: "Long Integer", 5: "Currency", 6: "Single", 7: "Double", 8: "Date/Time",
  9: "Binary", 10: "Short Text", 11: "OLE Object", 12: "Long Text", 15: "Replication ID", 16: "Decimal",
  18: "Attachment or multiple values", 19: "Large Number", 20: "Date/Time Extended",
};

function decodeCell(raw: Uint8Array, c: JetColumn, text: JetText, long: (b: Uint8Array) => Uint8Array | null): MdbCell {
  const has = (n: number) => raw.length >= n;
  switch (c.type) {
    case T.bool: return u8(raw, 0) !== 0;
    case T.byte: return has(1) ? u8(raw, 0) : null;
    case T.int16: return has(2) ? (u16(raw, 0) << 16) >> 16 : null;
    case T.int32:
    case T.complex: return has(4) ? u32(raw, 0) | 0 : null;
    case T.int64: return has(8) ? BigInt.asIntN(64, u64(raw, 0)) : null;
    case T.money: return has(8) ? new MdbDecimal(BigInt.asIntN(64, u64(raw, 0)), 4) : null;
    case T.float: return has(4) ? single(f32(raw, 0)) : null;
    case T.double: return has(8) ? f64(raw, 0) : null;
    case T.date: return has(8) ? dateFromDays(f64(raw, 0)) : null;
    case T.text: {
      const s = text.decode(raw);
      return c.isFixed ? s.replace(/ +$/, "") : s;
    }
    case T.memo: {
      const bytes = long(raw);
      return bytes && text.decode(bytes);
    }
    case T.ole: return long(raw);
    case T.guid: return has(16) ? guid(raw) : null;
    case T.numeric: return has(17) ? decimalFromWords([1, 5, 9, 13].map((at) => u32(raw, at)), u8(raw, 0) !== 0, c.scale) : null;
    case T.dateTime2: return extendedDate(raw);
    default: return raw;
  }
}

/** Four 32-bit words, most significant first. */
function decimalFromWords(words: number[], negative: boolean, scale: number): MdbDecimal {
  const value = words.reduce((sum, w) => (sum << 32n) | BigInt(w), 0n);
  return new MdbDecimal(negative ? -value : value, scale);
}

/** A calculated decimal: length, scale, sign, then little-endian 8-byte groups, most significant first. */
function calculatedDecimal(raw: Uint8Array): MdbDecimal {
  const stated = u16(raw, 0) > 0 ? u16(raw, 0) - 2 : raw.length - 4;
  const length = Math.min(Math.floor(Math.max(0, stated + 3) / 4) * 4, 16);
  const words: number[] = [];
  let at = 4;
  if (length % 8 !== 0) {
    words.push(u32(raw, at));
    at += 4;
  }
  while (words.length * 4 < length) {
    words.push(u32(raw, at + 4), u32(raw, at));
    at += 8;
  }
  return decimalFromWords(words, u8(raw, 3) !== 0, u8(raw, 2));
}

function guid(d: Uint8Array): string {
  const hex = (...order: number[]) => order.map((i) => HEX[u8(d, i)]!).join("");
  return `{${hex(3, 2, 1, 0)}-${hex(5, 4)}-${hex(7, 6)}-${hex(8, 9)}-${hex(10, 11, 12, 13, 14, 15)}}`;
}

/** Days since 1899-12-30. Before that day the time of day still counts forward. */
export function dateFromDays(days: number): MdbDate | null {
  if (!Number.isFinite(days) || Math.abs(days) >= 3_000_000) return null;
  const whole = Math.trunc(days);
  const time = Math.round(Math.abs(days - whole) * 86_400_000);
  return new MdbDate(whole * 86_400_000 + time - 2_209_161_600_000, 0, whole === 0 && time < 86_400_000);
}

/** "days:100ns units:digits" in ASCII, days counted from 0001-01-01. */
function extendedDate(raw: Uint8Array): MdbDate | null {
  const end = raw.indexOf(0);
  const m = /^(\d{1,19}):(\d{1,19})(?::|$)/.exec(String.fromCharCode(...slice(raw, 0, Math.min(64, end < 0 ? raw.length : end))));
  if (!m) return null;
  const days = Number(m[1]);
  const units = Number(m[2]);
  if (days > 4_000_000 || units >= 864_000_000_000) return null;
  return new MdbDate((days - 719_162) * 86_400_000 + Math.floor(units / 10_000), units % 10_000);
}

// ---------------------------------------------------------------------------
// Object properties (MSysObjects.LvProp): descriptions, and the real type of calculated columns

/** Object or column name -> property name -> raw value bytes. The table's own are under "". */
function readProperties(blob: Uint8Array, text: JetText): Map<string, Map<string, Uint8Array>> {
  const out = new Map<string, Map<string, Uint8Array>>();
  const mark = u32(blob, 0);
  if (mark !== 0x0032524d && mark !== 0x00444b4b) return out; // "MR2\0", "KKD\0"
  const names: string[] = [];
  let at = 4;
  while (at + 6 <= blob.length) {
    const length = u32(blob, at);
    if (length < 6 || at + length > blob.length) return out;
    const kind = u16(blob, at + 4);
    const end = at + length;
    let p = at + 6;
    if (kind === 0x80) {
      while (p + 2 <= end) {
        const n = u16(blob, p);
        names.push(text.decode(slice(blob, p + 2, n)));
        p += 2 + n;
      }
    } else if (p + 4 <= end) {
      const nameLength = u32(blob, p);
      const owner = kind !== 0 && nameLength > 6 ? text.decode(slice(blob, p + 6, u16(blob, p + 4))) : "";
      p += Math.max(4, nameLength);
      while (p + 8 <= end) {
        const n = u16(blob, p);
        if (n < 8) break;
        const name = names[u16(blob, p + 4)];
        if (name !== undefined) {
          let set = out.get(owner);
          if (!set) out.set(owner, (set = new Map()));
          set.set(name, slice(blob, p + 8, u16(blob, p + 6)));
        }
        p += n;
      }
    }
    at = end;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tables

interface JetColumn {
  name: string;
  type: number;
  readonly number: number;
  readonly variableIndex: number;
  readonly fixedOffset: number;
  readonly length: number;
  readonly scale: number;
  readonly isFixed: boolean;
  readonly isAutoNumber: boolean;
  readonly isCalculated: boolean;
  /** The key into MSysComplexColumns for attachment and multi-value columns. */
  readonly complexId: number;
  note: string;
}

/** A row's fields, located once and read as asked for. */
interface JetRecord {
  readonly bytes: Uint8Array;
  readonly columnCount: number;
  readonly maskStart: number;
  readonly offsets: number[];
}

class JetTable {
  columns: JetColumn[] = [];
  readonly primaryKey = new Set<number>();
  private statedRowCount = 0;
  private mapPage = 0;
  private mapRow = 0;
  private hasVariable = false;
  private cachedRows: number[] | null = null;
  /** Usage maps of the pages with long texts and pictures. */
  private readonly longMaps: { page: number; row: number }[] = [];

  private constructor(readonly file: JetFile, readonly text: JetText, private readonly definitionPage: number) {}

  static read(file: JetFile, text: JetText, page: number): JetTable | null {
    const t = new JetTable(file, text, page);
    return t.parse() ? t : null;
  }

  private parse(): boolean {
    // A definition can span pages; the pages after the first continue at byte 8.
    const { file, text } = this;
    const first = file.page(this.definitionPage);
    if (u8(first, 0) !== 2) return false;
    const parts = [first];
    const seen = new Set([this.definitionPage]);
    for (let next = u32(first, 4); next !== 0 && !seen.has(next); ) {
      seen.add(next);
      if (next >= file.fullPages) file.isCut = true;
      const p = file.page(next);
      if (u8(p, 0) !== 2) break;
      parts.push(p.subarray(8));
      next = u32(p, 4);
    }
    const d = parts.length === 1 ? first : concat(parts, parts.reduce((n, p) => n + p.length, 0));

    const { jet3 } = file;
    this.statedRowCount = u32(d, jet3 ? 12 : 16);
    const columnCount = u16(d, jet3 ? 25 : 45);
    const indexCount = u32(d, jet3 ? 27 : 47);
    const realIndexCount = u32(d, jet3 ? 31 : 51);
    this.mapRow = u8(d, jet3 ? 35 : 55);
    this.mapPage = u24(d, jet3 ? 36 : 56);
    if (columnCount > 1024 || realIndexCount > 4096 || indexCount > 4096) return false;

    let at = (jet3 ? 43 : 63) + realIndexCount * (jet3 ? 8 : 12);
    const entry = jet3 ? 18 : 25;
    if (at + columnCount * entry > d.length) return false;
    const columns: JetColumn[] = [];
    for (let i = 0; i < columnCount; i++) {
      const c = at + i * entry;
      const type = u8(d, c);
      const flags = u8(d, c + (jet3 ? 13 : 15));
      columns.push({
        name: "",
        type,
        number: u16(d, c + (jet3 ? 1 : 5)),
        variableIndex: u16(d, c + (jet3 ? 3 : 7)),
        fixedOffset: u16(d, c + (jet3 ? 14 : 21)),
        length: u16(d, c + (jet3 ? 16 : 23)),
        scale: type === T.numeric ? u8(d, c + (jet3 ? 10 : 12)) : 0,
        isFixed: (flags & 0x01) !== 0,
        // Access 97 sets 0x40 on columns of any type; it means "new GUID" on a GUID column only.
        isAutoNumber: (type === T.int32 && (flags & 0x04) !== 0) || (type === T.guid && (flags & 0x40) !== 0),
        isCalculated: !jet3 && (u8(d, c + 16) & 0xc0) !== 0,
        complexId: jet3 ? 0 : u32(d, c + 11),
        note: "",
      });
    }
    at += columnCount * entry;
    for (const c of columns) {
      const length = jet3 ? u8(d, at) : u16(d, at);
      at += jet3 ? 1 : 2;
      if (at + length > d.length) return false;
      c.name = text.decode(slice(d, at, length));
      at += length;
    }
    this.readPrimaryKey(d, at, realIndexCount, indexCount);
    this.readLongMaps(d, at, realIndexCount, indexCount);
    // In the order of the definition, which is the order Access shows. A column that was
    // inserted or moved keeps its old number, so the numbers do not give the order.
    this.columns = columns;
    this.hasVariable = columns.some((c) => !c.isFixed);
    return true;
  }

  applyProperties(blob: Uint8Array): void {
    const properties = readProperties(blob, this.text);
    for (const c of this.columns) {
      const own = properties.get(c.name);
      const note = own?.get("Description");
      if (note) c.note = this.text.decode(note);
      // A calculated column is stored under a stand-in type; its real one is a property.
      const result = own?.get("ResultType");
      if (c.isCalculated && result && result.length > 0) c.type = result[0]!;
    }
  }

  private readPrimaryKey(d: Uint8Array, start: number, realIndexCount: number, indexCount: number): void {
    const { jet3 } = this.file;
    const real = jet3 ? 39 : 52;
    const logical = jet3 ? 20 : 28;
    const skip = jet3 ? 0 : 4;
    const logicalStart = start + realIndexCount * real;
    if (logicalStart + indexCount * logical > d.length) return;
    for (let i = 0; i < indexCount; i++) {
      const entry = logicalStart + i * logical + skip;
      if (u8(d, entry + 19) !== 1) continue;
      const number = u32(d, entry + 4);
      if (number >= realIndexCount) return;
      for (let k = 0; k < 10; k++) {
        const column = u16(d, start + number * real + skip + k * 3);
        if (column !== 0xffff) this.primaryKey.add(column);
      }
      return;
    }
  }

  /** After the index names: a column, then the maps of the pages its long values own and have room on. */
  private readLongMaps(d: Uint8Array, start: number, realIndexCount: number, indexCount: number): void {
    const { jet3 } = this.file;
    let at = start + realIndexCount * (jet3 ? 39 : 52) + indexCount * (jet3 ? 20 : 28);
    for (let i = 0; i < indexCount; i++) at += jet3 ? 1 + u8(d, at) : 2 + u16(d, at);
    for (; at + 10 <= d.length && u16(d, at) !== 0xffff; at += 10) {
      this.longMaps.push({ row: u8(d, at + 2), page: u24(d, at + 3) });
    }
  }

  /** What the file ends before: pages with rows, and pages with long texts and pictures. */
  get lost(): { rows: number; long: number } {
    const count = (page: number, row: number) => this.file.usedPages(page, row).lost;
    return { rows: count(this.mapPage, this.mapRow), long: this.longMaps.reduce((n, m) => n + count(m.page, m.row), 0) };
  }

  /** The number of rows Access noted down. Often right, but not kept up exactly. */
  get statedRows(): number {
    return this.statedRowCount;
  }

  /** Every live row in page order. Reads page headers only, not the rows. */
  get rows(): number[] {
    if (this.cachedRows) return this.cachedRows;
    let found = this.collect(this.file.usedPages(this.mapPage, this.mapRow).pages);
    // The map is an index of the data, not the data. If rows are missing, look at every page.
    if (found.length < this.statedRowCount) {
      const all = this.collect(this.file.ownedPages(this.definitionPage));
      if (all.length > found.length) found = all;
    }
    this.cachedRows = found;
    return found;
  }

  private collect(pages: number[]): number[] {
    const out: number[] = [];
    for (const page of pages) this.file.liveRows(page, this.definitionPage, out);
    return out;
  }

  record(id: number): JetRecord | null {
    const b = this.file.rowBytes(Math.floor(id / 2048), id % 2048);
    if (!b || b.length < 3) return null;
    const { jet3 } = this.file;
    const count = jet3 ? u8(b, 0) : u16(b, 0);
    const mask = (count + 7) >> 3;
    const end = b.length - 1;
    if (count === 0 || mask >= b.length) return null;
    const offsets: number[] = [];
    if (this.hasVariable && jet3) {
      // One-byte offsets, with a jump table that says from which column on 256 is added.
      const variable = u8(b, end - mask);
      let jumps = Math.floor(end / 256);
      const table = end - mask - jumps - 1;
      if (Math.trunc((table - variable) / 256) < jumps) jumps -= 1;
      let used = 0;
      for (let i = 0; i <= variable; i++) {
        while (used < jumps && i === u8(b, end - mask - used - 1)) used += 1;
        offsets.push(u8(b, table - i) + used * 256);
      }
    } else if (this.hasVariable) {
      const variable = u16(b, end - mask - 1);
      if (variable * 2 >= b.length) return null;
      for (let i = 0; i <= variable; i++) offsets.push(u16(b, end - mask - 3 - i * 2));
    }
    return { bytes: b, columnCount: count, maskStart: b.length - mask, offsets };
  }

  private isSet(c: JetColumn, r: JetRecord): boolean {
    return c.number < r.columnCount && (u8(r.bytes, r.maskStart + (c.number >> 3)) & (1 << (c.number % 8))) !== 0;
  }

  /** The stored bytes of a field, or null when it is empty. */
  field(c: JetColumn, r: JetRecord): Uint8Array | null {
    if (!this.isSet(c, r)) return null;
    if (c.isFixed) return slice(r.bytes, (this.file.jet3 ? 1 : 2) + c.fixedOffset, c.length);
    const start = r.offsets[c.variableIndex];
    const end = r.offsets[c.variableIndex + 1];
    if (start === undefined || end === undefined || start > end || end > r.bytes.length) return null;
    return slice(r.bytes, start, end - start);
  }

  cell(c: JetColumn, r: JetRecord): MdbCell {
    if (c.type === T.bool && !c.isCalculated) return this.isSet(c, r);
    let raw = this.field(c, r);
    if (!raw) return null;
    if (!c.isCalculated) return decodeCell(raw, c, this.text, (b) => this.file.longValue(b));
    // Calculated values carry a 23-byte wrapper: a length at 16 and the data at 20.
    if (c.type === T.memo || c.type === T.ole) raw = this.file.longValue(raw) ?? NONE;
    if (raw.length <= 20) return null;
    raw = slice(raw, 20, u32(raw, 16));
    return c.type === T.numeric ? calculatedDecimal(raw) : decodeCell(raw, c, this.text, (b) => b);
  }

  /** Reads whole-number and text columns of the system tables by name. */
  fields(r: JetRecord): { int(name: string): number; text(name: string): string | null; raw(name: string): Uint8Array | null } {
    const find = (name: string) => this.columns.find((c) => c.name === name);
    const cell = (name: string): MdbCell => {
      const c = find(name);
      return c ? this.cell(c, r) : null;
    };
    return {
      int: (name) => {
        const v = cell(name);
        return typeof v === "number" && Number.isInteger(v) ? v : 0;
      },
      text: (name) => {
        const v = cell(name);
        return typeof v === "string" ? v : null;
      },
      raw: (name) => {
        const c = find(name);
        return c ? this.field(c, r) : null;
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Sorting and filtering

export interface MdbSort {
  column: number;
  descending: boolean;
}

export type MdbFilterOp = "contains" | "equals" | "not-equals" | "greater" | "less" | "empty" | "not-empty";

export interface MdbFilter {
  /** Column position, or -1 for any column. */
  column: number;
  op: MdbFilterOp;
  value: string;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "accent" });

const asDecimal = (v: MdbDecimal | bigint): MdbDecimal => (typeof v === "bigint" ? new MdbDecimal(v, 0) : v);

/** Order of two cells of one column. Empty cells come first. */
export function compareCells(a: MdbCell, b: MdbCell): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? -1 : 1;
  if (typeof a === "string" && typeof b === "string") return collator.compare(a, b);
  if (a instanceof MdbDecimal && b instanceof MdbDecimal) {
    return a.scale !== b.scale ? a.compare(b) : a.unscaled < b.unscaled ? -1 : a.unscaled > b.unscaled ? 1 : 0;
  }
  if (a instanceof MdbDate && b instanceof MdbDate) return a.ms - b.ms || a.ticks - b.ticks;
  if (a instanceof Uint8Array && b instanceof Uint8Array) return a.length - b.length;
  const x = Number(a);
  const y = Number(b);
  if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) === Number.isNaN(y) ? 0 : Number.isNaN(x) ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function cellMatches(v: MdbCell, op: MdbFilterOp, needle: string): boolean {
  const isEmpty = v === null || v === "";
  if (op === "empty") return isEmpty;
  if (op === "not-empty") return !isEmpty;
  if (v === null) return false;
  // Pictures and other binary data are shown as a size, so their bytes are not searched.
  if (v instanceof Uint8Array) return op === "not-equals";
  const text = mdbText(v);
  if (op === "contains") {
    return (typeof v === "boolean" ? `${text} ${v ? "yes true" : "no false"}` : text).toLowerCase().includes(needle.toLowerCase());
  }
  let order: number;
  const target = needle.trim();
  if (typeof v === "boolean") {
    const wanted = /^(yes|true)$/i.test(target) ? 1 : /^(no|false)$/i.test(target) ? 0 : target === "" ? NaN : Number(target);
    order = Number(v) - wanted;
  } else if (typeof v === "number" || typeof v === "bigint" || v instanceof MdbDecimal) {
    const exact = typeof v === "number" ? null : MdbDecimal.parse(target);
    order = exact ? asDecimal(v as bigint | MdbDecimal).compare(exact) : Number(String(v)) - (target === "" ? NaN : Number(target));
  } else if (v instanceof MdbDate) {
    // 2019-01-01 08:30:00 also answers to "2019-01-01" and "2019-01-01 08:30", and a time alone to "8:30".
    const wanted = /^\d{1,2}:\d\d/.test(target) ? `1899-12-30 ${target.padStart(target.indexOf(":") === 1 ? target.length + 1 : 0, "0")}` : target.replace("T", " ");
    const full = v.full();
    const known = wanted.length >= 10 ? full.slice(0, wanted.length) : full;
    order = known < wanted ? -1 : known > wanted ? 1 : 0;
  } else {
    const same = text.toLowerCase() === needle.toLowerCase();
    if (op === "equals") return same;
    if (op === "not-equals") return !same;
    order = collator.compare(text, needle);
  }
  switch (op) {
    case "equals": return order === 0;
    case "not-equals": return order !== 0; // also when the value asked for is not a number
    case "greater": return order > 0;
    default: return order < 0;
  }
}

// ---------------------------------------------------------------------------
// The database

export interface MdbColumn {
  name: string;
  type: string;
  isPrimaryKey: boolean;
  isCalculated: boolean;
  isNumeric: boolean;
  description: string;
}

export interface MdbTable {
  name: string;
  columns: MdbColumn[];
}

export interface MdbQuery {
  name: string;
  /** Null when the kind of query is not one this reader can rebuild. */
  sql: string | null;
}

export interface MdbLink {
  name: string;
  /** The file or data source that holds the rows. User names and passwords are left out. */
  place: string;
  table: string;
}

interface CatalogEntry {
  name: string;
  type: number;
  page: number;
  flags: number;
  database: string;
  foreignName: string;
  connect: string;
  properties: Uint8Array | null;
}

const SYSTEM_FLAGS = 0x80000002 | 0;
const HIDDEN_FLAG = 0x8;
const NUMERIC = new Set<number>([T.byte, T.int16, T.int32, T.money, T.float, T.double, T.numeric, T.int64]);

/** Access keeps the history of an append-only memo in a helper column it never shows. */
const isShown = (c: JetColumn) => !(c.type === T.complex && c.name.startsWith("VersionHistory_"));

export class MdbReader {
  /** Which versions of Access write this format. */
  readonly format: string;
  readonly tables: MdbTable[] = [];
  readonly queries: MdbQuery[] = [];
  readonly links: MdbLink[] = [];
  readonly warnings: MdbWarning[] = [];

  private readonly file: JetFile;
  private readonly text: JetText;
  private readonly jet: { table: JetTable; columns: JetColumn[] }[] = [];
  /** Attachment and multi-value columns: what each key stands for, per column. */
  private readonly complexText = new Map<number, Map<number, string>>();
  private readonly catalog: CatalogEntry[] = [];
  private view: { key: string; rows: number[] } = { key: "", rows: [] };

  private constructor(source: MdbSource) {
    this.file = new JetFile(source);
    this.format = formatName(this.file.version);
    this.text = new JetText(this.file.jet3, this.file.codepage);
    const objects = JetTable.read(this.file, this.text, 2);
    if (objects) this.readCatalog(objects);
    if (!objects || this.catalog.length === 0) {
      throw new MdbError("no-catalog", "The list of tables in this database could not be read. The file may be damaged.");
    }
    if (this.file.version > 1) this.readComplexColumns();
    this.readObjects(objects);
    this.file.unreadable = 0;
  }

  static open(input: Uint8Array | MdbSource): MdbReader {
    return new MdbReader(input instanceof Uint8Array ? { size: input.length, read: (at, n) => slice(input, at, n) } : input);
  }

  /** Long values that could not be read since the database was opened: a sign of damage. */
  get unreadableValues(): number {
    return this.file.unreadable;
  }

  private readCatalog(objects: JetTable): void {
    for (const id of objects.rows) {
      const r = objects.record(id);
      if (!r) continue;
      const f = objects.fields(r);
      const blob = f.raw("LvProp");
      this.catalog.push({
        name: f.text("Name") ?? "", type: f.int("Type"), page: f.int("Id") & 0xffffff, flags: f.int("Flags"),
        database: f.text("Database") ?? "", foreignName: f.text("ForeignName") ?? "", connect: f.text("Connect") ?? "",
        properties: blob && this.file.longValue(blob),
      });
    }
  }

  private systemTable(name: string): JetTable | null {
    const e = this.catalog.find((x) => x.type === 1 && x.name.toLowerCase() === name.toLowerCase());
    return e ? JetTable.read(this.file, this.text, e.page) : null;
  }

  /** `f_<guid>_<column>` tables hold the values of attachment and multi-value columns. */
  private readComplexColumns(): void {
    const index = this.systemTable("MSysComplexColumns");
    for (const id of index?.rows ?? []) {
      const r = index!.record(id);
      if (!r) continue;
      const f = index!.fields(r);
      const key = f.int("ComplexID");
      const flat = JetTable.read(this.file, this.text, f.int("FlatTableID") & 0xffffff);
      if (!flat || this.complexText.has(key)) continue;
      // One column is the key back to the owning row; its name starts with an underscore.
      const owner = flat.columns.find((c) => c.name.startsWith("_") && c.type === T.int32 && !c.isAutoNumber);
      const shown = flat.columns.find((c) => c.name.toLowerCase() === "filename")
        ?? flat.columns.find((c) => c !== owner && !c.name.startsWith("_") && c.type !== T.ole && !c.isAutoNumber);
      if (!owner || !shown) continue;
      const values = new Map<number, string>();
      for (const item of flat.rows) {
        const record = flat.record(item);
        const row = record && flat.cell(owner, record);
        if (!record || typeof row !== "number") continue;
        const one = mdbText(flat.cell(shown, record));
        const before = values.get(row);
        values.set(row, before === undefined ? one : `${before}; ${one}`);
      }
      this.complexText.set(key, values);
    }
  }

  private readObjects(objects: JetTable): void {
    const users = this.catalog
      .filter((e) => (e.flags & SYSTEM_FLAGS) === 0 && !/^(MSys|~|USys)/.test(e.name))
      .sort((a, b) => collatorPlain.compare(a.name, b.name));
    const pages = new Set<number>();
    const cut: MdbWarning[] = [];
    // A table whose definition is past the end of the file, or a list of tables that is.
    let isCut = objects.lost.rows + objects.lost.long > 0 || this.catalog.some((e) => e.type === 1 && e.page >= this.file.fullPages);
    for (const e of users) {
      if (e.type !== 1 || ((e.flags & HIDDEN_FLAG) !== 0 && e.name.startsWith("f_"))) continue;
      const table = JetTable.read(this.file, this.text, e.page);
      if (!table) {
        this.warnings.push({ code: "damaged-table", template: "The table “{name}” could not be read. Its definition is damaged.", params: { name: e.name } });
        continue;
      }
      if (pages.has(e.page)) continue;
      pages.add(e.page);
      if (e.properties) table.applyProperties(e.properties);
      const columns = table.columns.filter(isShown);
      this.jet.push({ table, columns });
      this.tables.push({ name: e.name, columns: describe(columns, table.primaryKey) });
      const { rows, long } = table.lost;
      if (rows + long > 0) isCut = true;
      if (rows > 0 && table.rows.length < table.statedRows) {
        cut.push({ code: "cut-rows", template: "Table “{name}”: only {n} of {total} rows are in this file.", params: { name: e.name, n: table.rows.length, total: table.statedRows } });
      }
    }
    if (isCut || this.file.isCut) {
      this.warnings.unshift({ code: "cut-short", template: "This file is cut short: it ends before all of its data. Tables, rows or long texts may be missing. The copy or download is probably incomplete.", params: {} }, ...cut.slice(0, 10));
      if (cut.length > 10) this.warnings.push({ code: "cut-rows", template: "{n} more tables have fewer rows here than they should.", params: { n: cut.length - 10 } });
    }
    for (const e of users) {
      if (e.type !== 4 && e.type !== 6) continue;
      const place = e.type === 6 ? e.database : e.connect.split(";").filter((s) => !/^(PWD|UID)=/i.test(s)).join(";");
      this.links.push({ name: e.name, place, table: e.foreignName });
    }
    const queries = users.filter((e) => e.type === 5);
    if (queries.length > 0) {
      const parts = this.readQueryParts();
      for (const e of queries) this.queries.push({ name: e.name, sql: queryToSql(parts.get(e.page) ?? [], e.flags) });
    }

    if (this.links.length === 1) {
      this.warnings.push({ code: "links", template: "“{name}” is a linked table. Its rows are in another file, not in this one.", params: { name: this.links[0]!.name } });
    } else if (this.links.length > 1) {
      this.warnings.push({ code: "links", template: "{n} tables are links. Their rows are in other files, not in this one.", params: { n: this.links.length } });
    }
    if (this.file.hasPassword) {
      this.warnings.push({ code: "password", template: "This database has a password set in Access. Its tables are not encrypted, so they can be read.", params: {} });
    }
    if (!this.text.isExact) {
      this.warnings.push({ code: "codepage", template: "Text in this database uses code page {n}, which browsers cannot convert. Letters outside English may be wrong.", params: { n: this.file.codepage } });
    }
  }

  private readQueryParts(): Map<number, MdbQueryPart[]> {
    const out = new Map<number, MdbQueryPart[]>();
    const t = this.systemTable("MSysQueries");
    for (const id of t?.rows ?? []) {
      const r = t!.record(id);
      if (!r) continue;
      const f = t!.fields(r);
      const key = f.int("ObjectId") & 0xffffff;
      const list = out.get(key) ?? [];
      out.set(key, list);
      list.push({
        attribute: f.int("Attribute"), expression: f.text("Expression"), flag: f.int("Flag") & 0xffff, extra: f.int("LvExtra"),
        name1: f.text("Name1"), name2: f.text("Name2"), order: f.raw("Order") ?? NONE,
      });
    }
    return out;
  }

  private at(table: number): { table: JetTable; columns: JetColumn[] } {
    const t = this.jet[table];
    if (!t) throw new RangeError(`no table ${table}`);
    return t;
  }

  private value(c: JetColumn, t: JetTable, r: JetRecord): MdbCell {
    const v = t.cell(c, r);
    return c.type === T.complex && typeof v === "number" ? this.complexText.get(c.complexId)?.get(v) ?? null : v;
  }

  /** Rows of a table, or of what a filter leaves of it. */
  rowCount(table: number, filters: MdbFilter[] = []): number {
    return this.rowIds(table, null, filters).length;
  }

  /** Cells of `limit` rows from `offset`, in stored order unless sorted. */
  rows(table: number, offset: number, limit: number, sort: MdbSort | null = null, filters: MdbFilter[] = []): MdbCell[][] {
    return this.rowIds(table, sort, filters).slice(offset, offset + limit).map((id) => this.cells(table, id));
  }

  /** The same rows one at a time, so that pictures and long texts need not be held together. */
  *each(table: number, sort: MdbSort | null = null, filters: MdbFilter[] = []): Generator<MdbCell[]> {
    for (const id of this.rowIds(table, sort, filters)) yield this.cells(table, id);
  }

  private cells(table: number, id: number): MdbCell[] {
    const { table: t, columns } = this.at(table);
    const r = t.record(id);
    return columns.map((c) => (r ? this.value(c, t, r) : null));
  }

  private rowIds(table: number, sort: MdbSort | null, filters: MdbFilter[]): number[] {
    const { table: t, columns } = this.at(table);
    if (!sort && filters.length === 0) return t.rows;
    const key = JSON.stringify([table, sort, filters]);
    if (this.view.key === key) return this.view.rows;
    let ids = t.rows;
    for (const f of filters) {
      const bytesCount = f.op === "empty" || f.op === "not-empty" || f.op === "not-equals";
      const over = (f.column < 0 ? columns : columns.slice(f.column, f.column + 1)).filter((c) => bytesCount || c.type !== T.ole);
      ids = ids.filter((id) => {
        const r = t.record(id);
        return r !== null && over.some((c) => cellMatches(this.value(c, t, r), f.op, f.value));
      });
    }
    const by = sort && columns[sort.column];
    if (by) {
      const keys = ids.map((id) => {
        const r = t.record(id);
        const v = r && this.value(by, t, r);
        return v instanceof Uint8Array ? v.length : v; // pictures sort by size
      });
      const sign = sort.descending ? -1 : 1;
      ids = Array.from(ids, (_, i) => i).sort((a, b) => sign * compareCells(keys[a]!, keys[b]!)).map((i) => ids[i]!);
    }
    this.view = { key, rows: ids };
    return ids;
  }
}

const collatorPlain = new Intl.Collator(undefined, { sensitivity: "accent" });

function describe(columns: JetColumn[], primaryKey: Set<number>): MdbColumn[] {
  const names = new Set<string>();
  return columns.map((c) => {
    let name = c.name;
    while (names.has(name)) name += " ";
    names.add(name);
    return {
      name,
      type: c.isAutoNumber ? "AutoNumber" : TYPE_NAMES[c.type] ?? `Unknown (${c.type})`,
      isPrimaryKey: primaryKey.has(c.number),
      isCalculated: c.isCalculated,
      isNumeric: NUMERIC.has(c.type),
      description: c.note,
    };
  });
}
