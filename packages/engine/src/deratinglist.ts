// The parts list of the derating check: which EEE-INST-002 category a BOM line
// falls in (a guess, shown as one), what its text already says about ratings,
// and the worksheet and result files. Pure TS, no DOM.

import { bomLines, csvCell, type BomLine, type BomMapping } from "./bom";
import { guessPartType, type BomText } from "./bomguess";
import {
  DERATING_CATEGORIES, DERATING_FIELDS, DERATING_INPUTS, deratingNumber, screenDerating,
  type DeratingCategory, type DeratingCheck, type DeratingField, type DeratingInputs, type DeratingResult,
} from "./derating";
import { DERATING_SOURCES } from "./deratingtables";

/** Why a line is not screened. All but "unknown" and "not-fitted" mean the document gives no table for the part. */
export const DERATING_WHY = [
  "unknown", "not-fitted", "not-a-part", "aluminium", "other-capacitor", "optoelectronic", "varistor", "solid-state-relay", "ferrite-bead", "no-table",
] as const;
export type DeratingWhy = (typeof DERATING_WHY)[number];

export type DeratingKind = { category: DeratingCategory } | { category: ""; why: DeratingWhy };

export interface DeratingItem extends BomText {
  qty: number;
  category: DeratingCategory | "";
  why: DeratingWhy | "";
  /** The category is a guess that nobody has confirmed. */
  guessed: boolean;
  inputs: DeratingInputs;
  /** Inputs filled from the BOM text and not yet touched. */
  fromText: DeratingField[];
}

const is = (category: DeratingCategory): DeratingKind => ({ category });
const not = (why: DeratingWhy): DeratingKind => ({ category: "", why });

const textOf = (l: BomText) => `${l.description} ${l.value} ${l.mpn} ${l.package}`.replace(/_/g, " ").toLowerCase();

/** `type` is the MIL-HDBK-217F type the MTBF list holds for the line, when there is one. */
export function deratingKind(line: BomText, type = ""): DeratingKind {
  const t = textOf(line);
  // The kinds the 217F types do not tell apart.
  if (/\bvaristor\b|\bmov\b|바리스터/.test(t)) return not("varistor");
  if (/\bheater\b|히터/.test(t)) return is("heater");
  if (/^\s*(w|wire|cbl)\d/i.test(line.ref) || /\bawg\s*\d|\d\s*awg\b|\bhook-?up wire\b|전선/.test(t)) return is("wire");

  let found = type;
  if (!found) {
    const guess = guessPartType(line);
    found = guess.type;
    if (!found) {
      const why = (guess as { why: string }).why;
      if (why === "not-a-part") return not("not-a-part");
      if (/\bigbt\b/.test(t)) return is("transistor");
      if (/oscillator|\btcxo\b|\bocxo\b|발진기/.test(t)) return is("oscillator-digital");
      if (/\bfpga\b/.test(t)) return is("pem-digital");
      return not("unknown");
    }
  }

  if (found === "cap-ce") return not("aluminium");
  if (found === "cap-cwr") return is("cap-tantalum-solid");
  if (found === "cap-ch") return is("cap-film");
  if (found === "cap-cdr" || found === "cap-ck") return /glass capacitor|\bcyr\d/.test(t) ? is("cap-glass") : is("cap-ceramic");
  if (found.startsWith("cap-")) return not("other-capacitor");
  if (found === "res-rth") return /\bptc\b/.test(t) ? is("thermistor-ptc") : is("thermistor-ntc");
  if (found.startsWith("res-")) return is("resistor");
  if (found === "diode-zener") return /voltage ref/.test(t) ? is("diode-reference") : is("diode-regulator");
  if (found === "diode-tvs") return /bi-?directional|(sm[abc]j|p4ke|p6ke|1\.5ke)[\d.]+c(a)?\b/.test(t) ? is("diode-tvs-bidirectional") : is("diode-tvs");
  if (found === "thyristor" || found.startsWith("diode-")) return /varactor|varicap/.test(t) ? is("diode-varactor") : /current regulator/.test(t) ? is("diode-current-regulator") : is("diode");
  if (found === "fet") return is("mosfet-power");
  if (found === "bjt" || found === "bjt-power" || found === "ujt" || found.startsWith("rf-")) return is("transistor");
  if (found.startsWith("opto-") || found.startsWith("laser-")) return not("optoelectronic");
  if (/dc[- /]?dc (module|converter module)|\bhybrid\b/.test(t) && found.startsWith("ic-")) return is("hybrid");
  if (found.startsWith("ic-") && found.includes("linear")) return is("pem-linear");
  if (found.startsWith("ic-") || found.startsWith("mem-")) return is("pem-digital");
  if (found === "relay-solid-state") return not("solid-state-relay");
  if (found.startsWith("relay-")) return is("relay");
  if (found.startsWith("switch-")) return is("switch");
  if (found.startsWith("conn-") || found.startsWith("socket-")) return is("connector");
  if (found.startsWith("coil-") || found.startsWith("xfmr-")) return is("magnetic");
  if (found === "crystal") return is("crystal");
  if (found === "fuse") return is("fuse");
  if (found.startsWith("filter-")) return /bead|ferrite|비드/.test(t) || /^\s*fb/i.test(line.ref) ? not("ferrite-bead") : is("filter");
  return not("no-table");
}

/** The one match of `pattern` in the text, or null when there is none or more than one. */
function only(text: string, pattern: RegExp): string | null {
  const found = new Set([...text.matchAll(pattern)].map((m) => m[1]!));
  return found.size === 1 ? [...found][0]! : null;
}

/** Ohms named by a resistor value: "10k", "4k7", "100R", "0R22", "2M2", "470". */
export function resistanceOhms(value: string): number | null {
  const first = value.trim().split(/[\s,/]+/)[0] ?? "";
  const m = /^(\d+(?:\.\d+)?)([RrKkMmGΩ]?)(\d*)(?:Ω|ohms?)?$/i.exec(first);
  if (!m) return null;
  const [, whole, letter, tail] = m;
  if (tail && whole!.includes(".")) return null;
  const scale = letter === "m" ? 1e-3 : ({ "": 1, r: 1, "ω": 1, k: 1e3, m: 1e6, g: 1e9 } as Record<string, number>)[letter!.toLowerCase()]!;
  return Number(((tail ? Number(`${whole}.${tail}`) : Number(whole)) * scale).toPrecision(12));
}

/** Ratings the line's own text states without doubt. */
export function ratingsFromText(line: BomText, category: DeratingCategory | ""): DeratingInputs {
  const t = `${line.value} ${line.description}`.replace(/_/g, " ");
  const out: DeratingInputs = {};
  const volts = () => only(t, /(?<![\w.])(\d+(?:\.\d+)?\s?k?V)(?:dc|DC)?(?![\w.])/g);
  const amps = () => only(t, /(?<![\w./])(\d+(?:\/\d+|\.\d+)?\s?m?A)(?![\w./])/g);
  if (category.startsWith("cap-")) {
    const v = volts();
    if (v) out.v_rated = v;
  } else if (category === "resistor") {
    const p = only(t, /(?<![\w./])(\d+(?:\/\d+|\.\d+)?\s?m?W)(?![\w./])/g);
    if (p) out.p_rated = p;
    const ohms = resistanceOhms(line.value);
    if (ohms !== null && ohms > 0) out.resistance = String(ohms);
  } else if (category === "fuse") {
    const a = amps(), v = volts();
    if (a) out.i_rated = a;
    if (v) out.v_rated = v;
  }
  return out;
}

/** A list line with its category guessed and its text's ratings filled in. */
export function deratingItem(line: BomText & { qty: number }, type = "", notFitted = false): DeratingItem {
  const base: BomText = { ref: line.ref, description: line.description, value: line.value, mpn: line.mpn, package: line.package };
  const kind: DeratingKind = notFitted ? not("not-fitted") : deratingKind(base, type);
  const inputs = ratingsFromText(base, kind.category);
  return {
    ...base, qty: line.qty,
    category: kind.category, why: kind.category === "" ? kind.why : "",
    guessed: kind.category !== "",
    inputs, fromText: Object.keys(inputs) as DeratingField[],
  };
}

export const itemsFromBom = (bom: BomLine[]) => bom.map((b) => deratingItem(b, "", b.dnp || b.qty === 0));

// ---- worksheet file ----

const WORKSHEET = ["Reference", "Qty", "Value", "Description", "MPN", "Package", "Category"] as const;
const header = (s: string) => s.trim().toLowerCase();

/** A worksheet is a BOM that also has a Category column and at least one input column. */
export function isDeratingWorksheet(head: string[]): boolean {
  const names = new Set(head.map(header));
  return names.has("category") && DERATING_FIELDS.some((f) => names.has(f));
}

/** The lines of a BOM file, or of a worksheet with what was typed into it. */
export function deratingFromRows(rows: string[][], headerRow: number, map: BomMapping): { items: DeratingItem[]; cut: boolean; worksheet: boolean; unknown: number } {
  const read = bomLines(rows, headerRow, map);
  const head = (rows[headerRow] ?? []).map(header);
  const worksheet = isDeratingWorksheet(head);
  let unknown = 0;
  const items = read.lines.map((line, i) => {
    const item = itemsFromBom([line])[0]!;
    if (!worksheet) return item;
    const row = rows[read.lines[i]!.row - 1]!;
    const at = (name: string) => {
      const col = head.indexOf(name);
      return col < 0 ? "" : (row[col] ?? "").trim().replace(/^'/, "");
    };
    const written = at("category").toLowerCase();
    const category = DERATING_CATEGORIES.find((c) => c === written);
    if (category) {
      item.category = category;
      item.why = "";
      item.guessed = false;
    } else if (written) {
      const why = DERATING_WHY.find((w) => w === written);
      if (why) {
        item.category = "";
        item.why = why;
        item.guessed = false;
      } else unknown++;
    }
    const inputs: DeratingInputs = {};
    for (const f of DERATING_FIELDS) if (at(f)) inputs[f] = at(f);
    // What the worksheet says replaces what was read from the text.
    item.inputs = { ...ratingsFromText(item, item.category), ...inputs };
    item.fromText = (Object.keys(item.inputs) as DeratingField[]).filter((f) => !(f in inputs));
    return item;
  });
  return { items, cut: read.cut, worksheet, unknown };
}

/** A plain number is left as it is: a negative margin is not a formula. */
const cell = (s: string) => (/^-?\d+(\.\d+)?(e-?\d+)?$/.test(s) ? `"${s}"` : csvCell(s));
const csv = (rows: string[][]) => `\uFEFF${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;

/** Every line with every input, to be filled in a spreadsheet and opened again. */
export function deratingWorksheet(items: DeratingItem[]): string {
  const used = new Set<DeratingField>(["temp"]);
  for (const i of items) {
    for (const f of i.category ? DERATING_INPUTS[i.category] : []) used.add(f);
    for (const f of Object.keys(i.inputs) as DeratingField[]) used.add(f);
  }
  const fields = DERATING_FIELDS.filter((f) => used.has(f));
  return csv([
    [...WORKSHEET, ...fields],
    ...items.map((i) => [i.ref, String(i.qty), i.value, i.description, i.mpn, i.package, i.category || i.why, ...fields.map((f) => i.inputs[f] ?? "")]),
  ]);
}

export const deratingResult = (item: DeratingItem, ambient: string): DeratingResult | null =>
  item.category ? screenDerating(item.category, item.inputs, ambient) : null;

export interface DeratingSummary {
  results: (DeratingResult | null)[];
  fail: number;
  invalid: number;
  partial: number;
  empty: number;
  pass: number;
  /** Lines without a category: the document has no table, or nobody has picked one. */
  uncovered: number;
  unknown: number;
  notFitted: number;
  guessed: number;
}

export function deratingSummary(items: DeratingItem[], ambient: string): DeratingSummary {
  const s: DeratingSummary = { results: [], fail: 0, invalid: 0, partial: 0, empty: 0, pass: 0, uncovered: 0, unknown: 0, notFitted: 0, guessed: 0 };
  for (const item of items) {
    const result = deratingResult(item, ambient);
    s.results.push(result);
    if (result) {
      s[result.status]++;
      if (item.guessed) s.guessed++;
    } else if (item.why === "unknown") s.unknown++;
    else if (item.why === "not-fitted" || item.why === "not-a-part") s.notFitted++;
    else s.uncovered++;
  }
  return s;
}

export const marginOf = (c: DeratingCheck) => (c.limit === null || c.applied === null ? null : Number((c.limit - c.applied).toPrecision(12)));
/** Applied ÷ rated: the stress ratio. */
export const stressOf = (c: DeratingCheck) => (c.applied === null || !c.rated ? null : c.applied / c.rated);

const figure = (n: number | null) => (n === null ? "" : String(Number(n.toPrecision(6))));

/** One row a check. With `violations`, only the checks over their limit. */
export function deratingCsv(items: DeratingItem[], ambient: string, violations: boolean): string {
  const rows = [["Reference", "Qty", "Value", "MPN", "Category", "Line result", "Check", "Result", "Applied", "Rated", "Stress ratio", "Limit", "Margin", "Unit", "Source (EEE-INST-002)"]];
  items.forEach((item) => {
    const lead = [item.ref, String(item.qty), item.value, item.mpn, item.category || item.why];
    const result = deratingResult(item, ambient);
    if (!result) {
      if (!violations) rows.push([...lead, "not screened", "", "", "", "", "", "", "", "", ""]);
      return;
    }
    for (const c of result.checks) {
      if (violations && c.status !== "fail") continue;
      const s = DERATING_SOURCES[c.source];
      rows.push([...lead, result.status, c.id, c.status, figure(c.applied), figure(c.rated), figure(stressOf(c)), figure(c.limit), figure(marginOf(c)), c.unit, `Section ${s.section}, ${s.table}, page ${s.page}`]);
    }
  });
  return csv(rows);
}

export { deratingNumber };
