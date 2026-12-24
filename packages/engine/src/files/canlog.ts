// CAN logs: Vector BLF and ASC, PEAK TRC, and candump of can-utils. Pure TS, no DOM.
//
// Reads frames into columns, so that a log of millions of frames fits into
// memory, and writes them as CSV, ASC or candump. With a CAN database (dbc.ts)
// it writes the signals in them. Checked against python-can (see canlog.test.ts).
//
// Only CAN and CAN FD frames are read. A log can also hold LIN, FlexRay and
// Ethernet, markers and bus statistics; those are counted, not shown.

import { decodeFrame, messageFinder, type Dbc, type DbcMessage, type DbcSignal } from "./dbc";
import { InflateError, inflateZlib } from "./inflate";

type Params = Record<string, string | number>;

/** `template` keeps {placeholders} so that a page can translate it. */
export class CanLogError extends Error {
  constructor(readonly template: string, readonly params: Params = {}) {
    super(template.replace(/\{(\w+)\}/g, (all, k: string) => (k in params ? String(params[k]) : all)));
    this.name = "CanLogError";
  }
}

/** Where the bytes come from. `read` may return fewer bytes than asked for at the end. */
export interface CanLogSource {
  readonly size: number;
  read(at: number, length: number): Uint8Array;
}

export const REMOTE = 1, ERROR = 2, FD = 4, BRS = 8, ESI = 16, SENT = 32, EXTENDED = 64;

export interface Frame {
  /** Seconds, as the log counts them. */
  time: number;
  channel: string;
  id: number;
  flags: number;
  /** Length the frame announces. A remote frame has one, but no data. */
  length: number;
  data: Uint8Array;
}

const NONE = new Uint8Array(0);

/** Frames of a log, in the order of the file. */
export class CanLog {
  format = "";
  /** When the recording began: local time of the recorder. Null when the log does not say, or counts from 1970 itself. */
  start: number | null = null;
  /** The times are seconds since 1970, not since the start. */
  epoch = false;
  readonly channels: string[] = [];
  /** Entries that are not CAN frames. */
  others = 0;
  /** Lines or objects that should have been frames but could not be read. */
  damaged = 0;
  /** The file ends inside an entry. */
  cut = false;

  count = 0;
  private times = new Float64Array(1024);
  private ids = new Uint32Array(1024);
  private flagsOf = new Uint8Array(1024);
  private channelOf = new Uint8Array(1024);
  private lengths = new Uint8Array(1024);
  private sizes = new Uint8Array(1024);
  private places = new Float64Array(1024);
  private bytes = new Uint8Array(8192);
  private used = 0;

  /** @internal */
  add(time: number, channel: string, id: number, flags: number, length: number, data: Uint8Array) {
    const n = this.count;
    if (n === this.times.length) {
      const grow = <A extends Float64Array | Uint32Array | Uint8Array>(a: A): A => { const b = new (a.constructor as new (n: number) => A)(n * 2); b.set(a); return b; };
      this.times = grow(this.times);
      this.ids = grow(this.ids);
      this.flagsOf = grow(this.flagsOf);
      this.channelOf = grow(this.channelOf);
      this.lengths = grow(this.lengths);
      this.sizes = grow(this.sizes);
      this.places = grow(this.places);
    }
    let c = this.channels.indexOf(channel);
    if (c < 0) c = this.channels.length < 255 ? this.channels.push(channel) - 1 : 255 - 1;
    const size = Math.min(64, data.length);
    while (this.used + size > this.bytes.length) { const b = new Uint8Array(this.bytes.length * 2); b.set(this.bytes); this.bytes = b; }
    this.bytes.set(size === data.length ? data : data.subarray(0, size), this.used);
    this.times[n] = time;
    this.ids[n] = id;
    this.flagsOf[n] = flags;
    this.channelOf[n] = c;
    this.lengths[n] = length;
    this.sizes[n] = size;
    this.places[n] = this.used;
    this.used += size;
    this.count++;
  }

  time(i: number): number { return this.times[i]!; }
  id(i: number): number { return this.ids[i]!; }
  flags(i: number): number { return this.flagsOf[i]!; }
  channel(i: number): string { return this.channels[this.channelOf[i]!]!; }
  data(i: number): Uint8Array { const at = this.places[i]!; return this.bytes.subarray(at, at + this.sizes[i]!); }
  frame(i: number): Frame {
    return { time: this.times[i]!, channel: this.channel(i), id: this.ids[i]!, flags: this.flagsOf[i]!, length: this.lengths[i]!, data: this.data(i) };
  }
}

export interface ReadHooks { progress?: (share: number) => void }

export function readCanLog(src: CanLogSource, hooks: ReadHooks = {}): CanLog {
  const head = src.read(0, 65536);
  if (head.length >= 4 && ascii(head, 0, 4) === "LOGG") return readBlf(src, hooks);
  const text = latin1.decode(head);
  if (/^;/m.test(text) && (/^;\$(FILEVERSION|COLUMNS|STARTTIME)/m.test(text) || /^\s*\d+\)\s+\d/m.test(text))) return readText(src, hooks, trcReader(text));
  if (/^\s*(date\s+\w{2,4}\s|base\s+(hex|dec)\b)/im.test(text)) return readText(src, hooks, ascReader());
  if (/^\s*\(\s*\d+\.\d+\s*\)\s+\S+\s+[0-9A-Fa-f]+(#|\s)/m.test(text) || /^\s*\S+\s+[0-9A-Fa-f]{3,8}\s+\[\d+\]/m.test(text)) return readText(src, hooks, candumpReader());
  throw new CanLogError("This is not a CAN log this page knows. It reads Vector .blf and .asc, PEAK .trc and candump .log files.");
}

const latin1 = new TextDecoder("latin1");
const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));

const FD_LENGTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 20, 24, 32, 48, 64];
const lengthOfCode = (code: number) => FD_LENGTHS[Math.min(15, code)]!;
const codeOfLength = (n: number) => { const c = FD_LENGTHS.findIndex((x) => x >= n); return c < 0 ? 15 : c; };

// ---------------------------------------------------------------------------
// BLF: a header, then objects. Most of them are containers of packed objects,
// and an object may begin in one container and end in the next.

const MAX_CONTAINER = 1 << 28;

function readBlf(src: CanLogSource, hooks: ReadHooks): CanLog {
  const log = new CanLog();
  log.format = "BLF";
  const h = src.read(0, 144);
  if (h.length < 72) throw new CanLogError("The file ends inside its own head. It is probably cut short.");
  const hv = new DataView(h.buffer, h.byteOffset, h.length);
  const [year, month, , day, hour, minute, second, ms] = Array.from({ length: 8 }, (_, i) => hv.getUint16(40 + i * 2, true));
  if (year! >= 1980 && month! >= 1 && month! <= 12) log.start = Date.UTC(year!, month! - 1, day, hour, minute, second, ms);
  let at = Math.max(16, hv.getUint32(4, true));
  let rest: Uint8Array = NONE;
  const objects = (data: Uint8Array) => {
    if (rest.length) { const joined = new Uint8Array(rest.length + data.length); joined.set(rest); joined.set(data, rest.length); data = joined; }
    rest = data.slice(blfObjects(data, log));
    if (rest.length > MAX_CONTAINER) rest = NONE;
  };
  while (at + 16 <= src.size) {
    const o = src.read(at, 32);
    if (ascii(o, 0, 4) !== "LOBJ") {
      // Look a little further: objects are padded, and a damaged one can be stepped over.
      const next = find(src.read(at, 1 << 16), 1);
      if (next < 0) { log.damaged++; break; }
      if (next > 8) log.damaged++;
      at += next;
      continue;
    }
    const v = new DataView(o.buffer, o.byteOffset, o.length);
    const size = v.getUint32(8, true), type = v.getUint32(12, true);
    if (size < 16) { log.damaged++; at += 4; continue; }
    const body = src.read(at, Math.min(size, MAX_CONTAINER));
    if (body.length < size) log.cut = true;
    if (type === 10 && o.length === 32) {
      const method = v.getUint16(16, true), length = v.getUint32(24, true), packed = body.subarray(32);
      if (method === 0) objects(packed);
      else if (method === 2) {
        try {
          objects(inflateZlib(packed, Math.min(MAX_CONTAINER, length, packed.length * 1033 + 64)));
        } catch (e) {
          if (!(e instanceof InflateError)) throw e;
          if (!log.cut) log.damaged++;
          rest = NONE;
        }
      } else throw new CanLogError("This BLF file is packed with method {n}, which this page cannot read.", { n: method });
    } else if (body.length === size) blfObjects(body, log);
    at += size + (size % 4);
    hooks.progress?.(at / src.size);
  }
  // What is left over at the end belongs to an object that was never finished.
  if (rest.length >= 16) log.cut = true;
  return log;
}

function find(b: Uint8Array, from: number): number {
  for (let i = from; i + 4 <= b.length; i++) if (b[i] === 0x4c && b[i + 1] === 0x4f && b[i + 2] === 0x42 && b[i + 3] === 0x4a) return i;
  return -1;
}

/** Reads the objects in `b` and returns where the first unfinished one starts. */
function blfObjects(b: Uint8Array, log: CanLog): number {
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  let at = 0;
  for (;;) {
    const from = find(b.subarray(at, at + 12), 0);
    if (from < 0) {
      if (at + 12 > b.length) return Math.min(at, b.length);
      const next = find(b, at);
      log.damaged++;
      if (next < 0) return Math.max(at, b.length - 3);
      at = next;
      continue;
    }
    at += from;
    if (at + 16 > b.length) return at;
    const head = v.getUint16(at + 4, true), version = v.getUint16(at + 6, true), size = v.getUint32(at + 8, true), type = v.getUint32(at + 12, true);
    if (size < 16 || size > MAX_CONTAINER) { log.damaged++; at += 4; continue; }
    if (at + size > b.length) return at;
    if (!blfFrame(v, b, at, head, version, size, type, log)) log.others++;
    at += size;
  }
}

/** One object. False when it is not a CAN frame. */
function blfFrame(v: DataView, b: Uint8Array, at: number, head: number, version: number, size: number, type: number, log: CanLog): boolean {
  const need = { 1: 16, 86: 16, 73: 32, 2: 4, 100: 84, 101: 40, 104: 44 }[type];
  if (need === undefined) return false;
  if ((version !== 1 && version !== 2) || size < (version === 1 ? 32 : 40) + need) { log.damaged++; return true; }
  const units = v.getUint32(at + 16, true), stamp = v.getUint32(at + 28, true) * 2 ** 32 + v.getUint32(at + 24, true);
  const time = units === 1 ? stamp / 1e5 : stamp / 1e9;
  const o = at + (version === 1 ? 32 : 40);
  const idFlags = (raw: number) => (raw & 0x80000000 ? EXTENDED : 0);
  if (type === 1 || type === 86) {
    const flags = v.getUint8(o + 2), dlc = v.getUint8(o + 3), raw = v.getUint32(o + 4, true), remote = (flags & 0x80) !== 0;
    log.add(time, String(v.getUint16(o, true)), raw & 0x1fffffff, idFlags(raw) | (flags & 1 ? SENT : 0) | (remote ? REMOTE : 0), dlc, remote ? NONE : b.subarray(o + 8, o + 8 + Math.min(8, dlc)));
  } else if (type === 73) {
    const dlc = v.getUint8(o + 10), raw = v.getUint32(o + 16, true);
    log.add(time, String(v.getUint16(o, true)), raw & 0x1fffffff, idFlags(raw) | ERROR, dlc, b.subarray(o + 24, o + 24 + Math.min(8, dlc)));
  } else if (type === 2) log.add(time, String(v.getUint16(o, true)), 0, ERROR, 0, NONE);
  else if (type === 100) {
    const flags = v.getUint8(o + 2), raw = v.getUint32(o + 4, true), fd = v.getUint8(o + 13), valid = Math.min(64, v.getUint8(o + 14)), remote = (flags & 0x80) !== 0;
    log.add(time, String(v.getUint16(o, true)), raw & 0x1fffffff,
      idFlags(raw) | (flags & 1 ? SENT : 0) | (remote ? REMOTE : 0) | (fd & 1 ? FD : 0) | (fd & 2 ? BRS : 0) | (fd & 4 ? ESI : 0), fd & 1 ? lengthOfCode(v.getUint8(o + 3)) : v.getUint8(o + 3), remote ? NONE : b.subarray(o + 20, o + 20 + valid));
  } else {
    // Types 101 and 104: only the bytes that are there, the rest up to the announced length is zero.
    const error = type === 104, fixed = error ? 44 : 40;
    const raw = v.getUint32(error ? o + 12 : o + 4, true), fd = error ? v.getUint16(o + 8, true) : v.getUint32(o + 12, true);
    const valid = Math.min(64, v.getUint8(o + 2)), extra = v.getUint8(error ? o + 10 : o + 35);
    const there = Math.max(0, Math.min(valid, (extra || size) - head - fixed));
    const data = new Uint8Array(valid);
    data.set(b.subarray(o + fixed, Math.min(at + size, o + fixed + there)));
    const isFd = error ? (fd & 1) !== 0 || valid > 8 : (fd & 0x1000) !== 0;
    const bits = error
      ? ERROR | (isFd ? FD : 0) | (fd & 2 ? BRS : 0) | (fd & 4 ? ESI : 0)
      : (isFd ? FD : 0) | (fd & 0x10 ? REMOTE : 0) | (fd & 0x2000 ? BRS : 0) | (fd & 0x4000 ? ESI : 0) | (v.getUint8(o + 34) ? SENT : 0);
    const code = v.getUint8(o + 1);
    log.add(time, String(v.getUint8(o)), raw & 0x1fffffff, idFlags(raw) | bits, isFd ? lengthOfCode(code) : code, bits & REMOTE ? NONE : data);
  }
  return true;
}

// ---------------------------------------------------------------------------
// Text logs, a line at a time

type LineReader = (line: string, log: CanLog) => void;

function readText(src: CanLogSource, hooks: ReadHooks, line: LineReader): CanLog {
  const log = new CanLog(), STEP = 1 << 20;
  let rest = "";
  for (let at = 0; at < src.size; at += STEP) {
    const lines = (rest + latin1.decode(src.read(at, STEP))).split(/\r\n|\n|\r/);
    rest = lines.pop()!;
    if (rest.length > STEP) rest = ""; // no text log has lines this long
    for (const l of lines) line(l, log);
    hooks.progress?.(Math.min(1, (at + STEP) / src.size));
  }
  if (rest) line(rest, log);
  if (log.count === 0 && log.damaged > 0) throw new CanLogError("No line of this file could be read as a CAN frame.");
  return log;
}

const buffer = new Uint8Array(64);
const DIGITS: Record<number, RegExp> = { 16: /^[0-9a-f]{1,2}$/i, 10: /^\d{1,3}$/ };

/** `n` bytes from the words starting at `from`. Null when one is missing or is none. */
function wordsToBytes(w: string[], from: number, n: number, base: number): Uint8Array | null {
  if (n > 64 || from + n > w.length) return null;
  for (let i = 0; i < n; i++) {
    const s = w[from + i]!;
    if (!DIGITS[base]!.test(s)) return null;
    const x = parseInt(s, base);
    if (x > 255) return null;
    buffer[i] = x;
  }
  return buffer.subarray(0, n);
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12, "mär": 3, "mrz": 3, mai: 5, okt: 10, dez: 12, "fév": 2, avr: 4, mag: 5 };

/** "Thu Apr 28 10:44:52.298 am 2022", with English or German names. */
function ascDate(text: string): number | null {
  const m = /^\w+\.?\s+(\S+?)\.?\s+(\d+)\s+(\d+):(\d+):(\d+)(?:\.(\d+))?\s*([ap]m)?\s+(\d{4})/i.exec(text.trim().replace(/Ã¤/g, "ä").replace(/Ã©/g, "é")); // the file may be in UTF-8
  if (!m) return null;
  const month = MONTHS[m[1]!.slice(0, 3).toLowerCase()];
  if (!month) return null;
  let hour = Number(m[3]);
  if (m[7] && hour <= 12) hour = (hour % 12) + (m[7].toLowerCase() === "pm" ? 12 : 0);
  return Date.UTC(Number(m[8]), month - 1, Number(m[2]), hour, Number(m[4]), Number(m[5]), Number((m[6] ?? "0").slice(0, 3).padEnd(3, "0")));
}

function ascReader(): LineReader {
  let base = 16, relative = false, last = 0;
  const ident = (s: string | undefined): { id: number; x: number } | null => {
    if (!s) return null;
    const x = /x$/i.test(s), d = x ? s.slice(0, -1) : s;
    if (!(base === 16 ? /^[0-9a-f]{1,8}$/i : /^\d{1,10}$/).test(d)) return null;
    const id = parseInt(d, base);
    return id <= 0x1fffffff ? { id, x: x ? EXTENDED : 0 } : null;
  };
  return (raw, log) => {
    log.format ||= "ASC";
    const w = raw.trim().split(/\s+/);
    const first = w[0]!;
    const c = first.charCodeAt(0);
    if (!(c >= 48 && c <= 57) && c !== 45) { // no digit: head, comment or marker
      const lower = first.toLowerCase();
      if (lower === "date" || (lower === "begin" && /^triggerblock$/i.test(w[1] ?? ""))) {
        const d = ascDate(raw.trim().replace(/^date\s+|^begin\s+\S+\s+/i, ""));
        if (d !== null) log.start = d;
      } else if (lower === "base") {
        base = /^dec$/i.test(w[1] ?? "") ? 10 : 16;
        relative = /timestamps\s+relative/i.test(raw);
      }
      return;
    }
    const stamp = Number(first);
    if (Number.isNaN(stamp) || w.length < 2) return;
    const time = relative ? (last += stamp) : stamp;
    if (w[1] === "CANFD") return void (fdLine(w, time, log) || log.damaged++);
    if (!/^\d+$/.test(w[1]!)) return void log.others++;
    if (/^errorframe$/i.test(w[2] ?? "")) return log.add(time, w[1]!, 0, ERROR, 0, NONE);
    const id = ident(w[2]), way = w[3];
    if (!id || !way || !/^(Rx|Tx|TxRq)$/i.test(way)) return void log.others++;
    if (/^TxRq$/i.test(way)) return void log.others++; // only the wish to send; the frame itself follows
    const flags = id.x | (/^Tx$/i.test(way) ? SENT : 0), kind = (w[4] ?? "").toLowerCase();
    if (kind === "r") {
      const n = /^[0-9a-f]$/i.test(w[5] ?? "") ? parseInt(w[5]!, 16) : 0;
      return log.add(time, w[1]!, id.id, flags | REMOTE, Math.min(8, n), NONE);
    }
    const dlc = parseInt(w[5] ?? "", 16);
    const data = kind === "d" && dlc >= 0 ? wordsToBytes(w, 6, Math.min(8, dlc), base) : null;
    if (!data) return void log.damaged++;
    log.add(time, w[1]!, id.id, flags, Math.min(8, dlc), data);
  };

  function fdLine(w: string[], time: number, log: CanLog): boolean {
    const channel = w[2];
    if (!channel) return false;
    let way: string, id: ReturnType<typeof ident>, at: number, classic = false;
    if (/^(Rx|Tx|TxRq)$/i.test(w[3] ?? "")) {
      way = w[3]!;
      if (/^errorframe$/i.test(w[4] ?? "")) { log.add(time, channel, 0, ERROR | FD | (/^Tx$/i.test(way) ? SENT : 0), 0, NONE); return true; }
      id = ident(w[4]);
      // The name of the message may stand before the flags, which are single digits.
      at = /^[01]$/.test(w[5] ?? "") && /^[01]$/.test(w[6] ?? "") ? 5 : 6;
    } else { // CANoe 7: channel, identifier, direction, BRS, ESI, d or r
      id = ident(w[3]);
      way = w[4] ?? "";
      at = 5;
      classic = true;
    }
    if (/^TxRq$/i.test(way)) { log.others++; return true; }
    if (!id || !/^(Rx|Tx)$/i.test(way)) return false;
    let flags = id.x | (/^Tx$/i.test(way) ? SENT : 0);
    const brs = w[at] === "1" ? BRS : 0, esi = w[at + 1] === "1" ? ESI : 0;
    if (classic) {
      const kind = w[at + 2]?.toLowerCase(), code = parseInt(w[at + 3] ?? "", 16);
      if (kind === "r") { log.add(time, channel, id.id, flags | REMOTE, Math.min(8, code || 0), NONE); return true; }
      if (kind !== "d") return false;
      at++;
    }
    const code = parseInt(w[at + 2] ?? "", 16), n = Number(w[at + 3]);
    const data = code >= 0 && Number.isInteger(n) ? wordsToBytes(w, at + 4, n, base) : null;
    if (!data) return false;
    // Behind the data: duration, length in bits, flags. Bit 12 says FD, bit 4 says remote.
    const bits = parseInt(w[at + 4 + n + 2] ?? "", 16);
    const isFd = Number.isNaN(bits) ? true : (bits & 0x1000) !== 0 || n > 8;
    const remote = Number.isNaN(bits) ? n === 0 && code > 0 : !isFd && (bits & 0x10) !== 0;
    flags |= isFd ? FD | brs | esi : 0;
    log.add(time, channel, id.id, flags | (remote ? REMOTE : 0), remote ? Math.min(8, code) : n, remote ? NONE : data);
    return true;
  }
}

function trcReader(head: string): LineReader {
  const version = /^;\$FILEVERSION=(\d+\.\d+)/m.exec(head)?.[1] ?? "1.0";
  const days = Number(/^;\$STARTTIME=([\d.]+)/m.exec(head)?.[1]);
  const written = /^;\s+Start time:\s+(\d+)\.(\d+)\.(\d+)\s+(\d+):(\d+):(\d+)(?:\.(\d+))?/m.exec(head);
  const start = days > 0 ? Math.round((days - 25569) * 86_400_000)
    : written ? Date.UTC(+written[3]!, +written[2]! - 1, +written[1]!, +written[4]!, +written[5]!, +written[6]!, Number((written[7] ?? "0").slice(0, 3).padEnd(3, "0"))) : null;
  const names = (/^;\$COLUMNS=(\S+)/m.exec(head)?.[1] ?? "").split(",");
  const col = (n: string) => names.indexOf(n);
  const [O, Type, B, I, d, l, L, D] = [col("O"), col("T"), col("B"), col("I"), col("d"), col("l"), col("L"), col("D")] as [number, number, number, number, number, number, number, number];
  const isId = (s: string | undefined) => s !== undefined && /^[0-9a-f]{3,8}$/i.test(s);
  return (raw, log) => {
    log.format ||= `TRC ${version}`;
    log.start ??= start;
    const s = raw.trim();
    if (!s || s.startsWith(";")) return;
    const w = s.split(/\s+/);
    const put = (time: number, channel: string, id: string, way: string, flags: number, n: number, from: number) => {
      const f = flags | (id.length > 4 ? EXTENDED : 0) | (way === "Tx" ? SENT : 0);
      const remote = flags & REMOTE || w[from] === "RTR";
      const data = remote ? NONE : wordsToBytes(w, from, n, 16);
      if (Number.isNaN(time) || !(n >= 0) || !data) return void log.damaged++;
      log.add(time / 1000, channel, parseInt(id, 16) & 0x1fffffff, f | (remote ? REMOTE : 0), n, data);
    };
    if (version >= "2") {
      const type = w[Type] ?? "";
      if (!/^(DT|FD|FB|FE|BI|RR)$/.test(type)) return void log.others++;
      if (O < 0 || I < 0 || D < 0 || !isId(w[I])) return void log.damaged++;
      const fd = type.startsWith("F") || type === "BI";
      const n = l >= 0 ? Number(w[l]) : fd ? lengthOfCode(Number(w[L])) : Number(w[L]);
      return put(Number(w[O]), B >= 0 ? w[B]! : "1", w[I]!, w[d] ?? "Rx", (fd ? FD : 0) | (type === "FB" || type === "BI" ? BRS : 0) | (type === "FE" || type === "BI" ? ESI : 0) | (type === "RR" ? REMOTE : 0), n, D);
    }
    if (version === "1.0") {
      if (w[2] === "FFFFFFFF" || !isId(w[2])) return void log.others++;
      return put(Number(w[1]), "1", w[2]!, "Rx", 0, Number(w[3]), 4);
    }
    const bus = version >= "1.2" ? 1 : 0; // from 1.2 on a column says which bus
    const way = w[2 + bus];
    if (way !== "Rx" && way !== "Tx") return void log.others++;
    const reserved = version >= "1.3" ? 1 : 0;
    if (!isId(w[3 + bus])) return void log.damaged++;
    put(Number(w[1]), bus ? w[2]! : "1", w[3 + bus]!, way, 0, Number(w[4 + bus + reserved]), 5 + bus + reserved);
  };
}

function candumpReader(): LineReader {
  const file = /^\s*\(\s*(\d+\.\d+)\s*\)\s+(\S+)\s+([0-9A-Fa-f]+)#(#([0-9A-Fa-f]))?([0-9A-Fa-f.]*|R\d*)(?:\s+([RT]))?\s*$/;
  const screen = /^\s*(?:\(\s*(\d+\.\d+)\s*\)\s+)?(\S+)\s+(?:(RX|TX)\s[-\sBE]*)?([0-9A-Fa-f]{3,8})\s+\[(\d+)\]\s*(remote request|(?:[0-9A-Fa-f]{2}(?:\s+|$))*)/;
  let n = 0;
  return (raw, log) => {
    log.format ||= "candump";
    if (!raw.trim()) return;
    let m = file.exec(raw);
    const put = (time: string | undefined, channel: string, id: string, flags: number, length: number, hex: string) => {
      const x = parseInt(id, 16);
      if (id.length > 3 && x & 0x20000000) flags |= ERROR; // an error frame, by the marks of SocketCAN
      if (time !== undefined && Number(time) > 1e8) log.epoch = true;
      const data = new Uint8Array(hex.length / 2);
      for (let i = 0; i < data.length; i++) data[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
      // candump on the screen has no time unless asked for one: count the frames instead.
      log.add(time === undefined ? n : Number(time), channel, x & 0x1fffffff, flags | (id.length > 3 ? EXTENDED : 0), flags & REMOTE ? length : data.length, data);
      n++;
    };
    if (m) {
      const [, time, channel, id, isFd, fdFlags, body, way] = m, remote = body!.startsWith("R");
      const hex = remote ? "" : body!.replace(/\./g, "");
      if (hex.length % 2 || hex.length > 128) return void log.damaged++;
      const f = parseInt(fdFlags ?? "0", 16);
      return put(time, channel!, id!, (isFd ? FD | (f & 1 ? BRS : 0) | (f & 2 ? ESI : 0) : 0) | (remote ? REMOTE : 0) | (way === "T" ? SENT : 0), remote ? Number(body!.slice(1)) || 0 : 0, hex);
    }
    m = screen.exec(raw);
    if (!m) return void log.damaged++;
    const remote = m[6]!.startsWith("remote"), hex = remote ? "" : m[6]!.replace(/\s+/g, ""), length = Number(m[5]);
    if (!remote && hex.length !== length * 2) return void log.damaged++;
    put(m[1], m[2]!, m[4]!, (remote ? REMOTE : 0) | (length > 8 ? FD : 0) | (m[3] === "TX" ? SENT : 0), length, hex);
  };
}

// ---------------------------------------------------------------------------
// What is on the bus

export interface IdSummary {
  channel: string;
  id: number;
  extended: boolean;
  count: number;
  /** Mean, shortest and longest time between two frames, in seconds. */
  mean: number;
  shortest: number;
  longest: number;
  /** Index of the last frame. */
  last: number;
  length: number;
  message: string;
}

/** Each identifier on each channel, sorted by identifier. Error frames are left out. */
export function summarize(log: CanLog, dbc: Dbc | null): IdSummary[] {
  const find = dbc ? messageFinder(dbc) : null;
  const map = new Map<string, IdSummary & { first: number; before: number }>();
  for (let i = 0; i < log.count; i++) {
    const flags = log.flags(i);
    if (flags & ERROR) continue;
    const id = log.id(i), extended = (flags & EXTENDED) !== 0, t = log.time(i), key = `${log.channel(i)}/${id}/${extended}`;
    let s = map.get(key);
    if (!s) map.set(key, (s = { channel: log.channel(i), id, extended, count: 0, mean: NaN, shortest: NaN, longest: NaN, last: i, length: 0, message: find?.(id, extended)?.name ?? "", first: t, before: t }));
    else {
      const gap = t - s.before;
      if (!(s.shortest <= gap)) s.shortest = gap;
      if (!(s.longest >= gap)) s.longest = gap;
    }
    s.count++;
    s.before = t;
    s.last = i;
    s.length = Math.max(s.length, log.data(i).length);
  }
  return [...map.values()].map(({ first, before, ...s }) => ({ ...s, mean: s.count > 1 ? (before - first) / (s.count - 1) : NaN }))
    .sort((a, b) => Number(a.extended) - Number(b.extended) || a.id - b.id || a.channel.localeCompare(b.channel));
}

// ---------------------------------------------------------------------------
// Writing

export interface WriteHooks<P> {
  keep: (bytes: Uint8Array) => P;
  progress?: (share: number) => void;
}

class Output<P> {
  readonly parts: P[] = [];
  rows = 0;
  private text = "";
  private readonly encoder = new TextEncoder();
  constructor(private readonly hooks: WriteHooks<P>, private readonly total: number) {}
  line(s: string, at = 0) {
    this.text += s;
    if (this.text.length > 1 << 20) { this.flush(); this.hooks.progress?.(at / this.total); }
  }
  flush() {
    if (this.text) this.parts.push(this.hooks.keep(this.encoder.encode(this.text)));
    this.text = "";
  }
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).toUpperCase().padStart(2, "0"));
export function hexBytes(b: Uint8Array, between = " "): string {
  let s = "";
  for (let i = 0; i < b.length; i++) s += (i ? between : "") + HEX[b[i]!]!;
  return s;
}
const plain = (t: number) => String(Number(t.toFixed(9)));

export type Decimal = "." | ",";
function cells(decimal: Decimal) {
  const separator = decimal === "," ? ";" : ",";
  return {
    separator,
    text: (s: string) => (/["\r\n]/.test(s) || s.includes(separator) ? `"${s.replace(/"/g, '""')}"` : s),
    number: (s: string) => (decimal === "," && /^-?\d*\.\d+(e[+-]?\d+)?$/i.test(s) ? s.replace(".", ",") : s),
  };
}

/** The raw frames as a table, one row for each. */
export function framesToCsv<P>(log: CanLog, dbc: Dbc | null, decimal: Decimal, hooks: WriteHooks<P>): { parts: P[]; rows: number } {
  const out = new Output(hooks, log.count), c = cells(decimal), find = dbc ? messageFinder(dbc) : null;
  out.line(`﻿${["Time [s]", "Channel", "ID", "Frame", "Direction", "Type", "Length", "Data", ...(find ? ["Message"] : [])].join(c.separator)}\r\n`);
  for (let i = 0; i < log.count; i++) {
    const f = log.frame(i), x = (f.flags & EXTENDED) !== 0, error = (f.flags & ERROR) !== 0;
    const type = `${f.flags & FD ? "FD " : ""}${error ? "error" : f.flags & REMOTE ? "remote" : "data"}`;
    out.line([
      c.number(plain(f.time)), c.text(f.channel), error && !f.id ? "" : `0x${f.id.toString(16).toUpperCase().padStart(x ? 8 : 3, "0")}`, x ? "extended" : "standard",
      f.flags & SENT ? "Tx" : "Rx", type, String(f.length), hexBytes(f.data), ...(find ? [error ? "" : c.text(find(f.id, x)?.name ?? "")] : []),
    ].join(c.separator) + "\r\n", i);
  }
  out.flush();
  return { parts: out.parts, rows: log.count };
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Vector's text format. Its channels are numbers, so other names are numbered in the order they appear. */
export function framesToAsc<P>(log: CanLog, hooks: WriteHooks<P>): { parts: P[]; rows: number } {
  const out = new Output(hooks, log.count);
  const origin = log.epoch && log.count ? Math.floor(log.time(0) * 1000) / 1000 : 0;
  const d = new Date(log.epoch ? origin * 1000 : log.start ?? 0), two = (n: number, w = 2) => String(n).padStart(w, "0");
  const date = `${DAYS[d.getUTCDay()]} ${NAMES[d.getUTCMonth()]} ${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}.${two(d.getUTCMilliseconds(), 3)} ${d.getUTCFullYear()}`;
  const numbers = log.channels.every((c) => /^[1-9]\d?$/.test(c)) ? log.channels : log.channels.map((_, i) => String(i + 1));
  out.line(`date ${date}\r\nbase hex  timestamps absolute\r\ninternal events logged\r\nBegin Triggerblock ${date}\r\n   0.000000 Start of measurement\r\n`);
  for (let i = 0; i < log.count; i++) {
    const f = log.frame(i), t = (f.time - origin).toFixed(6).padStart(11), channel = numbers[log.channels.indexOf(f.channel)]!;
    const id = `${f.id.toString(16).toUpperCase()}${f.flags & EXTENDED ? "x" : ""}`, way = f.flags & SENT ? "Tx" : "Rx", data = hexBytes(f.data);
    if (f.flags & ERROR) out.line(`${t} ${channel}  ErrorFrame\r\n`, i);
    else if (f.flags & FD) {
      const bits = 0x1000 | (f.flags & BRS ? 0x2000 : 0) | (f.flags & ESI ? 0x4000 : 0);
      out.line(`${t} CANFD ${channel.padStart(3)} ${way.padEnd(4)} ${id.padStart(8)}  ${"".padStart(32)} ${f.flags & BRS ? 1 : 0} ${f.flags & ESI ? 1 : 0} ${codeOfLength(f.data.length).toString(16)} ${String(f.data.length).padStart(2)} ${data} ${"0".padStart(8)} ${"0".padStart(4)} ${bits.toString(16).padStart(8)} 0 0 0 0 0\r\n`, i);
    } else out.line(`${t} ${channel}  ${id.padEnd(15)} ${way.padEnd(4)} ${f.flags & REMOTE ? `r ${f.length.toString(16)}` : `d ${f.data.length.toString(16)} ${data}`}\r\n`, i);
  }
  out.line("End TriggerBlock\r\n");
  out.flush();
  return { parts: out.parts, rows: log.count };
}

/** The log format of candump, which canplayer of can-utils sends again. */
export function framesToCandump<P>(log: CanLog, hooks: WriteHooks<P>): { parts: P[]; rows: number } {
  const out = new Output(hooks, log.count), base = log.epoch ? 0 : (log.start ?? 0) / 1000;
  let rows = 0;
  for (let i = 0; i < log.count; i++) {
    const f = log.frame(i);
    if (f.flags & ERROR) continue;
    const channel = /^\d+$/.test(f.channel) ? `can${Math.max(0, Number(f.channel) - 1)}` : f.channel;
    const id = f.id.toString(16).toUpperCase().padStart(f.flags & EXTENDED ? 8 : 3, "0"), data = hexBytes(f.data, "");
    // Added as whole microseconds: a double cannot hold 1.7 billion seconds and nanoseconds.
    const us = Math.round(base * 1e6) + Math.round(f.time * 1e6), s = Math.floor(us / 1e6);
    out.line(`(${String(s).padStart(10, "0")}.${String(us - s * 1e6).padStart(6, "0")}) ${channel} ${id}#${f.flags & FD ? `#${((f.flags & BRS ? 1 : 0) | (f.flags & ESI ? 2 : 0)).toString(16)}` : ""}${f.flags & REMOTE ? `R${f.length || ""}` : data}\n`, i);
    rows++;
  }
  out.flush();
  return { parts: out.parts, rows };
}

export interface SignalPick { message: number; signal: number }
export interface SignalOptions {
  /** Null: a row for each frame that holds a picked signal. Otherwise a row every `step` seconds with the last values. */
  step: number | null;
  decimal: Decimal;
  /** Write "running" where the database has a name for a value, not 3. */
  names: boolean;
}

export const MAX_ROWS = 50_000_000;

/** Signals of the frames as a table: a time column and one column for each picked signal. */
export function signalsToCsv<P>(log: CanLog, dbc: Dbc, picks: SignalPick[], options: SignalOptions, hooks: WriteHooks<P>): { parts: P[]; rows: number } {
  const out = new Output(hooks, log.count), c = cells(options.decimal), find = messageFinder(dbc);
  const columns = new Map<DbcMessage, Map<DbcSignal, number>>();
  const titles = picks.map((p, i) => {
    const m = dbc.messages[p.message]!, s = m.signals[p.signal]!;
    if (!columns.has(m)) columns.set(m, new Map());
    columns.get(m)!.set(s, i);
    const twice = picks.some((q, k) => k !== i && dbc.messages[q.message]!.signals[q.signal]!.name === s.name);
    return c.text(`${twice ? `${m.name}.` : ""}${s.name}${s.unit ? ` [${s.unit}]` : ""}`);
  });
  out.line(`﻿${["Time [s]", ...titles].join(c.separator)}\r\n`);
  const row: string[] = new Array<string>(picks.length).fill(""), { step } = options;
  if (step !== null && !(step > 0)) throw new CanLogError("The time step must be greater than zero.");
  let rows = 0, next = NaN;
  const write = (t: string, i: number) => {
    if (++rows > MAX_ROWS) throw new CanLogError("This export would have more than {n} rows. Pick a larger time step.", { n: MAX_ROWS });
    out.line(`${c.number(t)}${c.separator}${row.join(c.separator)}\r\n`, i);
  };
  // Steps count from zero, or for times since 1970 from the first frame.
  const origin = log.epoch && log.count ? log.time(0) : 0;
  const digits = step ? Math.max(0, Math.min(9, Math.ceil(-Math.log10(step)) + 2)) : 0;
  const at = (k: number) => String(Number((origin + k * step!).toFixed(digits)));
  for (let i = 0; i < log.count; i++) {
    const flags = log.flags(i);
    if (flags & (ERROR | REMOTE)) continue;
    const m = find(log.id(i), (flags & EXTENDED) !== 0), wanted = m && columns.get(m);
    if (!m || !wanted) continue;
    const t = log.time(i);
    if (step !== null) {
      if (Number.isNaN(next)) next = Math.ceil((t - origin) / step - 1e-9);
      // The rows before this frame hold what was known until then.
      while (origin + next * step < t - step * 1e-9) write(at(next++), i);
    }
    let any = false;
    for (const d of decodeFrame(m, log.data(i))) {
      const k = wanted.get(d.signal);
      if (k === undefined) continue;
      row[k] = options.names && d.label !== undefined ? c.text(d.label) : c.number(d.text);
      any = true;
    }
    if (step === null && any) { write(plain(t), i); row.fill(""); }
  }
  if (step !== null && !Number.isNaN(next)) write(at(next), log.count);
  out.flush();
  return { parts: out.parts, rows };
}

