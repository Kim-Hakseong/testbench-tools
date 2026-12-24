// TDMS reader for whole files (NI LabVIEW, DAQmx, DIAdem). Pure TS, no DOM.
//
// Unlike tdms.ts, which is fed bytes and keeps every sample in memory, this one
// notes where the samples of each channel are and reads them when asked, so a
// file of several gigabytes opens at once. It also reads what tdms.ts refuses:
// interleaved and big-endian segments, raw data of DAQmx, texts, time stamps,
// and it applies the scalings that DAQmx stores beside raw values.
//
// Written from NI's description of the format ("TDMS File Format Internal
// Structure") and checked against npTDMS, an independent reader, with its own
// test files (see tdmsread.test.ts). NOT read, and named so: extended-precision
// floats, fixed-point numbers.

import { tcTemperature, tcVoltage, type ThermocoupleType } from "../thermocouple";

type Params = Record<string, string | number>;

/** `template` keeps {placeholders} so that a page can translate it. */
export class TdmsReadError extends Error {
  constructor(readonly template: string, readonly params: Params = {}) {
    super(template.replace(/\{(\w+)\}/g, (all, k: string) => (k in params ? String(params[k]) : all)));
    this.name = "TdmsReadError";
  }
}

export interface TdmsSource {
  readonly size: number;
  read(at: number, length: number): Uint8Array;
}

/** A moment: milliseconds since 1970 (UTC), and the same with microseconds as text. */
export interface TdmsTime { ms: number; text: string }
export type TdmsValue = number | string | boolean | TdmsTime;
export type TdmsProperties = Record<string, TdmsValue>;

export interface TdmsWaveform {
  /** Seconds of the first sample after `start`, and between two samples. */
  offset: number;
  step: number;
  start: TdmsTime | null;
}

export interface TdmsChannelInfo {
  name: string;
  properties: TdmsProperties;
  type: string;
  kind: "number" | "text" | "time" | "none";
  length: number;
  unit: string;
  waveform: TdmsWaveform | null;
  /** The values are calculated from raw ones with the scaling in the file. */
  scaled: boolean;
}

export interface TdmsGroupInfo { name: string; properties: TdmsProperties; channels: TdmsChannelInfo[] }

/** One stretch of a channel. `texts[i]`, where set, is the value; for a time the number is its milliseconds. */
export interface TdmsColumn {
  numbers: Float64Array;
  texts: (string | undefined)[] | null;
  /** Stored as 32-bit floats and not scaled. */
  single: boolean;
}

const RAW_DAQMX = 0xffffffff;
const NAMES: Record<number, string> = {
  1: "int8", 2: "int16", 3: "int32", 4: "int64", 5: "uint8", 6: "uint16", 7: "uint32", 8: "uint64", 9: "float32", 10: "float64", 11: "extended",
  0x19: "float32", 0x1a: "float64", 0x1b: "extended", 0x20: "text", 0x21: "bool", 0x44: "time", 0x4f: "fixed-point", 0x8000c: "complex64", 0x10000d: "complex128", [RAW_DAQMX]: "DAQmx",
};
const SIZES: Record<number, number> = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 1, 6: 2, 7: 4, 8: 8, 9: 4, 10: 8, 11: 16, 0x19: 4, 0x1a: 8, 0x1b: 16, 0x21: 1, 0x44: 16, 0x8000c: 8, 0x10000d: 16 };
/** DAQmx numbers its types differently. */
const DAQMX_TYPES: Record<number, number> = { 0: 5, 1: 1, 2: 6, 3: 2, 4: 7, 5: 3, 6: 8, 7: 4, 8: 9, 9: 10, [RAW_DAQMX]: 0x44 };

interface Scaler { type: number; buffer: number; byte: number; bit: number | null; id: number }

/** How the samples of one object lie in the chunks of a segment. */
interface RawIndex { type: number; count: number; bytes: number; scalers: Scaler[] | null; widths: number[] }

/** Chunks of equal size with samples of one channel. */
interface Run {
  /** Number of the first sample in the channel. */
  start: number;
  /** Samples in each chunk, and chunks. */
  count: number;
  chunks: number;
  chunkBytes: number;
  /** First byte of the first chunk, and from one sample to the next. For DAQmx the first byte of each buffer. */
  at: number;
  stride: number;
  buffers: number[];
  big: boolean;
  index: RawIndex;
}

interface ChannelState { info: TdmsChannelInfo; runs: Run[]; lastIndex: RawIndex | null; group: string }

/** A channel in the segment at hand; without an index it has no samples there. */
interface Active { state: ChannelState; index: RawIndex | null }

type RawOf = (scale: number) => number;
type Scaling = (raw: RawOf) => number;

const utf8 = new TextDecoder("utf-8");

const EPOCH_1904 = -2_082_844_800;

function momentOf(seconds: bigint, fraction: bigint): TdmsTime {
  const micro = Number((fraction * 1_000_000n + (1n << 63n)) >> 64n); // rounded
  const s = Number(seconds) + EPOCH_1904, ms = s * 1000 + micro / 1000;
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) return { ms: NaN, text: "" };
  // At most six digits, and none when the moment is a whole second.
  const whole = new Date(Math.floor(ms / 1000) * 1000).toISOString().slice(0, 19).replace("T", " ");
  return { ms, text: micro % 1_000_000 ? `${whole}.${String(micro % 1_000_000).padStart(6, "0")}` : whole };
}

/** Reads values off a piece of metadata; running past its end is a RangeError. */
class Cursor {
  at = 0;
  private readonly v: DataView;
  constructor(private readonly b: Uint8Array, private readonly little: boolean) { this.v = new DataView(b.buffer, b.byteOffset, b.length); }
  private step(n: number) { const at = this.at; if (!(n >= 0) || at + n > this.b.length) throw new RangeError(); this.at += n; return at; }
  get rest() { return this.b.length - this.at; }
  u8() { return this.v.getUint8(this.step(1)); }
  u32() { return this.v.getUint32(this.step(4), this.little); }
  u64() { return Number(this.v.getBigUint64(this.step(8), this.little)); }
  text() { const n = this.u32(), at = this.step(n); return utf8.decode(this.b.subarray(at, at + n)); }
  value(type: number): TdmsValue {
    if (type === 0x20) return this.text();
    const n = SIZES[type];
    if (n === undefined) throw new RangeError();
    const at = this.step(n), x = numberAt(this.v, at, type, this.little);
    if (type === 0x21) return x !== 0;
    if (type === 0x44) return timeAt(this.v, at, this.little);
    return typeof x === "bigint" ? String(x) : x;
  }
}

const timeAt = (v: DataView, at: number, little: boolean): TdmsTime =>
  little ? momentOf(v.getBigInt64(at + 8, true), v.getBigUint64(at, true)) : momentOf(v.getBigInt64(at, false), v.getBigUint64(at + 8, false));

/** bigint only where a number would lose digits. */
function numberAt(v: DataView, at: number, type: number, little: boolean): number | bigint {
  switch (type) {
    case 1: return v.getInt8(at);
    case 2: return v.getInt16(at, little);
    case 3: return v.getInt32(at, little);
    case 4: { const x = v.getBigInt64(at, little); return x >= -9007199254740991n && x <= 9007199254740991n ? Number(x) : x; }
    case 5:
    case 0x21: return v.getUint8(at);
    case 6: return v.getUint16(at, little);
    case 7: return v.getUint32(at, little);
    case 8: { const x = v.getBigUint64(at, little); return x <= 9007199254740991n ? Number(x) : x; }
    case 9:
    case 0x19: return v.getFloat32(at, little);
    case 10:
    case 0x1a: return v.getFloat64(at, little);
    default: return NaN;
  }
}

/** The parts of a path such as /'group'/'it''s a channel'. */
export function tdmsPath(path: string): string[] {
  return [...path.matchAll(/\/'((?:[^']|'')*)'/g)].map((m) => m[1]!.replace(/''/g, "'"));
}

const MAX_SEGMENTS = 20_000_000;

export class TdmsReader {
  properties: TdmsProperties = {};
  readonly groups: TdmsGroupInfo[] = [];
  readonly warnings: { template: string; params: Params }[] = [];

  private readonly states: ChannelState[][] = [];
  private readonly byPath = new Map<string, ChannelState>();
  private readonly groupAt = new Map<string, number>();
  private readonly scalings = new Map<ChannelState, Scaling | null>();
  /** The table of text ends used last. */
  private ends: { at: number; ends: Uint32Array } | null = null;

  private constructor(private readonly src: TdmsSource) {}

  static open(src: TdmsSource): TdmsReader {
    const r = new TdmsReader(src);
    r.scan();
    return r;
  }

  private warn(template: string, params: Params = {}) {
    if (!this.warnings.some((w) => w.template === template)) this.warnings.push({ template, params });
  }

  // ---- segments

  private scan() {
    const { src } = this, refuse = () => new TdmsReadError("This is not a TDMS file. Such a file starts with the letters TDSm. (The older .tdm format is not read.)");
    if (src.size < 28) throw refuse();
    let active: Active[] = [];
    for (let at = 0, n = 0; at + 28 <= src.size && n < MAX_SEGMENTS; n++) {
      const h = src.read(at, 28), v = new DataView(h.buffer, h.byteOffset, h.length);
      const tag = String.fromCharCode(...h.subarray(0, 4));
      if (tag !== "TDSm") {
        if (tag === "TDSh") throw new TdmsReadError("This is a .tdms_index file. It has no samples: open the .tdms file beside it.");
        if (n === 0) throw refuse();
        this.warn("The file is damaged after {n} bytes. What stands before that is here.", { n: at });
        break;
      }
      const toc = v.getUint32(4, true), little = (toc & 0x40) === 0;
      const next = v.getBigUint64(12, little), raw = v.getBigUint64(20, little), unknown = 0xffffffffffffffffn;
      let end = next === unknown ? src.size : at + 28 + Number(next);
      const whole = next !== unknown && end <= src.size;
      if (!whole) {
        this.warn("The last part of the file was not finished. Its complete samples are here.");
        end = src.size;
      }
      const rawAt = raw === unknown ? end : Math.min(end, at + 28 + Number(raw));
      if (toc & 2) {
        try {
          active = this.metadata(new Cursor(src.read(at + 28, rawAt - at - 28), little), toc & 4 ? [] : active);
        } catch (e) {
          if (!(e instanceof RangeError)) throw e;
          this.warn("The file is damaged after {n} bytes. What stands before that is here.", { n: at });
          break;
        }
      }
      if (toc & 8 && end > rawAt) this.place(active, rawAt, end, (toc & 0x20) !== 0, !little, whole);
      if (end <= at) break;
      at = end;
    }
    for (const list of this.states) for (const s of list) this.finish(s);
  }

  private channel(path: string): ChannelState | null {
    const known = this.byPath.get(path);
    if (known) return known;
    const [group, name] = tdmsPath(path);
    if (group === undefined || name === undefined) return null;
    const g = this.group(group);
    const info: TdmsChannelInfo = { name, properties: {}, type: "", kind: "none", length: 0, unit: "", waveform: null, scaled: false };
    const state: ChannelState = { info, runs: [], lastIndex: null, group };
    this.groups[g]!.channels.push(info);
    this.states[g]!.push(state);
    this.byPath.set(path, state);
    return state;
  }

  private group(name: string): number {
    let i = this.groupAt.get(name);
    if (i === undefined) {
      i = this.groups.push({ name, properties: {}, channels: [] }) - 1;
      this.states.push([]);
      this.groupAt.set(name, i);
    }
    return i;
  }

  private metadata(c: Cursor, before: Active[]) {
    const active = before.slice();
    for (let left = c.u32(); left > 0; left--) {
      const path = c.text(), head = c.u32();
      const parts = tdmsPath(path), state = parts.length >= 2 ? this.channel(path) : null;
      let index: RawIndex | null = null;
      if (head === 0x1269 || head === 0x126a) index = this.daqmxIndex(c, head === 0x126a);
      else if (head !== 0xffffffff && head !== 0) {
        const type = c.u32(), dimension = c.u32(), count = c.u64();
        if (dimension !== 1) throw new RangeError();
        index = { type, count, bytes: type === 0x20 ? c.u64() : count * (SIZES[type] ?? 0), scalers: null, widths: [] };
        c.at += Math.max(0, head - (type === 0x20 ? 28 : 20)); // a longer index than this version of the format has
      } else if (head === 0) index = state?.lastIndex ?? null;
      const properties = state ? state.info.properties : parts.length === 1 ? this.groups[this.group(parts[0]!)]!.properties : this.properties;
      for (let n = c.u32(); n > 0; n--) { const name = c.text(); properties[name] = c.value(c.u32()); }
      if (!state) continue;
      if (index) state.lastIndex = index;
      // Without samples from here on, a channel still keeps its place in the order.
      const place = active.findIndex((a) => a.state === state);
      if (place < 0) active.push({ state, index }); else active[place] = { state, index };
    }
    return active;
  }

  private daqmxIndex(c: Cursor, digital: boolean): RawIndex {
    const type = c.u32(), dimension = c.u32(), count = c.u64();
    if (dimension !== 1) throw new RangeError();
    const scalers = Array.from({ length: c.u32() }, (): Scaler => {
      if (c.rest < 17) throw new RangeError();
      const t = DAQMX_TYPES[c.u32()], buffer = c.u32(), offset = c.u32();
      if (t === undefined) throw new RangeError();
      if (digital) c.u8(); else c.u32(); // format of the sample
      return { type: t, buffer, byte: digital ? offset >> 3 : offset, bit: digital ? offset & 7 : null, id: c.u32() };
    });
    const widths = Array.from({ length: c.u32() }, () => { if (c.rest < 4) throw new RangeError(); return c.u32(); });
    if (scalers.some((s) => s.buffer >= widths.length)) throw new RangeError();
    return { type, count, bytes: 0, scalers, widths };
  }

  /** Works out where the samples of a segment are. */
  private place(active: Active[], from: number, to: number, interleaved: boolean, big: boolean, whole: boolean) {
    const list = active.filter((a): a is Active & { index: RawIndex } => a.index !== null && a.index.count > 0);
    if (list.length === 0) return;
    const total = to - from, unknown = () => this.warn("Part of the data has a layout this page does not know. It is left out.");
    const add = (s: ChannelState, r: Omit<Run, "start" | "big">) => {
      if (r.count > 0 && r.chunks > 0) s.runs.push({ ...r, big, start: s.info.length });
      s.info.length += r.count * r.chunks;
    };

    if (list.some((a) => a.index.scalers)) { // DAQmx: one block of interleaved samples for each acquisition card
      const widths = list[0]!.index.widths, rows = widths.map(() => 0);
      const fits = ({ index: x }: { index: RawIndex }) => x.scalers !== null && x.scalers.length > 0 && x.widths.join() === widths.join()
        // A channel with a type of its own has one scaler, of that type.
        && (x.type === RAW_DAQMX || (x.scalers.length === 1 && x.scalers[0]!.type === x.type));
      if (!list.every(fits)) return unknown();
      for (const { index } of list) for (const s of index.scalers ?? []) rows[s.buffer] = Math.max(rows[s.buffer] ?? 0, index.count);
      const chunkBytes = widths.reduce((n, w, i) => n + w * rows[i]!, 0);
      if (chunkBytes === 0) return unknown();
      const buffers: number[] = [];
      widths.reduce((n, w, i) => { buffers.push(n); return n + w * rows[i]!; }, 0);
      const chunks = Math.floor(total / chunkBytes), rest = total - chunks * chunkBytes;
      for (const { state, index } of list) {
        add(state, { count: index.count, chunks, chunkBytes, at: from, stride: 0, buffers, index });
        const b = index.scalers![0]!.buffer, left = Math.floor(Math.max(0, rest - buffers[b]!) / widths[b]!);
        add(state, { count: Math.min(index.count, left), chunks: 1, chunkBytes, at: from + chunks * chunkBytes, stride: 0, buffers, index });
      }
      return;
    }

    if (interleaved && list.length > 1) { // one sample of each channel in turn
      const sizes = list.map((a) => SIZES[a.index.type] ?? 0), stride = sizes.reduce((a, b) => a + b, 0);
      if (sizes.includes(0) || list.some((a) => a.index.count !== list[0]!.index.count)) return unknown();
      const rows = Math.floor(total / stride);
      let at = from;
      list.forEach(({ state, index }, i) => { add(state, { count: rows, chunks: 1, chunkBytes: total, at, stride, buffers: [], index }); at += sizes[i]!; });
      return;
    }

    const chunkBytes = list.reduce((n, a) => n + a.index.bytes, 0);
    if (chunkBytes === 0) return unknown();
    const chunks = Math.floor(total / chunkBytes), rest = total - chunks * chunkBytes;
    // The last chunk may be shorter. In a finished segment every channel then has its
    // share of it; in one that was cut off, the channels at the end miss theirs.
    let at = from, short = from + chunks * chunkBytes;
    for (const { state, index } of list) {
      const size = SIZES[index.type] ?? 0;
      add(state, { count: index.count, chunks, chunkBytes, at, stride: size, buffers: [], index });
      if (rest > 0 && size) {
        const count = whole ? Math.floor((index.count * rest) / chunkBytes) : Math.min(index.count, Math.max(0, Math.floor((to - short) / size)));
        add(state, { count, chunks: 1, chunkBytes, at: short, stride: size, buffers: [], index });
        short += whole ? count * size : index.bytes;
      } else if (rest > 0) {
        if (short + index.bytes <= to) add(state, { count: index.count, chunks: 1, chunkBytes, at: short, stride: 0, buffers: [], index });
        short += index.bytes;
      }
      at += index.bytes;
    }
  }

  private finish(s: ChannelState) {
    const { info } = s, p = info.properties, index = s.runs[0]?.index ?? s.lastIndex;
    const type = index?.type;
    info.type = type === undefined ? "" : type === RAW_DAQMX && index!.scalers?.length === 1 ? NAMES[index!.scalers[0]!.type]! : NAMES[type] ?? `type ${type}`;
    info.kind = type === undefined ? "none" : type === 0x20 || type === 0x8000c || type === 0x10000d ? "text" : type === 0x44 ? "time" : "number";
    const unit = p["unit_string"] ?? p["NI_UnitDescription"];
    info.unit = typeof unit === "string" ? unit : "";
    const step = p["wf_increment"], offset = p["wf_start_offset"], start = p["wf_start_time"];
    if (typeof step === "number" && step > 0) {
      info.waveform = { step, offset: typeof offset === "number" && Number.isFinite(offset) ? offset : 0, start: typeof start === "object" && Number.isFinite(start.ms) ? start : null };
    }
    if (type === 11 || type === 0x1b || type === 0x4f) this.warn("Channels of the type {t} cannot be read here. Their values are empty.", { t: info.type });
    info.scaled = info.kind === "number" && this.scaling(s) !== null;
  }

  // ---- scaling

  /** The calculation from raw values to physical ones, or null where the file has none. */
  private scaling(s: ChannelState): Scaling | null {
    const known = this.scalings.get(s);
    if (known !== undefined) return known;
    const g = this.groups[this.groupAt.get(s.group)!]!;
    let out: Scaling | null = null;
    for (const p of [s.info.properties, g.properties, this.properties]) {
      const n = Number(p["NI_Number_Of_Scales"] ?? 0);
      if (!(n > 0 && n <= 1000) || p["NI_Scaling_Status"] === "scaled") continue;
      try {
        out = compileScaling(p, n);
      } catch (e) {
        if (!(e instanceof UnknownScale)) throw e;
        this.warn("The scaling “{t}” is not known here. Those channels show raw values.", { t: e.message });
      }
      break;
    }
    // Raw values of one scaler without any scaling are the values.
    if (!out && s.lastIndex?.type === RAW_DAQMX && s.lastIndex.scalers?.length) { const id = s.lastIndex.scalers[0]!.id; out = (raw) => raw(id); }
    this.scalings.set(s, out);
    return out;
  }

  // ---- values

  /** Samples `from` up to `from + count` of a channel, scaled. */
  read(group: number, channel: number, from: number, count: number): TdmsColumn {
    const s = this.states[group]![channel]!;
    from = Math.max(0, from);
    count = Math.max(0, Math.min(count, s.info.length - from));
    const type = s.lastIndex?.type ?? 0, scaling = s.info.kind === "number" ? this.scaling(s) : null;
    const out: TdmsColumn = { numbers: new Float64Array(count), texts: null, single: !scaling && (type === 9 || type === 0x19) };
    // The first run that reaches into the stretch.
    let lo = 0, hi = s.runs.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s.runs[mid]!.start <= from) lo = mid; else hi = mid - 1; }
    let done = 0;
    for (let r = lo; done < count && r < s.runs.length; r++) {
      const run = s.runs[r]!;
      for (let at = from + done - run.start; done < count && at < run.count * run.chunks; ) {
        const chunk = Math.floor(at / run.count), first = at - chunk * run.count, n = Math.min(run.count - first, count - done);
        this.chunk(run, chunk, first, n, out, done, scaling);
        done += n;
        at += n;
      }
    }
    return out;
  }

  private chunk(run: Run, chunk: number, first: number, n: number, out: TdmsColumn, to: number, scaling: Scaling | null) {
    const { index } = run, little = !run.big, base = run.at + chunk * run.chunkBytes;
    const text = (i: number, s: string) => { (out.texts ??= new Array<string | undefined>(out.numbers.length))[to + i] = s; };
    const STEP = 1 << 16; // samples at a time

    if (index.scalers) {
      const parts = index.scalers.map((s) => ({ ...s, at: base + run.buffers[s.buffer]!, width: index.widths[s.buffer]!, size: SIZES[s.type]! }));
      const values = new Float64Array(64);
      const raw: RawOf = (id) => (id < 64 ? values[id]! : NaN);
      for (let k = 0; k < n; k += STEP) {
        const m = Math.min(STEP, n - k);
        const views = parts.map((p) => { const b = this.src.read(p.at + (first + k) * p.width, m * p.width); return new DataView(b.buffer, b.byteOffset, b.length); });
        for (let i = 0; i < m; i++) {
          let single = NaN;
          if (index.type === 0x44) {
            const o = i * parts[0]!.width + parts[0]!.byte, v = views[0]!, x = o + 16 <= v.byteLength ? timeAt(v, o, little) : { ms: NaN, text: "" };
            out.numbers[to + k + i] = x.ms;
            text(k + i, x.text);
            continue;
          }
          parts.forEach((p, j) => {
            const o = i * p.width + p.byte, v = views[j]!;
            if (o + p.size > v.byteLength) { if (p.id < 64) values[p.id] = NaN; return; }
            const x = numberAt(v, o, p.type, little);
            single = p.bit === null ? Number(x) : (Number(x) >>> p.bit) & 1;
            if (p.id < 64) values[p.id] = single;
          });
          // A channel with a type of its own holds the value of its one scaler.
          out.numbers[to + k + i] = scaling ? scaling(index.type === RAW_DAQMX ? raw : () => single) : single;
        }
      }
      return;
    }

    if (index.type === 0x20) {
      const ends = this.textEnds(base, index.count, little), start = base + index.count * 4;
      for (let i = 0; i < n; i++) {
        const a = first + i === 0 ? 0 : ends[first + i - 1]!, b = ends[first + i] ?? a;
        out.numbers[to + i] = NaN;
        text(i, b > a && b <= index.bytes ? utf8.decode(this.src.read(start + a, b - a)) : "");
      }
      return;
    }

    const size = SIZES[index.type] ?? 0;
    if (!size) return void out.numbers.fill(NaN, to, to + n);
    let value = 0;
    const raw: RawOf = () => value;
    for (let k = 0; k < n; k += STEP) {
      const m = Math.min(STEP, n - k), b = this.src.read(base + (first + k) * run.stride, (m - 1) * run.stride + size);
      const v = new DataView(b.buffer, b.byteOffset, b.length);
      for (let i = 0; i < m; i++) {
        const o = i * run.stride, place = to + k + i;
        if (o + size > b.length) { out.numbers[place] = NaN; continue; }
        if (index.type === 0x44) { const x = timeAt(v, o, little); out.numbers[place] = x.ms; text(k + i, x.text); }
        else if (index.type === 0x8000c || index.type === 0x10000d) {
          const half = size / 2, t = half === 4 ? 9 : 10, im = numberAt(v, o + half, t, little) as number;
          out.numbers[place] = NaN;
          text(k + i, `${short(numberAt(v, o, t, little) as number, half === 4)}${im < 0 ? "-" : "+"}${short(Math.abs(im), half === 4)}i`);
        } else {
          const x = numberAt(v, o, index.type, little);
          value = Number(x);
          if (scaling) value = scaling(raw);
          else if (typeof x === "bigint") text(k + i, String(x));
          out.numbers[place] = value;
        }
      }
    }
  }

  private textEnds(at: number, count: number, little: boolean): Uint32Array {
    if (this.ends?.at === at) return this.ends.ends;
    const b = this.src.read(at, count * 4), v = new DataView(b.buffer, b.byteOffset, b.length);
    const ends = Uint32Array.from({ length: b.length >> 2 }, (_, i) => v.getUint32(i * 4, little));
    this.ends = { at, ends };
    return ends;
  }
}

// ---------------------------------------------------------------------------
// NI's scalings: a chain, each link with the number of the link it starts from

class UnknownScale extends Error {}

const TC: Record<number, ThermocoupleType> = { 10047: "B", 10055: "E", 10072: "J", 10073: "K", 10077: "N", 10082: "R", 10085: "S", 10086: "T" };
const CURRENT = 10134, VOLTAGE = 10322;

function compileScaling(p: TdmsProperties, count: number): Scaling {
  const links: ((raw: RawOf) => number)[] = [];
  const num = (name: string, otherwise?: number): number => {
    const v = p[name] ?? otherwise;
    if (typeof v !== "number") throw new UnknownScale(name);
    return v;
  };
  for (let i = 0; i < count; i++) {
    const kind = p[`NI_Scale[${i}]_Scale_Type`], key = (s: string) => `NI_Scale[${i}]_${String(kind)}_${s}`;
    // A source is a link before this one; anything else stands for the raw value.
    const from = (name = "Input_Source"): Scaling => { const n = num(key(name), RAW_DAQMX); return n < i ? links[n]! : (raw) => raw(-1); };
    if (kind === undefined) { links.push((raw) => raw(i)); continue; } // a raw value of DAQmx, by its number
    switch (kind) {
      case "Linear": {
        const slope = num(key("Slope")), offset = num(key("Y_Intercept")), x = from();
        links.push((raw) => x(raw) * slope + offset);
        break;
      }
      case "Polynomial": {
        const c = Array.from({ length: Math.min(1000, num(key("Coefficients_Size"), 4)) }, (_, k) => num(key(`Coefficients[${k}]`))), x = from();
        links.push((raw) => { const v = x(raw); let y = 0; for (let k = c.length - 1; k >= 0; k--) y = y * v + c[k]!; return y; });
        break;
      }
      case "Table": {
        const n = num(key("Pre_Scaled_Values_Size")), pairs = Array.from({ length: Math.min(1e5, n) }, (_, k) => [num(key(`Pre_Scaled_Values[${k}]`)), num(key(`Scaled_Values[${k}]`))] as const).sort((a, b) => a[0] - b[0]), x = from();
        if (pairs.length === 0) throw new UnknownScale("Table");
        links.push((raw) => {
          const v = x(raw), last = pairs.length - 1;
          if (v <= pairs[0]![0]) return pairs[0]![1];
          if (v >= pairs[last]![0]) return pairs[last]![1];
          let lo = 0, hi = last;
          while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pairs[mid]![0] <= v) lo = mid; else hi = mid; }
          const [a, ya] = pairs[lo]!, [b, yb] = pairs[hi]!;
          return ya + ((v - a) * (yb - ya)) / (b - a);
        });
        break;
      }
      case "Thermocouple": {
        const type = TC[num(key("Thermocouple_Type"), 10072)], back = num(key("Scaling_Direction"), 0) === 1, x = from();
        if (!type) throw new UnknownScale("Thermocouple");
        links.push((raw) => { // the voltage is in microvolts
          if (back) { const r = tcVoltage(type, x(raw)); return r.ok ? r.millivolts * 1000 : NaN; }
          const r = tcTemperature(type, x(raw) / 1000);
          return r.ok ? r.celsius : NaN;
        });
        break;
      }
      case "RTD": {
        const current = num(key("Current_Excitation")), r0 = num(key("R0_Nominal_Resistance")), a = num(key("A")), b = num(key("B")), c = num(key("C"));
        const lead = leadResistance(CURRENT, num(key("Resistance_Configuration")), num(key("Lead_Wire_Resistance"))), x = from();
        links.push((raw) => rtdTemperature(x(raw) / current - lead, r0, a, b, c));
        break;
      }
      case "Thermistor": {
        const type = num(key("Excitation_Type")), excitation = num(key("Excitation_Value")), r1 = num(key("R1_Reference_Resistance"));
        const a = num(key("A")), b = num(key("B")), c = num(key("C")), offset = num(key("Temperature_Offset"));
        const lead = leadResistance(type, num(key("Resistance_Configuration")), num(key("Lead_Wire_Resistance"))), x = from();
        if (type !== CURRENT && type !== VOLTAGE) throw new UnknownScale("Thermistor");
        links.push((raw) => {
          const v = x(raw), ln = Math.log((type === CURRENT ? v / excitation : r1 / (excitation / v - 1)) - lead);
          return 1 / (a + b * ln + c * ln ** 3) - offset; // Steinhart-Hart
        });
        break;
      }
      case "Strain": {
        const f = strain(num(key("Configuration")), num(key("Poisson_Ratio")), num(key("Gage_Factor")), num(key("Voltage_Excitation")),
          num(key("Bridge_Shunt_Calibration_Gain_Adjustment")), 1 + num(key("Lead_Wire_Resistance")) / num(key("Gage_Resistance")));
        const zero = num(key("Initial_Bridge_Voltage")), x = from();
        links.push((raw) => f(x(raw) - zero));
        break;
      }
      case "Add":
      case "Subtract": {
        const left = from("Left_Operand_Input_Source"), right = from("Right_Operand_Input_Source");
        // The right one minus the left one, as NI's add-in for Excel does it too.
        links.push(kind === "Add" ? (raw) => left(raw) + right(raw) : (raw) => right(raw) - left(raw));
        break;
      }
      case "AdvancedAPI": links.push(from()); break;
      default: throw new UnknownScale(String(kind));
    }
  }
  return links[count - 1]!;
}

/** What the wires add to the resistance measured, by their number: both of two, one of three, none of four. */
function leadResistance(excitation: number, wires: number, lead: number): number {
  return wires === 3 ? lead : wires === 2 && excitation === CURRENT ? 2 * lead : 0;
}

/** Callendar-Van Dusen, solved for the temperature. */
function rtdTemperature(r: number, r0: number, a: number, b: number, c: number): number {
  const quadratic = (-a + Math.sqrt(a * a - 4 * b * (1 - r / r0))) / (2 * b);
  if (r >= r0 || !(r > 0)) return quadratic;
  let t = quadratic; // below zero the term with C counts: a few steps of Newton's method
  for (let i = 0; i < 20; i++) {
    const f = r0 * (1 + a * t + b * t * t + c * (t - 100) * t ** 3) - r, d = r0 * (a + 2 * b * t + c * (4 * t ** 3 - 300 * t * t)), step = f / d;
    t -= step;
    if (Math.abs(step) < 1e-12) break;
  }
  return t;
}

/** From the voltage of a Wheatstone bridge to strain, for NI's bridge types. `g` is the gage factor, `nu` Poisson's ratio. */
function strain(configuration: number, nu: number, g: number, excitation: number, gain: number, lead: number): (v: number) => number {
  // vr is the bridge voltage per volt of excitation.
  switch (configuration) {
    case 10183: return (v) => (-gain * v) / excitation / g; // full bridge I
    case 10184: return (v) => (-gain * 2 * v) / excitation / (g * (1 + nu)); // full bridge II
    case 10185: return (v) => { const vr = v / excitation; return (-2 * gain * vr) / (g * (1 + nu + vr * (1 - nu))); }; // full bridge III
    case 10188: return (v) => { const vr = v / excitation; return (-4 * gain * lead * vr) / (g * (1 + nu + 2 * vr * (1 - nu))); }; // half bridge I
    case 10189: return (v) => (-2 * gain * lead * v) / excitation / g; // half bridge II
    case 10271:
    case 10272: return (v) => { const vr = v / excitation; return (-4 * gain * lead * vr) / (g * (1 + 2 * vr)); }; // quarter bridge
    default: throw new UnknownScale("Strain");
  }
}

// ---------------------------------------------------------------------------
// Text and tables

function short(x: number, single: boolean): string {
  if (!single || !Number.isFinite(x) || Number.isInteger(x)) return String(x);
  for (let p = 6; p < 9; p++) { const s = Number(x.toPrecision(p)); if (Math.fround(s) === x) return String(s); }
  return String(Number(x.toPrecision(9)));
}

/** Sample `i` of a column as text. */
export const tdmsText = (c: TdmsColumn, i: number): string => c.texts?.[i] ?? short(c.numbers[i]!, c.single);

export const tdmsValueText = (v: TdmsValue): string => (typeof v === "object" ? v.text : String(v));

export interface TdmsPick { group: number; channel: number }
export type TdmsTimeColumn = "none" | "seconds" | "clock";

/** A cell of a table. For a time, both forms. */
export type TdmsCell = string | number | null | { ms: number; text: string };

export interface TdmsTable { heads: string[]; rows: number; cells: () => Generator<TdmsCell[]> }

const CHUNK = 1 << 14;

/**
 * The picked channels side by side. With a time column, one stands in front of
 * the first channel, and again before a channel that was sampled differently.
 */
export function tdmsTable(f: TdmsReader, picks: TdmsPick[], time: TdmsTimeColumn, withGroup: boolean, from = 0, to = Infinity): TdmsTable {
  type Part = { kind: "time"; w: TdmsWaveform; length: number } | { kind: "channel"; pick: TdmsPick; info: TdmsChannelInfo };
  const parts: Part[] = [], heads: string[] = [];
  let last = "";
  for (const pick of picks) {
    const g = f.groups[pick.group]!, info = g.channels[pick.channel]!, w = info.waveform;
    const key = w ? `${w.step}/${w.offset}/${time === "clock" ? w.start?.ms : ""}` : "";
    if (time !== "none" && w && key !== last && (time === "seconds" || w.start)) {
      // It goes on as far as the longest channel that shares it.
      const shares = picks.map((p) => f.groups[p.group]!.channels[p.channel]!).filter((c) => c.waveform && c.waveform.step === w.step && c.waveform.offset === w.offset);
      parts.push({ kind: "time", w, length: Math.max(...shares.map((c) => c.length)) });
      heads.push(time === "clock" ? "Time (UTC)" : "Time [s]");
      last = key;
    }
    parts.push({ kind: "channel", pick, info });
    heads.push(`${withGroup ? `${g.name}/` : ""}${info.name}${info.unit ? ` [${info.unit}]` : ""}`);
  }
  const rows = Math.max(0, Math.min(to, Math.max(0, ...picks.map((p) => f.groups[p.group]!.channels[p.channel]!.length))) - from);
  function* cells(): Generator<TdmsCell[]> {
    for (let at = 0; at < rows; at += CHUNK) {
      const n = Math.min(CHUNK, rows - at), first = from + at;
      const columns = parts.map((p) => (p.kind === "channel" ? f.read(p.pick.group, p.pick.channel, first, n) : null));
      for (let i = 0; i < n; i++) {
        yield parts.map((p, k): TdmsCell => {
          if (p.kind === "time") {
            if (first + i >= p.length) return null;
            const s = p.w.offset + (first + i) * p.w.step;
            if (time !== "clock") return Number(s.toPrecision(15));
            const us = Math.round((p.w.start!.ms + s * 1000) * 1000), ms = us / 1000;
            return Math.abs(ms) < 8.64e15 ? { ms, text: `${new Date(Math.floor(us / 1e6) * 1000).toISOString().slice(0, 19).replace("T", " ")}.${String(((us % 1e6) + 1e6) % 1e6).padStart(6, "0")}` } : null;
          }
          const c = columns[k]!;
          if (i >= c.numbers.length) return null;
          const text = c.texts?.[i], x = c.numbers[i]!;
          if (text !== undefined) return p.info.kind === "time" ? { ms: x, text } : text;
          return Number.isFinite(x) ? (c.single ? Number(short(x, true)) : x) : String(x);
        });
      }
    }
  }
  return { heads, rows, cells };
}

/** Every property of the file, its groups and channels. */
export function tdmsPropertyRows(f: TdmsReader): string[][] {
  const rows = [["Group", "Channel", "Property", "Value"]];
  const add = (group: string, channel: string, p: TdmsProperties) => { for (const [k, v] of Object.entries(p)) rows.push([group, channel, k, tdmsValueText(v)]); };
  add("", "", f.properties);
  for (const g of f.groups) {
    add(g.name, "", g.properties);
    for (const c of g.channels) add(g.name, c.name, c.properties);
  }
  return rows;
}
