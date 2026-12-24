// STDF V4 reader (Standard Test Data Format, semiconductor test). Pure TS, no DOM.
//
// The bytes are handed over in pieces (push), so a file can come from disk or
// out of a gzip stream without ever being in memory as a whole. What stays is
// the lot, its parts, and for each test the results in columns.
//
// Written from the STDF V4 specification (Teradyne, 1995) and checked against
// pystdf, an independent reader (see stdf.test.ts). STDF V3 and the V4-2007
// scan records are not read.

type Params = Record<string, string | number>;

/** `template` keeps {placeholders} so that a page can translate it. */
export class StdfError extends Error {
  constructor(readonly template: string, readonly params: Params = {}) {
    super(template.replace(/\{(\w+)\}/g, (all, k: string) => (k in params ? String(params[k]) : all)));
    this.name = "StdfError";
  }
}

export interface StdfPart {
  id: string;
  head: number;
  site: number;
  /** Position in `wafers`; -1 for packaged parts. */
  wafer: number;
  /** Position on the wafer, or null when there is none. */
  x: number | null;
  y: number | null;
  hardBin: number;
  softBin: number | null;
  /** Null when the tester gave no verdict. */
  passed: boolean | null;
  /** The test was stopped or went wrong. */
  abnormal: boolean;
  /** Replaces an earlier result of the same part, by its identifier or its place. */
  retest: boolean;
  /** Milliseconds; 0 when the tester did not measure it. */
  time: number;
  tests: number;
}

/** A growing list of numbers. */
class Column {
  private data: Float32Array | Uint32Array;
  length = 0;
  constructor(private readonly kind: "float" | "count") { this.data = kind === "float" ? new Float32Array(16) : new Uint32Array(16); }
  push(v: number) {
    if (this.length === this.data.length) {
      const b = this.kind === "float" ? new Float32Array(this.length * 2) : new Uint32Array(this.length * 2);
      b.set(this.data);
      this.data = b;
    }
    this.data[this.length++] = v;
  }
  at(i: number): number { return this.data[i]!; }
}

export type StdfKind = "parametric" | "functional";

export class StdfTest {
  unit = "";
  low: number | null = null;
  high: number | null = null;
  executed = 0;
  failed = 0;
  /** One entry for each run: the part it belongs to, its value (NaN = none) and 1 for a failure. */
  readonly parts = new Column("count");
  readonly values = new Column("float");
  readonly fails = new Column("count");
  constructor(readonly number: number, public name: string, readonly kind: StdfKind, /** Of a test with several results. */ readonly pin: string) {}
}

export interface StdfBin { number: number; name: string; count: number; passed: boolean | null }

export interface StdfWafer { id: string; parts: number; good: number }

export interface StdfLot {
  lot: string; sublot: string; part: string; program: string; revision: string; tester: string; testerType: string;
  operator: string; flow: string; temperature: string; package: string; process: string; facility: string;
  /** Seconds since 1970 by the clock of the tester, which is usually local time. */
  started: number; finished: number;
}

const slot = (head: number, site: number) => head * 256 + site;
const SHORT_HEAD = 4;

interface Reader { v: DataView; b: Uint8Array; at: number; end: number }

export class StdfFile {
  lot: StdfLot = {
    lot: "", sublot: "", part: "", program: "", revision: "", tester: "", testerType: "", operator: "", flow: "", temperature: "", package: "", process: "", facility: "", started: 0, finished: 0,
  };
  readonly parts: StdfPart[] = [];
  readonly tests: StdfTest[] = [];
  readonly wafers: StdfWafer[] = [];
  /** Which way the flat or notch of the wafer points: U, D, L, R, or empty. */
  flat = "";
  /** Which way coordinates grow. */
  positiveX = "R";
  positiveY = "U";
  /** Lines of text the test program wrote. */
  readonly texts: string[] = [];
  /** Records of each type, for example { PTR: 1200 }. */
  readonly records: Record<string, number> = {};
  /** The file ends before its last record (MRR). */
  cut = false;
  damaged = 0;

  private little = true;
  private known = false;
  private rest = new Uint8Array(0);
  private done = false;
  private readonly binNames = { hard: new Map<number, { name: string; passed: boolean | null }>(), soft: new Map<number, { name: string; passed: boolean | null }>() };
  private readonly running = new Map<number, number>();
  private readonly byKey = new Map<string, StdfTest>();
  /** The first name seen for a number, which later records may leave out. */
  private readonly firstName = new Map<string, string>();
  private readonly pins = new Map<number, string>();
  private readonly multi = new Map<string, number[]>();
  private readonly openWafer = new Map<number, number>();
  private readonly places = new Map<string, number>();

  // ---- the stream of records

  push(chunk: Uint8Array) {
    let b = chunk;
    if (this.rest.length) {
      b = new Uint8Array(this.rest.length + chunk.length);
      b.set(this.rest);
      b.set(chunk, this.rest.length);
    }
    let at = 0;
    const v = new DataView(b.buffer, b.byteOffset, b.length);
    if (!this.known) {
      if (b.length < 6) { this.rest = b.slice(); return; }
      // The first record, FAR, is always two bytes long and says which way round numbers are written.
      if (b[2] !== 0 || b[3] !== 10) throw new StdfError("This is not an STDF file. Such a file starts with a file attributes record (FAR).");
      this.little = b[0] === 2;
      if (!this.little && b[1] !== 2) throw new StdfError("This STDF file comes from a VAX computer. Its numbers cannot be read here.");
      if (b[5] !== 4) throw new StdfError("This is STDF version {n}. Only version 4 is read here.", { n: b[5]! });
      this.known = true;
    }
    while (at + SHORT_HEAD <= b.length) {
      const length = v.getUint16(at, this.little), end = at + SHORT_HEAD + length;
      if (end > b.length) break;
      const type = b[at + 2]! * 256 + b[at + 3]!;
      try {
        this.record(type, { v, b, at: at + SHORT_HEAD, end });
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        this.damaged++; // a record shorter than what it must hold
      }
      at = end;
    }
    this.rest = b.slice(at);
  }

  finish() {
    if (!this.known) throw new StdfError("This is not an STDF file. Such a file starts with a file attributes record (FAR).");
    if (this.rest.length > 0 || !this.done) this.cut = true;
    this.rest = new Uint8Array(0);
  }

  // ---- fields. A record may end early: what is missing has its default.

  private u1 = (r: Reader) => { if (r.at + 1 > r.end) throw new RangeError(); return r.b[r.at++]!; };
  private u2 = (r: Reader) => { if (r.at + 2 > r.end) throw new RangeError(); const x = r.v.getUint16(r.at, this.little); r.at += 2; return x; };
  private i2 = (r: Reader) => { if (r.at + 2 > r.end) throw new RangeError(); const x = r.v.getInt16(r.at, this.little); r.at += 2; return x; };
  private u4 = (r: Reader) => { if (r.at + 4 > r.end) throw new RangeError(); const x = r.v.getUint32(r.at, this.little); r.at += 4; return x; };
  private r4 = (r: Reader) => { if (r.at + 4 > r.end) throw new RangeError(); const x = r.v.getFloat32(r.at, this.little); r.at += 4; return x; };
  private cn = (r: Reader) => {
    if (r.at >= r.end) return "";
    const n = r.b[r.at++]!, to = Math.min(r.end, r.at + n);
    const s = latin1.decode(r.b.subarray(r.at, to));
    r.at = to;
    return s.replace(/\0+$/, "").trim();
  };
  private c1 = (r: Reader) => (r.at < r.end ? String.fromCharCode(r.b[r.at++]!).trim() : "");
  private more = (r: Reader, n = 1) => r.at + n <= r.end;

  private count(name: string) { this.records[name] = (this.records[name] ?? 0) + 1; }

  private record(type: number, r: Reader) {
    const { u1, u2, i2, u4, r4, cn, c1 } = this;
    switch (type) {
      case 0x000a: return this.count("FAR");
      case 0x010a: { // MIR
        this.count("MIR");
        u4(r);
        this.lot.started = u4(r);
        u1(r); c1(r); c1(r); c1(r); u2(r); c1(r);
        const l = this.lot;
        l.lot = cn(r); l.part = cn(r); l.tester = cn(r); l.testerType = cn(r); l.program = cn(r); l.revision = cn(r); l.sublot = cn(r); l.operator = cn(r);
        cn(r); cn(r); cn(r); // name and version of the tester's software, test code
        l.temperature = cn(r); cn(r); cn(r); l.package = cn(r); cn(r); cn(r); l.facility = cn(r); cn(r); l.process = cn(r); cn(r); cn(r); cn(r); l.flow = cn(r);
        return;
      }
      case 0x0114: // MRR, the last record
        this.count("MRR");
        this.done = true;
        this.lot.finished = u4(r);
        return;
      case 0x0128: // HBR
      case 0x0132: { // SBR
        const hard = type === 0x0128;
        this.count(hard ? "HBR" : "SBR");
        u1(r); u1(r);
        const n = u2(r);
        u4(r);
        const flag = c1(r), name = cn(r), map = hard ? this.binNames.hard : this.binNames.soft, old = map.get(n);
        map.set(n, { name: name || old?.name || "", passed: flag === "P" ? true : flag === "F" ? false : old?.passed ?? null });
        return;
      }
      case 0x013c: { // PMR
        this.count("PMR");
        const i = u2(r);
        u2(r);
        const channel = cn(r), physical = cn(r), logical = cn(r);
        this.pins.set(i, logical || physical || channel);
        return;
      }
      case 0x020a: { // WIR
        this.count("WIR");
        const head = u1(r);
        u1(r); u4(r);
        this.openWafer.set(head, this.wafers.push({ id: cn(r), parts: 0, good: 0 }) - 1);
        return;
      }
      case 0x0214: this.count("WRR"); this.openWafer.delete(u1(r)); return;
      case 0x021e: // WCR
        this.count("WCR");
        r4(r); r4(r); r4(r); u1(r);
        this.flat = c1(r);
        i2(r); i2(r);
        this.positiveX = c1(r) === "L" ? "L" : "R";
        this.positiveY = c1(r) === "D" ? "D" : "U";
        return;
      case 0x050a: { // PIR
        this.count("PIR");
        const head = u1(r), site = u1(r);
        this.running.set(slot(head, site), this.parts.push({
          id: "", head, site, wafer: this.openWafer.get(head) ?? this.openWafer.get(255) ?? -1, x: null, y: null, hardBin: 65535, softBin: null, passed: null, abnormal: false, retest: false, time: 0, tests: 0,
        }) - 1);
        return;
      }
      case 0x0514: return this.partDone(r);
      case 0x0a1e: { // TSR: names of tests that ran without one
        this.count("TSR");
        u1(r); u1(r); const kind = c1(r), n = u4(r);
        u4(r); u4(r); u4(r);
        const name = cn(r);
        if (name) for (const t of this.tests) if (t.number === n && !t.name && (kind === "F") === (t.kind === "functional")) t.name = name;
        return;
      }
      case 0x0f0a: return this.parametric(r);
      case 0x0f0f: return this.several(r);
      case 0x0f14: return this.functional(r);
      case 0x321e: { // DTR
        this.count("DTR");
        if (this.texts.length < 5000) this.texts.push(cn(r));
        return;
      }
      default: this.count(NAMES[type] ?? `${type >> 8}/${type & 255}`);
    }
  }

  private partDone(r: Reader) {
    const { u1, u2, i2, u4, cn } = this;
    this.count("PRR");
    const head = u1(r), site = u1(r), flag = u1(r), tests = u2(r), hard = u2(r);
    const soft = this.more(r, 2) ? u2(r) : 65535, x = this.more(r, 2) ? i2(r) : -32768, y = this.more(r, 2) ? i2(r) : -32768, time = this.more(r, 4) ? u4(r) : 0;
    const key = slot(head, site);
    let i = this.running.get(key);
    if (i === undefined) i = this.parts.push({ id: "", head, site, wafer: -1, x: null, y: null, hardBin: hard, softBin: null, passed: null, abnormal: false, retest: false, time: 0, tests: 0 }) - 1;
    this.running.delete(key);
    const p = this.parts[i]!;
    p.id = cn(r);
    p.x = x === -32768 ? null : x;
    p.y = y === -32768 ? null : y;
    p.hardBin = hard;
    p.softBin = soft === 65535 ? null : soft;
    p.passed = flag & 0x10 ? null : (flag & 0x08) === 0;
    p.abnormal = (flag & 0x04) !== 0;
    p.time = time;
    p.tests = tests;
    // Bit 0: the same identifier again; bit 1: the same place on the wafer again.
    p.retest = (flag & 0x03) !== 0;
    const w = this.wafers[p.wafer];
    if (w) { w.parts++; if (p.passed) w.good++; }
  }

  private test(number: number, name: string, kind: StdfKind, pin = ""): StdfTest {
    const base = `${kind}/${number}/${pin}`;
    if (!name) name = this.firstName.get(base) ?? "";
    else if (!this.firstName.has(base)) this.firstName.set(base, name);
    // One number with two texts is two tests.
    const key = `${base}/${name}`;
    let t = this.byKey.get(key);
    if (!t) {
      t = new StdfTest(number, name, kind, pin);
      this.byKey.set(key, t);
      this.tests.push(t);
    }
    return t;
  }

  private result(t: StdfTest, head: number, site: number, value: number, flag: number) {
    // Bit 4: the test was not run at all.
    if (flag & 0x10) return;
    const failed = (flag & 0x40) === 0 && (flag & 0x80) !== 0;
    t.executed++;
    if (failed) t.failed++;
    t.parts.push(this.running.get(slot(head, site)) ?? 0xffffffff);
    t.values.push(value);
    t.fails.push(failed ? 1 : 0);
  }

  private parametric(r: Reader) {
    const { u1, u4, r4, cn } = this;
    this.count("PTR");
    const n = u4(r), head = u1(r), site = u1(r), flag = u1(r);
    u1(r);
    const value = this.more(r, 4) ? r4(r) : NaN, name = cn(r);
    cn(r);
    const t = this.test(n, name, "parametric");
    this.limits(r, t);
    this.result(t, head, site, flag & 0x02 ? NaN : value, flag);
  }

  /** Optional fields: they need to stand only in the first record of a test. */
  private limits(r: Reader, t: StdfTest, between?: () => void) {
    const { u1, r4, cn } = this;
    if (!this.more(r)) return;
    const opt = u1(r);
    if (!this.more(r, 3)) return;
    r.at += 3; // powers of ten for display: the values here stay in the unit of the file
    const low = this.more(r, 4) ? r4(r) : null, high = this.more(r, 4) ? r4(r) : null;
    between?.();
    const unit = cn(r), first = t.executed === 0;
    // Bits 4 and 5: use the limits given before. Bits 6 and 7: there is none.
    if (!(opt & 0x10)) t.low = opt & 0x40 ? null : low; else if (first && !(opt & 0x40)) t.low = null;
    if (!(opt & 0x20)) t.high = opt & 0x80 ? null : high; else if (first && !(opt & 0x80)) t.high = null;
    if (unit) t.unit = unit;
  }

  /** MPR: one test with a result for each of several pins. */
  private several(r: Reader) {
    const { u1, u2, u4, r4, cn } = this;
    this.count("MPR");
    const n = u4(r), head = u1(r), site = u1(r), flag = u1(r);
    u1(r);
    const states = u2(r), results = u2(r);
    r.at += Math.ceil(states / 2);
    if (r.at + results * 4 > r.end) throw new RangeError();
    const values = Array.from({ length: results }, () => r4(r)), name = cn(r);
    cn(r);
    const key = `${n}/${name || this.firstName.get(`mpr/${n}`) || ""}`;
    if (name && !this.firstName.has(`mpr/${n}`)) this.firstName.set(`mpr/${n}`, name);
    // Limits, unit and pins come after the results, but name them.
    const shared = new StdfTest(n, name, "parametric", "");
    let pins = this.multi.get(key);
    const at = r.at;
    if (this.more(r)) {
      const probe: Reader = { ...r, at };
      this.limits(probe, shared, () => {
        probe.at += 8; // start and step of a swept condition
        if (states && probe.at + states * 2 <= probe.end) {
          const list = Array.from({ length: states }, () => this.u2(probe));
          this.multi.set(key, (pins = list));
        }
      });
    }
    const hasLimits = this.more(r, 12) ? r.b[at]! : 0xff;
    values.forEach((value, i) => {
      const pin = pins?.[i] !== undefined && pins.length === results ? this.pins.get(pins[i]!) || `#${pins[i]}` : `#${i + 1}`;
      const t = this.test(n, name, "parametric", pin);
      if (!(hasLimits & 0x10)) t.low = shared.low;
      if (!(hasLimits & 0x20)) t.high = shared.high;
      if (shared.unit) t.unit = shared.unit;
      this.result(t, head, site, flag & 0x02 ? NaN : value, flag);
    });
  }

  private functional(r: Reader) {
    const { u1, u2, u4, cn } = this;
    this.count("FTR");
    const n = u4(r), head = u1(r), site = u1(r), flag = u1(r);
    let name = "";
    // Everything after the flag may be missing.
    if (this.more(r, 1 + 4 * 6 + 2 + 4)) {
      u1(r);
      r.at += 26; // cycle, addresses and offsets of the vector
      const returned = u2(r), programmed = u2(r);
      r.at += returned * 2 + Math.ceil(returned / 2) + programmed * 2 + Math.ceil(programmed / 2);
      if (this.more(r, 2)) { const bits = u2(r); r.at += Math.ceil(bits / 8); } // failing pins
      cn(r); cn(r); cn(r);
      name = cn(r);
    }
    this.result(this.test(n, name, "functional"), head, site, NaN, flag);
  }

  // ---- figures

  bins(kind: "hard" | "soft"): StdfBin[] {
    const counts = new Map<number, number>(), verdict = new Map<number, boolean | null>();
    for (const p of this.parts) {
      const n = kind === "hard" ? p.hardBin : p.softBin;
      if (n === null || (kind === "hard" && n === 65535)) continue;
      counts.set(n, (counts.get(n) ?? 0) + 1);
      if (p.passed !== null) verdict.set(n, p.passed);
    }
    const names = this.binNames[kind];
    return [...counts].map(([number, count]) => ({ number, count, name: names.get(number)?.name ?? "", passed: names.get(number)?.passed ?? verdict.get(number) ?? null }))
      .sort((a, b) => b.count - a.count || a.number - b.number);
  }
}

const latin1 = new TextDecoder("latin1");

const NAMES: Record<number, string> = {
  0x0014: "ATR", 0x011e: "PCR", 0x013e: "PGR", 0x013f: "PLR", 0x0146: "RDR", 0x0150: "SDR", 0x140a: "BPS", 0x1414: "EPS", 0x320a: "GDR",
};

// ---------------------------------------------------------------------------
// Statistics

export interface StdfFigures { count: number; mean: number; deviation: number; low: number; high: number; cpk: number }

/** Mean, sample deviation and Cpk of the values of a test, over all parts. */
export function figures(t: StdfTest): StdfFigures {
  let n = 0, mean = 0, m2 = 0, low = Infinity, high = -Infinity;
  for (let i = 0; i < t.values.length; i++) {
    const x = t.values.at(i);
    if (!Number.isFinite(x)) continue;
    n++;
    const d = x - mean;
    mean += d / n;
    m2 += d * (x - mean);
    if (x < low) low = x;
    if (x > high) high = x;
  }
  const s = n > 1 ? Math.sqrt(m2 / (n - 1)) : NaN;
  const upper = t.high !== null ? (t.high - mean) / (3 * s) : Infinity, lower = t.low !== null ? (mean - t.low) / (3 * s) : Infinity;
  const cpk = Math.min(upper, lower);
  return { count: n, mean: n ? mean : NaN, deviation: s, low: n ? low : NaN, high: n ? high : NaN, cpk: Number.isFinite(cpk) ? cpk : NaN };
}

/** Counts of values in equal steps from `from` to `to`; values outside go into the first or last step. */
export function histogram(t: StdfTest, from: number, to: number, steps: number): Uint32Array {
  const out = new Uint32Array(steps);
  for (let i = 0; i < t.values.length; i++) {
    const x = t.values.at(i);
    if (Number.isFinite(x)) out[Math.max(0, Math.min(steps - 1, Math.floor(((x - from) / (to - from || 1)) * steps)))]!++;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tables

/** The shortest decimal that reads back as the same 32-bit float. */
export function shortFloat(x: number): number {
  if (!Number.isFinite(x) || Number.isInteger(x)) return x;
  for (let p = 6; p < 9; p++) { const s = Number(x.toPrecision(p)); if (Math.fround(s) === x) return s; }
  return Number(x.toPrecision(9));
}

export const testTitle = (t: StdfTest) => `${t.number}${t.name ? ` ${t.name}` : ""}${t.pin ? ` [${t.pin}]` : ""}${t.unit ? ` (${t.unit})` : ""}`;

export type StdfCell = string | number | null;

/** One row for each part, one column for each test. Two extra rows under the heading hold the limits. */
export function* partTable(f: StdfFile): Generator<StdfCell[]> {
  const heads = ["Part", "Part ID", "Wafer", "X", "Y", "Head", "Site", "Hard bin", "Soft bin", "Result", "Retest", "Test time [ms]"];
  yield [...heads, ...f.tests.map(testTitle)];
  const gap = heads.slice(1).map(() => null);
  const n = (x: number | null) => (x === null ? null : shortFloat(x));
  yield ["Low limit", ...gap, ...f.tests.map((t) => n(t.low))];
  yield ["High limit", ...gap, ...f.tests.map((t) => n(t.high))];
  // The runs of a test follow the order of the parts nearly always. Where parts run side by side they do not, so go by part.
  const order = f.tests.map((t) => {
    const at = new Int32Array(f.parts.length).fill(-1);
    for (let i = 0; i < t.parts.length; i++) { const p = t.parts.at(i); if (p < at.length) at[p] = i; } // the last run counts
    return at;
  });
  for (let i = 0; i < f.parts.length; i++) {
    const p = f.parts[i]!;
    yield [
      i + 1, p.id, f.wafers[p.wafer]?.id ?? "", p.x, p.y, p.head, p.site, p.hardBin === 65535 ? null : p.hardBin, p.softBin, p.passed === null ? "" : p.passed ? "pass" : "fail", p.retest ? "yes" : "", p.time || null,
      ...f.tests.map((t, k) => {
        const r = order[k]![i]!;
        if (r < 0) return null;
        if (t.kind === "functional") return t.fails.at(r) ? "fail" : "pass";
        const x = t.values.at(r);
        return Number.isNaN(x) ? null : shortFloat(x);
      }),
    ];
  }
}

/** One row for each test: limits, counts and figures. */
export function testTable(f: StdfFile): StdfCell[][] {
  const n = (x: number | null, digits = 7) => (x === null || !Number.isFinite(x) ? null : Number(x.toPrecision(digits)));
  return [
    ["Test number", "Name", "Pin", "Unit", "Low limit", "High limit", "Runs", "Failures", "Mean", "Deviation", "Min", "Max", "Cpk"],
    ...f.tests.map((t): StdfCell[] => {
      const x = figures(t);
      return [t.number, t.name, t.pin, t.unit, t.low === null ? null : shortFloat(t.low), t.high === null ? null : shortFloat(t.high), t.executed, t.failed, n(x.mean), n(x.deviation), n(x.low), n(x.high), n(x.cpk, 4)];
    }),
  ];
}
