// GS1 application identifiers: read what a scanner sent, check it, write it back.
// Pure TS, no DOM.
//
// The rules (length, characters, check digits, dates, which identifiers belong
// together) come from GS1's own Barcode Syntax Dictionary in gs1table.ts.
//
// The trap in this data is the separator. A value of variable length ends at an
// FNC1, which a scanner sends as the control character GS (0x1D), and many
// keyboard-type scanners or text fields lose it. The text then still parses:
// lot "ABC123" + (17)250101 reads as lot "ABC12317250101". Nothing in the text
// says that this happened, so the parser reports the reading the rules give and,
// separately, the other splits in which every value is valid. It never swaps one
// for the other.

import { GS1_TABLE } from "./gs1table";

export { GS1_TABLE };

/** A message as an English template with {1}, {2}… so that pages can translate it. */
export interface Gs1Message { key: string; args: string[] }
const msg = (key: string, ...args: string[]): Gs1Message => ({ key, args });
export const gs1Text = (m: Gs1Message, translate: (s: string) => string = (s) => s): string =>
  translate(m.key).replace(/\{(\d)\}/g, (whole, n) => m.args[Number(n) - 1] ?? whole);

/** The separator as a scanner sends it. */
export const GS = "\x1d";

interface Part { set: string; low: number; high: number; optional: boolean; tests: string[] }
export interface Gs1Rule {
  ai: string;
  title: string;
  /** Length known in advance, so no separator follows. */
  predefined: boolean;
  low: number;
  high: number;
  parts: Part[];
  needs: string[][];
  never: string[];
}

export const GS1_RULES: ReadonlyMap<string, Gs1Rule> = (() => {
  const out = new Map<string, Gs1Rule>();
  for (const line of GS1_TABLE.trim().split("\n")) {
    const [range = "", star, spec = "", attributes = "", title = ""] = line.split("|");
    const parts = spec.split(" ").map((raw): Part => {
      const items = raw.replace(/[[\]]/g, "").split(",");
      const size = items[0]!.slice(1);
      const high = Number(size.replace(/\D/g, ""));
      return { set: items[0]![0]!, low: size.startsWith("..") ? 1 : high, high, optional: raw.startsWith("["), tests: items.slice(1) };
    });
    const needs: string[][] = [];
    const never: string[] = [];
    for (const a of attributes.split(" ")) {
      if (a.startsWith("req=")) needs.push(a.slice(4).split(","));
      if (a.startsWith("ex=")) never.push(...a.slice(3).split(","));
    }
    const low = parts.filter((p) => !p.optional).reduce((s, p) => s + p.low, 0);
    const high = parts.reduce((s, p) => s + p.high, 0);
    const [first = "", last = first] = range.split("-");
    for (let n = Number(first); n <= Number(last); n++) {
      const ai = String(n).padStart(first.length, "0");
      out.set(ai, { ai, title, predefined: star === "*", low, high, parts, needs, never });
    }
  }
  return out;
})();

/** The identifier that starts at `at`, if GS1 has one. No identifier is the start of another. */
function ruleAt(s: string, at: number): Gs1Rule | undefined {
  for (let n = 2; n <= 4; n++) {
    const r = GS1_RULES.get(s.slice(at, at + n));
    if (r) return r;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Checking one value
// ---------------------------------------------------------------------------

const SET82 = "!\"%&'()*+,-./0123456789:;<=>?ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz";
const SETS: Record<string, string> = {
  N: "0123456789",
  X: SET82,
  Y: "#-/0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  Z: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_=",
};

/** GS1 check digit for digits without one: weights 3, 1, 3… from the right. */
export function gs1CheckDigit(digits: string): number {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) sum += Number(digits[digits.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10;
}

const PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83];
/** The check character pair of a GMN (8013) or MUDI (8014). */
function checkPair(value: string): string {
  let sum = 0;
  [...value].reverse().forEach((c, i) => { sum += SET82.indexOf(c) * PRIMES[i]!; });
  sum %= 1021;
  const set = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  return set[sum >> 5]! + set[sum & 31]!;
}

function runTest(test: string, v: string, ai: string): Gs1Message | null {
  const wrong = () => msg("“{2}” is not a possible value for ({1}).", ai, v);
  const n = (from: number, to: number) => Number(v.slice(from, to));
  const date = (y: number, m: number, d: number, dayMayBeZero: boolean) => {
    const ok = m >= 1 && m <= 12 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate() && (d > 0 || dayMayBeZero);
    return ok ? null : msg("“{2}” in ({1}) is not a date. Dates are written year, month, day: 271231 is 31 December 2027.", ai, v);
  };
  const need = (ok: boolean) => (ok ? null : wrong());
  switch (test) {
    case "csum": {
      const c = String(gs1CheckDigit(v.slice(0, -1)));
      return v.endsWith(c) ? null : msg("The check digit in ({1}) should be {2}, not {3}.", ai, c, v.slice(-1));
    }
    case "csumalpha": {
      if (v.length < 3) return wrong();
      const pair = checkPair(v.slice(0, -2));
      return v.endsWith(pair) ? null : msg("The check characters in ({1}) should be {2}, not {3}.", ai, pair, v.slice(-2));
    }
    case "yymmd0": return date(2000 + n(0, 2), n(2, 4), n(4, 6), true);
    case "yymmdd": return date(2000 + n(0, 2), n(2, 4), n(4, 6), false);
    case "yyyymmdd": return date(n(0, 4), n(4, 6), n(6, 8), false);
    case "hh": return need(n(0, 2) < 24);
    case "hhmi": return need(n(0, 2) < 24 && n(2, 4) < 60);
    case "mi": case "ss": case "mmoptss": return need((v.match(/../g) ?? []).every((x) => Number(x) < 60));
    case "nonzero": return need(/[1-9]/.test(v));
    case "zero": return need(/^0*$/.test(v));
    case "nozeroprefix": return need(v.length === 1 || !v.startsWith("0"));
    case "yesno": return need(/^[01]$/.test(v));
    case "winding": return need("019".includes(v));
    case "iso5218": return need("0129".includes(v));
    case "pieceoftotal": {
      const h = v.length / 2, piece = n(0, h), total = n(h, v.length);
      return need(piece > 0 && piece <= total);
    }
    case "latitude": return need(Number(v) <= 1_800_000_000);
    case "longitude": return need(Number(v) <= 3_600_000_000);
    case "hyphen": return need(v === "-");
    case "hasnondigit": return need(/\D/.test(v));
    case "iban": {
      if (v.length < 5 || !/^[0-9A-Z]+$/.test(v)) return wrong();
      let r = 0;
      for (const c of v.slice(4) + v.slice(0, 4)) { const k = parseInt(c, 36); r = (k > 9 ? r * 100 + k : r * 10 + k) % 97; }
      return need(r === 1);
    }
    case "pcenc": return need(!/%(?![0-9A-Fa-f]{2})/.test(v));
    case "gcppos1": return /^\d{4}/.test(v) ? null : msg("({1}) has to begin with a GS1 company prefix, which has at least 4 digits.", ai);
    default: return null; // Whether a company prefix exists and the lists of country, currency and package codes are not checked.
  }
}

/** What is wrong with a value, or null. */
export function checkGs1Value(rule: Gs1Rule, value: string): Gs1Message | null {
  const { ai } = rule;
  let start = 0;
  for (const p of rule.parts) {
    for (const c of value.slice(start, start + p.high)) {
      if (!SETS[p.set]!.includes(c)) return msg(p.set === "N" ? "({1}) takes digits here, not “{2}”." : "({1}) cannot hold “{2}”.", ai, c);
    }
    if (p.set === "Z" && /=[^=]/.test(value)) return msg("({1}) cannot hold “{2}”.", ai, "="); // Only as filler at the end.
    start += p.high;
  }
  const { low, high } = rule, n = value.length;
  if (n < low || n > high) {
    if ((ai === "01" || ai === "02") && [8, 12, 13].includes(n)) {
      return msg("({1}) needs 14 digits. Put zeros in front of a shorter number: ({1}){2}.", ai, value.padStart(14, "0"));
    }
    return low === high
      ? msg("({1}) needs exactly {2} characters. This value has {3}.", ai, String(low), String(n))
      : msg("({1}) takes {2} to {3} characters. This value has {4}.", ai, String(low), String(high), String(n));
  }
  let at = 0;
  for (const p of rule.parts) {
    const part = value.slice(at, at + p.high);
    at += p.high;
    if (!part) continue;
    if (part.length < p.low) return msg("({1}) is not complete.", ai);
    for (const t of p.tests) { const m = runTest(t, part, ai); if (m) return m; }
  }
  return null;
}

/** The value with its check digit added, when exactly that digit is missing. */
function addCheckDigit(rule: Gs1Rule, value: string): string | null {
  const p = rule.parts[0]!;
  if (rule.parts.length !== 1 || !p.tests.includes("csum") || value.length !== p.high - 1 || /\D/.test(value)) return null;
  return value + gs1CheckDigit(value);
}

/** The number someone probably meant when it is short of (01)'s 14 digits or lacks its check digit. */
export function completeGs1(rule: Gs1Rule, value: string): string | null {
  const gtin = ["01", "02", "03"].includes(rule.ai);
  if (gtin && /^(?:\d{8}|\d{12,13})$/.test(value) && value.endsWith(String(gs1CheckDigit(value.slice(0, -1))))) return value.padStart(14, "0");
  return addCheckDigit(rule, value);
}

// ---------------------------------------------------------------------------
// What a value means
// ---------------------------------------------------------------------------

export type Gs1Meaning =
  | { type: "date"; iso: string; /** Day 00: the month, taken as its last day. */ wholeMonth: boolean; time?: string }
  | { type: "number"; text: string; unit: string }
  | { type: "gtin"; form: "GTIN-8" | "GTIN-12" | "GTIN-13" | "GTIN-14"; value: string }
  | { type: "piece"; piece: number; total: number };

/** Two-digit years follow GS1's window: at most 50 years ahead of now and 49 back. */
export function gs1Year(yy: number, currentYear: number): number {
  const century = currentYear - (currentYear % 100), gap = yy - (currentYear % 100);
  return century + yy + (gap >= 51 ? -100 : gap <= -50 ? 100 : 0);
}

const point = (digits: string, decimals: number) => {
  const s = digits.replace(/^0+/, "").padStart(decimals + 1, "0");
  return decimals ? `${s.slice(0, -decimals)}.${s.slice(-decimals)}` : s;
};

function meaningOf(rule: Gs1Rule, v: string, currentYear: number): Gs1Meaning | undefined {
  const { ai } = rule, tests = rule.parts[0]!.tests;
  if (tests.includes("yymmd0") || tests.includes("yymmdd")) {
    if (v.length > 10) return undefined; // two dates in one value
    const y = gs1Year(Number(v.slice(0, 2)), currentYear), m = Number(v.slice(2, 4)), d = Number(v.slice(4, 6));
    const day = d || new Date(Date.UTC(y, m, 0)).getUTCDate();
    const time = rule.parts[1]?.tests[0] === "hhmi" && v.length === 10 ? `${v.slice(6, 8)}:${v.slice(8, 10)}` : undefined;
    if (v.length !== 6 && !time) return undefined;
    return { type: "date", iso: `${y}-${v.slice(2, 4)}-${String(day).padStart(2, "0")}`, wholeMonth: d === 0, ...(time ? { time } : {}) };
  }
  if (["01", "02", "03"].includes(ai)) {
    const cut = /^0{6}/.test(v) ? 6 : /^00/.test(v) ? 2 : v[0] === "0" ? 1 : 0;
    return { type: "gtin", form: `GTIN-${14 - cut}` as "GTIN-14", value: v.slice(cut) };
  }
  if (ai === "8006" || ai === "8026") return { type: "piece", piece: Number(v.slice(14, 16)), total: Number(v.slice(16, 18)) };
  if (/^3[1-6]\d\d$/.test(ai)) {
    const unit = /\(((?:[^()]|\([^()]*\))+)\)/.exec(rule.title)?.[1] ?? "kg/m²"; // 337n is "KG PER m²"
    return { type: "number", text: point(v, Number(ai[3])), unit };
  }
  if (/^39[02]\d$/.test(ai)) return { type: "number", text: point(v, Number(ai[3])), unit: "" };
  if (/^39[13]\d$/.test(ai)) return { type: "number", text: point(v.slice(3), Number(ai[3])), unit: `ISO 4217: ${v.slice(0, 3)}` };
  return undefined;
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

export interface Gs1Element {
  ai: string;
  title: string;
  value: string;
  predefined: boolean;
  problem: Gs1Message | null;
  meaning?: Gs1Meaning;
}

function element(rule: Gs1Rule, value: string, year: number): Gs1Element {
  const problem = checkGs1Value(rule, value);
  const e: Gs1Element = { ai: rule.ai, title: rule.title, value, predefined: rule.predefined, problem };
  const meaning = problem ? undefined : meaningOf(rule, value, year);
  return meaning ? { ...e, meaning } : e;
}

export interface Gs1Options { /** For two-digit years. Default: this year. */ year?: number }

export interface Gs1Result {
  /** null when the text is not GS1 data at all; then `stop` says why. */
  elements: Gs1Element[] | null;
  stop: Gs1Message | null;
  /** Text left over behind an unknown identifier. */
  rest: string;
  valid: boolean;
  symbology: { id: string; name: string } | null;
  /** How the input was understood: separators replaced, hex read, flags. */
  notes: Gs1Message[];
  /** What GS1 asks for beyond the single values. */
  advice: Gs1Message[];
  /** Other splits in which every value is valid, for text that lost separators. Best first. */
  alternatives: Gs1Element[][];
}

/** AIM symbology identifiers: what a scanner can send in front of the data. */
const SYMBOLOGIES: Record<string, [name: string, gs1: boolean]> = {
  "]C1": ["GS1-128", true], "]d2": ["GS1 DataMatrix", true], "]Q3": ["GS1 QR Code", true], "]e0": ["GS1 DataBar", true], "]J1": ["GS1 DotCode", true],
  "]E0": ["EAN/UPC", true], "]E4": ["EAN-8", true], "]I1": ["ITF-14", true],
  "]C0": ["Code 128", false], "]d1": ["Data Matrix", false], "]Q1": ["QR Code", false], "]Q0": ["QR Code", false],
};

/** Ways a separator arrives when the control character itself does not. None of them can be part of a value. */
const WRITTEN_GS = /[<{[](?:GS|FNC1|0?x?1D|\\x1D)[>}\]]|\\x1D|\\u001D|&#x?(?:29|1D);|%1D(?![0-9A-F]{4})|␝/gi;

/** Hex bytes as a serial monitor shows them: 5D 64 32 30 31 … */
function fromHex(s: string): string | null {
  if (!/^(?:0x)?[0-9a-f]{2}(?:[\s,:-]+(?:0x)?[0-9a-f]{2}){7,}$/i.test(s)) return null;
  const bytes = s.match(/[0-9a-f]{2}(?=[\s,:-]|$)/gi)!.map((b) => parseInt(b, 16));
  if (bytes.at(-1) === 13 || bytes.at(-1) === 10) while (bytes.at(-1)! < 14) bytes.pop();
  const text = String.fromCharCode(...bytes);
  return /^[\x1d\x20-\x7e]+$/.test(text) && /^(?:[\x1d\]]|\d\d)/.test(text) ? text : null;
}

export function parseGs1(input: string, options: Gs1Options = {}): Gs1Result {
  const year = options.year ?? new Date().getFullYear();
  const out: Gs1Result = { elements: null, stop: null, rest: "", valid: false, symbology: null, notes: [], advice: [], alternatives: [] };
  const fail = (m: Gs1Message) => ({ ...out, stop: m });
  let s = input.replace(/^[\s\u0002]+|[\s\u0003\u0004]+$/g, (x) => (x.includes(GS) ? GS : ""));
  if (!s) return fail(msg("Type or scan a code first."));

  const lines = s.split(/\s*[\r\n]+\s*/);
  if (lines.length > 1 && !fromHex(s)) { s = lines[0]!; out.notes.push(msg("Only the first line is read. This page takes one code at a time.")); }

  const hex = fromHex(s);
  if (hex) { s = hex; out.notes.push(msg("Read as hex bytes.")); }
  if (/^https?:/i.test(s)) return fail(msg("This is a web address. GS1 Digital Link codes hold one; this page reads codes with application identifiers."));
  if (s.startsWith("[)>")) return fail(msg("This is ISO 15434 data, as used on parts and shipping labels in industry. Its fields are not GS1 application identifiers."));

  const id = /^\][A-Za-z][0-9A-Za-z]/.exec(s)?.[0];
  if (id) {
    s = s.slice(3);
    const known = SYMBOLOGIES[id];
    out.symbology = { id, name: known?.[0] ?? "" };
    if (known && !known[1]) out.notes.push(msg("The scanner reports {1} as a plain {2}, without the FNC1 at the start that marks GS1 data. Other systems may not accept it as GS1.", id, known[0]));
  }
  if (s.startsWith("+")) return fail(msg("This begins with +, the mark of an HIBC code. Its fields are not GS1 application identifiers."));

  if (s.startsWith("(")) return finish(out, fromBrackets(s, year), year);

  s = s.replace(WRITTEN_GS, GS);
  // Not in any GS1 character set, so they can only stand in for something else. Ctrl+] is the GS key, hence “]”.
  const stand = new Set<string>();
  s = s.replace(/\^\]|[\^|~\]]/g, (c) => { stand.add(c); return GS; });
  if (stand.size) out.notes.push(msg("Read as separator: {1}", [...stand].join(" ")));
  if (/ /.test(s)) { s = s.replace(/ +/g, ""); out.notes.push(msg("Spaces were removed. GS1 data has none.")); }
  s = s.replace(/^\x1d+|\x1d+$/g, "").replace(/\x1d{2,}/g, GS);

  if ((!id || /^\][EI]/.test(id)) && /^\d+$/.test(s) && [8, 12, 13, 14, 18].includes(s.length) && gs1CheckDigit(s.slice(0, -1)) === Number(s.slice(-1))) {
    const sscc = s.length === 18, ai = sscc ? "00" : "01";
    out.notes.push(sscc
      ? msg("This is a bare 18-digit number with a right check digit, probably an SSCC without its (00).")
      : msg("This is a bare number without identifiers, as EAN, UPC and ITF-14 barcodes hold it. Written in GS1 data it is (01) with 14 digits."));
    return finish(out, { elements: [element(GS1_RULES.get(ai)!, sscc ? s : s.padStart(14, "0"), year)], rest: "", stop: null }, year);
  }

  const read = fromScan(s, year);
  const done = finish(out, read, year);
  done.alternatives = otherSplits(s, done, year);
  return done;
}

interface Read { elements: Gs1Element[]; rest: string; stop: Gs1Message | null }

function finish(out: Gs1Result, r: Read, year: number): Gs1Result {
  const twice = r.elements.find((e, i) => r.elements.some((o, k) => k < i && o.ai === e.ai && o.value !== e.value));
  const stop = r.stop ?? (twice ? msg("({1}) is there twice, with different values.", twice.ai) : null);
  const valid = !stop && r.elements.length > 0 && r.elements.every((e) => !e.problem);
  return { ...out, elements: r.elements, rest: r.rest, stop, valid, advice: valid ? gs1Advice(r.elements) : [] };
}

/** “(01)09506000134352(10)LOT42”. A backslash stands before a bracket that belongs to a value. */
function fromBrackets(s: string, year: number): Read {
  const elements: Gs1Element[] = [];
  let i = 0;
  while (i < s.length) {
    const ai = /^\((\d{2,4})\)/.exec(s.slice(i))?.[1];
    if (!ai) return { elements, rest: s.slice(i), stop: msg("There is a bracket without a proper identifier after it. An identifier has 2 to 4 digits: (01), (10), (3102).") };
    let k = i + ai.length + 2, value = "";
    while (k < s.length && s[k] !== "(") {
      if (s[k] === "\\" && "()\\".includes(s[k + 1] ?? " ")) k++;
      value += s[k++];
    }
    const rule = GS1_RULES.get(ai);
    if (!rule) return { elements, rest: s.slice(i), stop: msg("GS1 has no identifier ({1}).", ai) };
    elements.push(element(rule, value.replace(/^ +|[ \x1d]+$/g, ""), year));
    i = k;
  }
  return { elements, rest: "", stop: null };
}

/** Data as the symbol holds it, with GS where a separator is. */
function fromScan(s: string, year: number): Read {
  const elements: Gs1Element[] = [];
  let i = 0;
  while (i < s.length) {
    if (s[i] === GS) { i++; continue; } // Not needed behind a value of predefined length, but allowed.
    const rule = ruleAt(s, i);
    if (!rule) return { elements, rest: s.slice(i), stop: msg("No GS1 identifier starts with “{1}”.", s.slice(i, i + 4).split(GS)[0]!) };
    i += rule.ai.length;
    const mark = s.indexOf(GS, i), end = mark < 0 ? s.length : mark;
    const stopAt = rule.predefined ? Math.min(end, i + rule.high) : end;
    elements.push(element(rule, s.slice(i, stopAt), year));
    i = stopAt;
  }
  return { elements, rest: "", stop: null };
}

/** Which identifiers go together. */
export function gs1Advice(elements: readonly Gs1Element[]): Gs1Message[] {
  const here = elements.map((e) => e.ai);
  const fits = (ai: string, pattern: string) => ai.length === pattern.length && [...pattern].every((p, i) => p === "n" || p === ai[i]);
  const all = (pattern: string) => pattern.split("+").every((p) => here.some((ai) => fits(ai, p)));
  const out: Gs1Message[] = [];
  for (const { ai } of elements) {
    const r = GS1_RULES.get(ai)!;
    for (const n of r.needs) if (!n.some(all)) out.push(msg("GS1 rules want ({1}) to come with ({2}).", ai, n.map((x) => x.replace(/\+/g, ")+(")).join("), (")));
    for (const n of r.never) for (const other of here) if (other !== ai && fits(other, n)) out.push(msg("GS1 rules do not allow ({1}) together with ({2}).", ai, other));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Lost separators
// ---------------------------------------------------------------------------

const COMMON = /^(?:0[012]|1[0-7]|2[01]|30|37|24[01]|3[123]\d\d|40[0-3]|41\d|42[012]|7003|8008)$/;

/** How much a split speaks for itself: dates and check digits rarely fit by chance. */
function weight(e: Gs1Element, year: number): number {
  let w = COMMON.test(e.ai) ? -1 : -3;
  const tests = GS1_RULES.get(e.ai)!.parts.flatMap((p) => p.tests);
  if (e.meaning?.type === "date") w += Math.abs(Number(e.meaning.iso.slice(0, 4)) - year) > 10 ? 0.5 : 2;
  if (tests.includes("csum")) w += 1;
  if (tests.includes("csumalpha")) w += 3;
  if (e.value.length === 1) w -= 0.5;
  return w;
}

interface Split { elements: Gs1Element[]; score: number }

/** The best ways to cut one stretch without separators so that every value is valid, by working from its end. */
function splits(s: string, year: number, keep = 24): Split[] {
  const best: Split[][] = Array.from({ length: s.length + 1 }, () => []);
  best[s.length] = [{ elements: [], score: 0 }];
  for (let i = s.length - 3; i >= 0; i--) {
    const rule = ruleAt(s, i);
    if (!rule) continue;
    const from = i + rule.ai.length, found: Split[] = [];
    for (let end = from + rule.low; end <= Math.min(s.length, from + rule.high); end++) {
      if (!best[end]!.length) continue;
      const e = element(rule, s.slice(from, end), year);
      if (e.problem) continue;
      const w = weight(e, year);
      for (const tail of best[end]!) {
        if (!tail.elements.some((x) => x.ai === e.ai)) found.push({ elements: [e, ...tail.elements], score: w + tail.score });
      }
    }
    best[i] = found.sort((a, b) => b.score - a.score).slice(0, keep);
  }
  return best[0]!;
}

function otherSplits(s: string, read: Gs1Result, year: number): Gs1Element[][] {
  const pieces = s.split(GS);
  if (pieces.some((p) => p.length > 200)) return [];
  const same = (a: Gs1Element[], b: Gs1Element[]) => a.length === b.length && a.every((e, i) => e.ai === b[i]!.ai && e.value === b[i]!.value);
  let whole: Split[] = [{ elements: [], score: 0 }];
  for (const p of pieces) {
    const ways = splits(p, year);
    whole = whole.flatMap((a) => ways.map((b) => ({ elements: [...a.elements, ...b.elements], score: a.score + b.score })))
      .filter((x) => new Set(x.elements.map((e) => e.ai)).size === x.elements.length)
      .sort((a, b) => b.score - a.score).slice(0, 48);
  }
  const strong = (x: Split) => x.elements.filter((e) => e.meaning?.type === "date" || e.meaning?.type === "gtin").length;
  const now = read.elements ? strong({ elements: read.elements, score: 0 }) : 0;
  return whole
    .filter((x) => !same(x.elements, read.elements ?? []))
    // When the text reads well as it is, only splits that GS1's own rules allow are worth showing; and if some
    // separators did arrive, the scanner sends them, so one more must be backed by a date or a GTIN.
    .filter((x) => !read.valid || (x.elements.every((e) => COMMON.test(e.ai)) && gs1Advice(x.elements).length <= read.advice.length && (pieces.length === 1 || strong(x) > now)))
    .slice(0, 5)
    .map((x) => x.elements);
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

/** Elements for building: identifier and value pairs, checked. An unknown identifier gives a stop. */
export function buildGs1(rows: readonly { ai: string; value: string }[], options: Gs1Options = {}): Gs1Result {
  const year = options.year ?? new Date().getFullYear();
  const out: Gs1Result = { elements: null, stop: null, rest: "", valid: false, symbology: null, notes: [], advice: [], alternatives: [] };
  if (!rows.length) return { ...out, stop: msg("Type or scan a code first.") };
  const unknown = rows.find((r) => !GS1_RULES.has(r.ai));
  if (unknown) return { ...out, stop: msg("GS1 has no identifier ({1}).", unknown.ai) };
  return finish(out, { elements: rows.map((r) => element(GS1_RULES.get(r.ai)!, r.value, year)), rest: "", stop: null }, year);
}

type Pair = Pick<Gs1Element, "ai" | "value">;

/** With brackets, as printed under the code. */
export const gs1Brackets = (elements: readonly Pair[]) => elements.map((e) => `(${e.ai})${e.value}`).join("");

/** As the symbol holds it, with `separator` where an FNC1 is needed. The FNC1 at the start is not included. */
export const gs1Data = (elements: readonly Pair[], separator = GS) =>
  elements.map((e, i) => e.ai + e.value + (i < elements.length - 1 && !GS1_RULES.get(e.ai)?.predefined ? separator : "")).join("");
