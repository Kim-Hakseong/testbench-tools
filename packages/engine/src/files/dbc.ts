// CAN database files (.dbc): reading them and decoding frames with them. Pure TS, no DOM.
//
// A DBC file is text: messages (BO_) with signals (SG_), and separate lines for
// comments, value names and attributes. The reader takes what it understands
// and lists the lines it does not, instead of refusing the file.

export interface DbcSignal {
  name: string;
  /** As written in the file. For Motorola order this is the most significant bit. */
  start: number;
  length: number;
  littleEndian: boolean;
  signed: boolean;
  /** 32 or 64 when the bits are an IEEE float (16 in files of cantools), otherwise 0. */
  float: 0 | 16 | 32 | 64;
  factor: number;
  offset: number;
  min: number;
  max: number;
  unit: string;
  receivers: string[];
  comment: string;
  /** Raw value to its name. */
  values: Map<number, string> | null;
  /** This signal selects which others are in the frame. */
  isSwitch: boolean;
  /** Present only while the switch `by` has one of these raw values (both ends included). */
  only: { by: string; ranges: [number, number][] } | null;
}

export interface DbcMessage {
  /** Without the bit that marks an extended identifier. */
  id: number;
  extended: boolean;
  name: string;
  length: number;
  sender: string;
  comment: string;
  /** From the attribute GenMsgCycleTime; 0 = not given. */
  cycle: number;
  /** J1939: the identifier also carries a priority and a source address, which vary. */
  j1939: boolean;
  signals: DbcSignal[];
}

export interface Dbc {
  version: string;
  nodes: string[];
  messages: DbcMessage[];
  /** Lines that were not understood. */
  skipped: { line: number; text: string }[];
}

export class DbcError extends Error {
  constructor(readonly template: string, readonly params: Record<string, string | number> = {}) {
    super(template);
    this.name = "DbcError";
  }
}

const CODE_PAGE: Record<string, string> = { ko: "euc-kr", ja: "shift_jis", zh: "gb18030" };

/**
 * DBC files are written in the code page of Windows, newer ones sometimes in
 * UTF-8. The file does not say which code page, so for a reader whose language
 * is Korean, Japanese or Chinese that one is tried, and taken if whole words
 * come out of it: a lone "°C" in the western code page must stay "°C".
 */
export function dbcText(bytes: Uint8Array, language = "en"): string {
  const as = (label: string) => { try { return new TextDecoder(label, { fatal: true }).decode(bytes); } catch { return null; } };
  const own = CODE_PAGE[language.slice(0, 2).toLowerCase()];
  const utf8 = as("utf-8");
  if (utf8 !== null) return utf8;
  const text = own ? as(own) : null;
  return text !== null && /[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7a3]{2}/.test(text) && !/[\uff61-\uff9f]/.test(text) ? text : new TextDecoder("windows-1252").decode(bytes);
}

// ---------------------------------------------------------------------------
// Reading

interface Token { text: string; quoted: boolean; at: number; /** First on its line. */ first: boolean }

/** Independent signals are collected under this name; it is not a real message. */
const NO_MESSAGE = "VECTOR__INDEPENDENT_SIG_MSG";
const NOBODY = "Vector__XXX";
const EXTENDED = 0x80000000;

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  // A string may run over several lines and holds \" for a quotation mark.
  // Names may not start with a digit, but some files have "0_COUNTER".
  const re = /"((?:[^"\\]|\\[\s\S])*)"|\/\/[^\n]*|[A-Za-z_][\w.$-]*|\d+_\w*|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|\S/g;
  let end = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[0].startsWith("//")) continue;
    const gap = text.slice(end, m.index);
    out.push({
      text: m[1] !== undefined ? m[1].replace(/\\(["\\])/g, "$1").replace(/\r\n?/g, "\n") : m[0],
      quoted: m[1] !== undefined, at: m.index, first: out.length === 0 || gap.includes("\n"),
    });
    end = m.index + m[0].length;
  }
  return out;
}

class Unexpected extends Error {}

class Parser {
  readonly dbc: Dbc = { version: "", nodes: [], messages: [], skipped: [] };
  private readonly list: Token[];
  private i = 0;
  private current: DbcMessage | null = null;
  /** By the number in the file, which has the extended bit in it. */
  private readonly byId = new Map<number, DbcMessage>();
  private readonly tables = new Map<string, Map<number, string>>();
  private readonly defaults = new Map<string, string>();
  private readonly enums = new Map<string, string[]>();
  /** "name/BO_/id" or "name/SG_/id/signal". */
  private readonly attributes = new Map<string, string>();
  private readonly switches: { id: number; signal: string; by: string; ranges: [number, number][] }[] = [];

  constructor(private readonly text: string) {
    this.list = tokenize(text);
  }

  // ---- tokens

  private get tok(): Token | undefined { return this.list[this.i]; }
  private is(t: string) { return this.tok !== undefined && !this.tok.quoted && this.tok.text === t; }
  private maybe(t: string) { if (!this.is(t)) return false; this.i++; return true; }
  private eat(t: string) { if (!this.maybe(t)) throw new Unexpected(); }
  private isWord() { return this.tok !== undefined && !this.tok.quoted && /^(\d+_|[A-Za-z_])/.test(this.tok.text); }
  private word() { if (!this.isWord()) throw new Unexpected(); return this.list[this.i++]!.text; }
  private str() { if (!this.tok?.quoted) throw new Unexpected(); return this.list[this.i++]!.text; }
  private num() {
    if (!this.tok || this.tok.quoted || !/^[+-]?[\d.]/.test(this.tok.text)) throw new Unexpected();
    const n = Number(this.list[this.i++]!.text);
    if (Number.isNaN(n)) throw new Unexpected();
    return n;
  }
  /** A keyword opens a new statement only as the first word on its line. */
  private atKeyword() {
    const t = this.tok;
    return t !== undefined && t.first && !t.quoted && /^([A-Z][A-Z_]*_|VERSION)$/.test(t.text);
  }
  /** To the end of the statement: its semicolon, or the next keyword. */
  private skip() {
    while (this.tok && !this.atKeyword()) if (this.maybe(";")) return; else this.i++;
  }

  // ---- statements

  parse(): Dbc {
    while (this.tok) {
      if (this.maybe(";")) continue;
      const from = this.tok;
      try {
        if (!this.atKeyword()) throw new Unexpected();
        this.i++;
        this.statement(from.text);
      } catch (e) {
        if (!(e instanceof Unexpected)) throw e;
        this.note(from.at);
        if (this.tok === from) this.i++;
        while (this.tok && !this.atKeyword()) this.i++;
      }
    }
    if (this.dbc.messages.length === 0) throw new DbcError("This file holds no CAN messages. A DBC file has lines that start with BO_ and SG_.");
    this.finish();
    return this.dbc;
  }

  private note(at: number) {
    if (this.dbc.skipped.length >= 100) return;
    const end = this.text.indexOf("\n", at);
    this.dbc.skipped.push({ line: this.text.slice(0, at).split("\n").length, text: this.text.slice(at, Math.min(end < 0 ? at + 120 : end, at + 120)).trim() });
  }

  private signalOf(id: number, name: string) { return this.byId.get(id)?.signals.find((s) => s.name === name); }

  private valueNames() {
    const map = new Map<number, string>();
    while (this.tok && !this.is(";") && !this.atKeyword()) { const n = this.num(); map.set(n, this.str()); }
    this.maybe(";");
    return map;
  }

  private statement(key: string) {
    const { dbc } = this;
    switch (key) {
      case "VERSION": dbc.version = this.str(); return;
      case "NS_": // a list of the keywords in use, one on each line
        this.maybe(":");
        while (this.isWord() && !/^(BS_|BU_|BO_)$/.test(this.tok!.text)) this.i++;
        return;
      case "BU_":
        this.eat(":");
        while (this.isWord() && !this.atKeyword()) dbc.nodes.push(this.word());
        return;
      case "VAL_TABLE_": { const name = this.word(); this.tables.set(name, this.valueNames()); return; }
      case "BO_": {
        this.current = null;
        const raw = this.num(), name = this.word();
        this.eat(":");
        const length = this.num(), sender = this.isWord() && !this.tok!.first ? this.word() : "";
        const m: DbcMessage = {
          id: raw % EXTENDED, extended: raw >= EXTENDED || raw > 0x7ff, name, length, sender: sender === NOBODY ? "" : sender,
          comment: "", cycle: 0, j1939: false, signals: [],
        };
        if (name !== NO_MESSAGE) dbc.messages.push(m);
        this.byId.set(raw, m);
        this.current = m;
        return;
      }
      case "SG_":
        if (!this.current) throw new Unexpected();
        this.current.signals.push(this.signal());
        return;
      case "CM_": {
        const kind = this.isWord() ? this.word() : "";
        if (kind === "BO_") { const m = this.byId.get(this.num()), c = this.str(); if (m) m.comment = c; }
        else if (kind === "SG_") { const id = this.num(), s = this.signalOf(id, this.word()), c = this.str(); if (s) s.comment = c; }
        else { if (kind) this.word(); this.str(); }
        this.maybe(";");
        return;
      }
      case "VAL_": {
        if (this.isWord()) { this.word(); this.valueNames(); return; } // names for an environment variable
        const id = this.num(), s = this.signalOf(id, this.word());
        const values = this.isWord() ? this.tables.get(this.word()) : this.valueNames();
        this.maybe(";");
        if (s && values?.size) s.values = values;
        return;
      }
      case "SIG_VALTYPE_": {
        const id = this.num(), s = this.signalOf(id, this.word());
        this.maybe(":");
        const kind = this.num();
        this.maybe(";");
        if (s && kind === 1 && (s.length === 32 || s.length === 16)) s.float = s.length;
        if (s && kind === 2 && s.length === 64) s.float = 64;
        return;
      }
      case "SG_MUL_VAL_": {
        const id = this.num(), signal = this.word(), by = this.word(), ranges: [number, number][] = [];
        do {
          const from = this.num(), to = this.num(); // "3-7" is read as 3 and -7
          ranges.push([from, Math.abs(to)]);
        } while (this.maybe(","));
        this.maybe(";");
        this.switches.push({ id, signal, by, ranges });
        return;
      }
      case "BA_DEF_": {
        if (!this.tok?.quoted) this.word();
        const name = this.str();
        if (this.word() === "ENUM") {
          const names: string[] = [];
          do names.push(this.str()); while (this.maybe(","));
          this.enums.set(name, names);
        }
        this.skip();
        return;
      }
      case "BA_DEF_DEF_": {
        const name = this.str();
        this.defaults.set(name, this.tok?.quoted ? this.str() : String(this.num()));
        this.maybe(";");
        return;
      }
      case "BA_": {
        const name = this.str();
        let where = "";
        if (this.isWord()) {
          const kind = this.word();
          where = kind === "BO_" ? `BO_/${this.num()}` : kind === "SG_" ? `SG_/${this.num()}/${this.word()}` : `${kind}/${this.word()}`;
        }
        this.attributes.set(`${name}/${where}`, this.tok?.quoted ? this.str() : String(this.num()));
        this.maybe(";");
        return;
      }
      default: this.skip(); // known to the format, but nothing this reader uses
    }
  }

  private signal(): DbcSignal {
    const name = this.word();
    let isSwitch = false, group: number | null = null;
    if (!this.is(":")) {
      const m = /^(?:([Mm])|m(\d+)(M)?)$/.exec(this.word());
      if (!m) throw new Unexpected();
      isSwitch = m[1] !== undefined || m[3] !== undefined;
      if (m[2] !== undefined) group = Number(m[2]);
    }
    this.eat(":");
    const start = this.num();
    this.eat("|");
    const length = this.num();
    this.eat("@");
    const order = this.num(), signed = this.is("-");
    if (!signed) this.eat("+"); else this.i++;
    this.eat("(");
    const factor = this.num();
    this.eat(",");
    const offset = this.num();
    this.eat(")");
    this.eat("[");
    const min = this.num();
    this.eat("|");
    const max = this.num();
    this.eat("]");
    const unit = this.str(), receivers: string[] = [];
    while (this.isWord() && !this.tok!.first) { receivers.push(this.word()); this.maybe(","); }
    if (!(length >= 1 && length <= 64) || !Number.isInteger(length) || !Number.isInteger(start) || start < 0 || start > 0xffff) throw new Unexpected();
    return {
      name, start, length, littleEndian: order === 1, signed, float: 0, factor, offset, min, max, unit,
      receivers: receivers.filter((r) => r !== NOBODY), comment: "", values: null, isSwitch,
      only: group === null ? null : { by: "", ranges: [[group, group]] },
    };
  }

  /** What takes the whole file: attributes, switches, long names. */
  private finish() {
    const attribute = (name: string, where: string): string => {
      const v = this.attributes.get(`${name}/${where}`) ?? this.defaults.get(name) ?? "";
      const names = this.enums.get(name);
      return names && /^\d+$/.test(v) ? names[Number(v)] ?? v : v;
    };
    const protocol = attribute("ProtocolType", "");
    for (const [raw, m] of this.byId) {
      m.name = this.attributes.get(`SystemMessageLongSymbol/BO_/${raw}`) || m.name;
      m.cycle = Number(attribute("GenMsgCycleTime", `BO_/${raw}`)) || 0;
      const format = attribute("VFrameFormat", `BO_/${raw}`);
      m.j1939 = m.extended && /J1939/i.test(format || protocol);
      const main = m.signals.find((s) => s.isSwitch && !s.only) ?? m.signals.find((s) => s.isSwitch);
      for (const s of m.signals) {
        if (!s.only) continue;
        if (main && main !== s) s.only.by = main.name;
        else s.only = null; // no switch to go by: shown always
      }
    }
    for (const e of this.switches) {
      const s = this.signalOf(e.id, e.signal);
      if (s && e.by !== e.signal && this.signalOf(e.id, e.by)) s.only = { by: e.by, ranges: e.ranges };
    }
    // Long names last: the lines above refer to the short ones.
    const node = (n: string) => this.attributes.get(`SystemNodeLongSymbol/BU_/${n}`) || n;
    this.dbc.nodes = this.dbc.nodes.map(node);
    for (const [raw, m] of this.byId) {
      const long = new Map(m.signals.map((s) => [s.name, this.attributes.get(`SystemSignalLongSymbol/SG_/${raw}/${s.name}`) || s.name]));
      m.sender = node(m.sender);
      for (const s of m.signals) {
        s.receivers = s.receivers.map(node);
        s.name = long.get(s.name)!;
        if (s.only) s.only.by = long.get(s.only.by) ?? s.only.by;
      }
    }
  }
}

export const parseDbc = (text: string): Dbc => new Parser(text).parse();

// ---------------------------------------------------------------------------
// Decoding

/** The positions of a signal's bits in the frame, most significant first: byte * 8 + bit, bit 0 = the lowest. */
export function signalBits(s: Pick<DbcSignal, "start" | "length" | "littleEndian">): number[] {
  const out: number[] = [];
  if (s.littleEndian) for (let k = s.length - 1; k >= 0; k--) out.push(s.start + k);
  else for (let k = 0, p = s.start; k < s.length; k++) { out.push(p); p = p % 8 === 0 ? p + 15 : p - 1; }
  return out;
}

const scratch = new DataView(new ArrayBuffer(8));

/** Raw value of a signal. Null when the frame is too short to hold it. */
export function rawValue(s: DbcSignal, data: Uint8Array): number | bigint | null {
  const n = s.length;
  let hi = 0, lo = 0; // the upper and the lower 32 bits
  for (let k = n - 1, p = s.littleEndian ? s.start + n - 1 : s.start; k >= 0; k--) {
    const b = data[p >> 3];
    if (b === undefined) return null;
    const bit = (b >> (p & 7)) & 1;
    if (k >= 32) hi = (hi << 1) | bit; else lo = (lo << 1) | bit;
    p = s.littleEndian ? p - 1 : p % 8 === 0 ? p + 15 : p - 1;
  }
  if (s.float === 16) {
    const e = (lo >> 10) & 31, f = lo & 1023, sign = lo & 0x8000 ? -1 : 1;
    return e === 31 ? (f ? NaN : sign * Infinity) : sign * (e ? 2 ** (e - 15) * (1 + f / 1024) : (2 ** -14 * f) / 1024);
  }
  if (s.float === 32) { scratch.setUint32(0, lo); return scratch.getFloat32(0); }
  if (s.float === 64) { scratch.setUint32(0, hi); scratch.setUint32(4, lo); return scratch.getFloat64(0); }
  if (n <= 32) return s.signed ? (lo << (32 - n)) >> (32 - n) : lo >>> 0;
  if (n <= 53) {
    const v = (hi >>> 0) * 2 ** 32 + (lo >>> 0);
    return s.signed && v >= 2 ** (n - 1) ? v - 2 ** n : v;
  }
  const v = (BigInt(hi >>> 0) << 32n) | BigInt(lo >>> 0), w = s.signed ? BigInt.asIntN(n, v) : v;
  return w >= -9007199254740991n && w <= 9007199254740991n ? Number(w) : w;
}

function decimals(x: number): number {
  const m = /^-?\d*\.?(\d*)(?:e([+-]?\d+))?$/i.exec(String(x));
  return m ? Math.max(0, (m[1]?.length ?? 0) - Number(m[2] ?? 0)) : 0;
}

/** Physical value as text, without the noise of binary fractions: 0.3, not 0.30000000000000004. */
export function physicalText(s: DbcSignal, raw: number | bigint): string {
  if (s.factor === 1 && s.offset === 0) return String(raw);
  if (typeof raw === "bigint") {
    if (Number.isInteger(s.factor) && Number.isInteger(s.offset)) return String(raw * BigInt(s.factor) + BigInt(s.offset));
    raw = Number(raw);
  }
  const x = raw * s.factor + s.offset, d = Math.max(decimals(s.factor), decimals(s.offset));
  return !s.float && d <= 20 && Math.abs(x) < 1e15 ? String(Number(x.toFixed(d))) : String(x);
}

export interface Decoded { signal: DbcSignal; raw: number | bigint; text: string; label: string | undefined }

/** Is this multiplexed signal in the frame? Its switch may itself depend on another one. */
function present(s: DbcSignal, message: DbcMessage, data: Uint8Array, depth = 0): boolean {
  if (!s.only) return true;
  const by = message.signals.find((x) => x.name === s.only!.by);
  if (!by || depth > 8 || !present(by, message, data, depth + 1)) return false;
  const v = rawValue(by, data);
  return v !== null && s.only.ranges.some(([a, b]) => Number(v) >= a && Number(v) <= b);
}

/** Every signal of the message that this frame holds. */
export function decodeFrame(message: DbcMessage, data: Uint8Array): Decoded[] {
  const out: Decoded[] = [];
  for (const signal of message.signals) {
    if (signal.only && !present(signal, message, data)) continue;
    const raw = rawValue(signal, data);
    if (raw !== null) out.push({ signal, raw, text: physicalText(signal, raw), label: signal.values?.get(Number(raw)) });
  }
  return out;
}

/** Parameter group number of a 29-bit identifier: without priority, source, and for PDU1 the destination. */
export function pgnOf(id: number): number {
  const pf = (id >>> 16) & 0xff, page = (id >>> 24) & 3;
  return (page << 16) | (pf << 8) | (pf >= 240 ? (id >>> 8) & 0xff : 0);
}

/** Finds messages by identifier; J1939 ones also by parameter group, since priority and source address vary. */
export function messageFinder(dbc: Dbc): (id: number, extended: boolean) => DbcMessage | undefined {
  const exact = new Map<number, DbcMessage>(), groups = new Map<number, DbcMessage>();
  for (const m of dbc.messages) {
    const key = m.id + (m.extended ? EXTENDED : 0);
    if (!exact.has(key)) exact.set(key, m);
    if (m.j1939 && !groups.has(pgnOf(m.id))) groups.set(pgnOf(m.id), m);
  }
  return (id, extended) => exact.get(id + (extended ? EXTENDED : 0)) ?? (extended ? groups.get(pgnOf(id)) : undefined);
}

export interface FrameText { id: number; extended: boolean; data: Uint8Array }

/**
 * One frame as people paste it: "123#11223344", "0x123 11 22 33 44",
 * "can0 123 [4] 11 22 33 44", "18FEF100x 11 22". An identifier with more than
 * three hexadecimal digits, or followed by x, is an extended one.
 */
export function parseFrameText(text: string): FrameText | null {
  const s = text.trim().replace(/^\(?\d+\.\d+\)?\s+/, "").replace(/^v?s?can\w*\s+/i, "").replace(/\[\s*\d+\s*\]/, " ");
  const m = /^(?:0x)?([0-9a-f]{1,8})(x)?(?:##[0-9a-f]|#|[\s,;:]+|$)([\s\S]*)$/i.exec(s);
  if (!m) return null;
  const id = parseInt(m[1]!, 16), rest = m[3]!.replace(/0x/gi, "").replace(/[\s,;:._-]/g, "");
  if (id > 0x1fffffff || rest.length > 128 || !/^([0-9a-f]{2})*$/i.test(rest)) return null;
  return { id, extended: m[1]!.length > 3 || m[2] !== undefined || id > 0x7ff, data: Uint8Array.from(rest.match(/../g) ?? [], (h) => parseInt(h, 16)) };
}

export const idText = (m: { id: number; extended: boolean }) => `0x${m.id.toString(16).toUpperCase().padStart(m.extended ? 8 : 3, "0")}`;

/** "Mode = 1-3, 5", or "" for a signal that is always there. */
export const onlyText = (s: DbcSignal) => (s.only ? `${s.only.by} = ${s.only.ranges.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(", ")}` : "");

/** All signals as a table: the heading row and one row for each signal. Numbers stay numbers. */
export function dbcTable(dbc: Dbc): (string | number)[][] {
  const signalHeads = ["Signal", "Start bit", "Length", "Byte order", "Type", "Factor", "Offset", "Min", "Max", "Unit", "Multiplexing", "Value names", "Receivers", "Signal comment"];
  const rows: (string | number)[][] = [["ID", "Message", "Frame", "Bytes", "Cycle [ms]", "Sender", ...signalHeads, "Message comment"]];
  for (const m of dbc.messages) {
    const head = [idText(m), m.name, m.extended ? "extended" : "standard", m.length, m.cycle || "", m.sender];
    if (m.signals.length === 0) rows.push([...head, ...signalHeads.map(() => ""), m.comment]);
    for (const s of m.signals) {
      rows.push([
        ...head, s.name, s.start, s.length, s.littleEndian ? "Intel" : "Motorola", s.float ? `float${s.float}` : s.signed ? "signed" : "unsigned",
        s.factor, s.offset, s.min, s.max, s.unit, [s.isSwitch ? "switch" : "", onlyText(s)].filter(Boolean).join("; "),
        [...(s.values ?? [])].map(([k, v]) => `${k}: ${v}`).join("; "), s.receivers.join(", "), s.comment, m.comment,
      ]);
    }
  }
  return rows;
}
