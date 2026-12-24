// Tables for the measurement system analysis: pasted text or cells of a workbook become studies.
// Pure TS, no DOM. Nothing is guessed in silence: the page shows which column was taken for what.

import type { AttributeInput, MsaNote, MsaTest } from "./msa";
import type { Cell } from "./xlsx";

const note = (template: string, params: Record<string, string | number> = {}): MsaNote => ({ template, params });

export type DecimalSign = "." | ",";

/** Splits text into cells. Quotes work as in RFC 4180; the separator is found out. */
export function splitTable(text: string): string[][] {
  // Excel writes and reads a first line "sep=;".
  const told = /^\ufeff?sep=(.)\r?\n/i.exec(text);
  const source = told ? text.slice(told[0].length) : text.replace(/^\ufeff/, "");
  const lines = source.split(/\r\n|\n|\r/).filter((l) => l.trim() !== "").slice(0, 30);
  const separator = told ? told[1]!
    : lines.some((l) => l.includes("\t")) ? "\t"
    // A comma may be a decimal sign beside semicolons, never the other way round.
    : lines.filter((l) => l.includes(";")).length * 2 >= lines.length && lines.length > 0 ? ";"
    : lines.some((l) => l.includes(",")) ? "," : " ";
  if (separator === " ") return source.split(/\r\n|\n|\r/).filter((l) => l.trim() !== "").map((l) => l.trim().split(/\s+/));

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let fresh = true;
  const put = () => { row.push(cell.trim()); cell = ""; fresh = true; };
  const line = () => { put(); if (row.some((c) => c !== "")) rows.push(row); row = []; };
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (source[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && fresh && cell.trim() === "") { quoted = true; cell = ""; fresh = false; }
    else if (c === separator) put();
    else if (c === "\n" || c === "\r") { if (c === "\r" && source[i + 1] === "\n") i++; line(); }
    else cell += c;
  }
  line();
  return rows;
}

const POINT = /^[+-]?(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?([eE][+-]?\d+)?$/;
const COMMA = /^[+-]?(\d{1,3}(\.\d{3})+|\d+)?(,\d*)?([eE][+-]?\d+)?$/;

/** A number, null for an empty cell, or undefined for anything else. */
export function toNumber(cell: Cell | undefined, sign: DecimalSign): number | null | undefined {
  if (cell === null || cell === undefined || cell === "") return null;
  if (typeof cell === "number") return Number.isFinite(cell) ? cell : undefined;
  const s = cell.trim().replace(/[\u2212–]/g, "-").replace(/[\u00a0\u202f']/g, "");
  if (s === "") return null;
  if (!/\d/.test(s) || !(sign === "." ? POINT : COMMA).test(s)) return undefined;
  const v = Number(sign === "." ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(v) ? v : undefined;
}

/**
 * The decimal sign that a table uses. One cell can be read in both ways ("1,234"), so all of them are
 * looked at: only a cell that makes no sense with the other sign decides.
 */
export function findDecimal(rows: readonly (readonly Cell[])[]): { sign: DecimalSign; sure: boolean } {
  let point = 0;
  let comma = 0;
  let either = 0;
  for (const r of rows) {
    for (const c of r) {
      if (typeof c !== "string" || !/\d/.test(c) || !/[.,]/.test(c)) continue;
      const a = toNumber(c, ".") !== undefined;
      const b = toNumber(c, ",") !== undefined;
      if (a && !b) point++;
      else if (b && !a) comma++;
      else if (a && b) either += c.includes(",") ? 1 : 0;
    }
  }
  if (comma === point) return { sign: comma === 0 && either > 0 ? "," : ".", sure: comma === 0 && either === 0 };
  return { sign: comma > point ? "," : ".", sure: comma === 0 || point === 0 };
}

const say = (c: Cell | undefined): string => (c === null || c === undefined ? "" : String(c).trim());
const plain = (s: string): string => s.toLowerCase().replace(/[\s._\-/#:()[\]]+/g, " ").trim();

const NAMES = {
  part: /^(parts?|part (no|nr|number|id|name)|sn|s n|serials?|serial (no|nr|number)|samples?|specimen|units?|unit (id|no|under test)|uuts?|duts?|board|device|piece|item|teile?|teil (nr|nummer)|teilenummer|prüfling|prüflinge|prüfteil|muster|seriennummer|serien nr|werkstück|부품|부품 ?(번호|명)|시료|시료 ?(번호|명)|샘플|제품|제품 ?번호|시리얼|시리얼 ?번호|部品|部品 ?番号|サンプル|製品|ワーク|零件|零件 ?号|样品|产品|序列号)$/,
  operator: /^(operators?|op|appraisers?|inspectors?|testers?|stations?|test station|fixtures?|sites?|users?|technician|machine|prüfer|prüferin|bediener|werker|prüfplatz|platz|station|gerät|adapter|측정자|평가자|작업자|검사자|검사원|시험자|장비|설비|스테이션|測定者|検査者|作業者|オペレーター?|検査員|设备|操作员|操作者|检验员|测量者|评价人|工位)$/,
  trial: /^(trials?|trial (no|nr|number)|runs?|repeats?|repetitions?|replicates?|reps?|loops?|wiederholung(en)?|durchgang|durchlauf|versuch|messung (nr|no)|반복|반복 ?(횟수|수)|회차|차수|시행|試行|繰り返し|回数|回|重复|次数|试验)$/,
  test: /^(tests?|test ?names?|characteristics?|parameters?|features?|measurement name|step|step name|prüfschritt|merkmal|messgröße|parameter|항목|시험 ?항목|측정 ?항목|특성|検査項目|測定項目|項目|特性|测试项目?|参数|项目)$/,
  value: /^(values?|readings?|measurements?|measured|measured value|results?|data|y|wert|messwert|istwert|ergebnis|decisions?|entscheidung|urteil|판정|判定|측정값|측정치|값|결과|測定値|値|测量值|数值|结果)$/,
  lsl: /^(lsl\b.*|lower|lower (spec|specification|limit|spec limit|specification limit|test limit)|low|low limit|min|minimum|ltl|usg|ugw|untere (toleranz|toleranzgrenze|spezifikationsgrenze|grenze)|untergrenze|하한|하한 ?(값|치|규격)|규격 ?하한|下限|下限値|下限 ?规格|规格下限)( \w+)?$/,
  usl: /^(usl\b.*|upper|upper (spec|specification|limit|spec limit|specification limit|test limit)|high|high limit|max|maximum|utl|osg|ogw|obere (toleranz|toleranzgrenze|spezifikationsgrenze|grenze)|obergrenze|상한|상한 ?(값|치|규격)|규격 ?상한|上限|上限値|上限 ?规格|规格上限)( \w+)?$/,
  unit: /^(units?|uom|einheit|단위|単位|单位)$/,
  reference: /^(references?|ref|reference value|known value( of the part)?|true value|nominal|master|standard|soll|sollwert|referenz|referenzwert|bezugswert|기준|기준값|참값|기준치|基準値|参照値|基準|标准值|参考值|基准值)$/,
  skip: /^(date|time|date time|timestamp|datetime|datum|uhrzeit|zeit|날짜|시간|일시|日付|時刻|日时|日期|时间|status|pass fail|result|overall|comment|remark|kommentar|bemerkung|비고|備考|备注|no|nr|index|row|zeile)$/,
  truth: /^(truth|true|reference|ref|standard|master|expected|known|attribute|correct|soll|referenz|richtig|wahr|기준|정답|참값|기준값|正解|基準|标准|基准)$/,
} as const;

type Role = keyof typeof NAMES;
const is = (role: Role, c: Cell | undefined): boolean => NAMES[role].test(plain(say(c)));

export interface TableLayout {
  /** Row of the names, or -1 when the table has none. */
  header: number;
  part: number;
  /** -1: one operator or station. */
  operator: number;
  /** -1: none. The trial number itself is not needed. */
  trial: number;
  /** -1: one column for each test. Otherwise the column with the name of the test … */
  test: number;
  /** … and the one with the reading. */
  value: number;
  decimal: DecimalSign;
}

const width = (rows: readonly (readonly Cell[])[]): number => rows.reduce((w, r) => Math.max(w, r.length), 0);

export function columnNames(rows: readonly (readonly Cell[])[], header: number): string[] {
  return Array.from({ length: width(rows) }, (_, i) => (header >= 0 ? say(rows[header]![i]) : "") || `#${i + 1}`);
}

/** What the columns seem to be. */
export function findLayout(rows: readonly (readonly Cell[])[]): TableLayout {
  const decimal = findDecimal(rows).sign;
  let header = -1;
  let best = 0;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const r = rows[i]!;
    if (r.filter((c) => say(c) !== "").length < 2 || !r.some((c) => is("part", c))) continue;
    // The row that names the most columns. "Unit" alone may be a serial number or the unit of the readings.
    const score = (r.some((c) => is("part", c) && !is("unit", c)) ? 4 : 1)
      + (["operator", "trial", "test"] as const).filter((k) => r.some((c) => is(k, c))).length;
    if (score > best) { best = score; header = i; }
  }
  const none = header < 0;
  if (none) {
    // The first row that is followed by numbers, if it holds none itself.
    for (let i = 0; i + 1 < Math.min(rows.length, 40); i++) {
      const numbers = (r: readonly Cell[]) => r.filter((c) => typeof toNumber(c, decimal) === "number").length;
      if (rows[i]!.length >= 2 && numbers(rows[i]!) === 0 && numbers(rows[i + 1]!) > 0 && !is("lsl", rows[i + 1]![0]) && !is("usl", rows[i + 1]![0])) { header = i; break; }
    }
  }
  const names = header >= 0 ? rows[header]! : [];
  const find = (role: Role, taken: number[]) => names.findIndex((c, i) => !taken.includes(i) && is(role, c));
  let part = find("part", []);
  let operator = find("operator", [part]);
  let trial = find("trial", [part, operator]);
  let test = find("test", [part, operator, trial]);
  let value = test < 0 ? -1 : find("value", [part, operator, trial, test]);
  if (part < 0) {
    part = [0, 1, 2].find((i) => i !== operator && i !== trial && i !== test) ?? 0;
    // Three columns or more without names: part, operator, readings.
    if (operator < 0 && width(rows) >= 3 && (none || header < 0)) operator = part + 1;
  }
  if (test >= 0 && value < 0) {
    value = names.findIndex((c, i) => ![part, operator, trial, test].includes(i) && !is("lsl", c) && !is("usl", c) && !is("unit", c) && !is("skip", c) && typeof toNumber(rows[header + 1]?.[i], decimal) === "number");
    if (value < 0) test = -1;
  }
  return { header, part, operator, trial, test, value, decimal };
}

/** Limits that the user typed or pasted, by the name of the test. */
export type LimitTable = Map<string, { lsl: number | null; usl: number | null; unit?: string }>;

/** Lines of name, lower limit, upper limit and, if wanted, unit. */
export function readLimits(text: string): { limits: LimitTable; bad: string[] } {
  const limits: LimitTable = new Map();
  const bad: string[] = [];
  if (text.trim() === "") return { limits, bad };
  const rows = splitTable(text);
  const { sign } = findDecimal(rows.map((r) => r.slice(1, 3)));
  for (const r of rows) {
    if (is("lsl", r[1]) || is("usl", r[2])) continue; // a row of names
    const lsl = toNumber(r[1], sign);
    const usl = toNumber(r[2], sign);
    if (say(r[0]) === "" || lsl === undefined || usl === undefined) bad.push(r.join("  "));
    else limits.set(say(r[0]), { lsl, usl, unit: say(r[3]) || undefined });
  }
  return { limits, bad };
}

export const TEST_LIMIT = 1000;

/** The tests of a table, each with its own readings. */
export function readTests(rows: readonly (readonly Cell[])[], layout: TableLayout, typed: LimitTable = new Map()): { tests: MsaTest[]; notes: MsaNote[]; unused: string[] } {
  const { header, part, operator, trial, test, value, decimal } = layout;
  const names = columnNames(rows, header);
  const notes: MsaNote[] = [];
  const unused: string[] = [];
  const data: { r: readonly Cell[]; line: number }[] = [];
  /** Rows above and below the names that hold limits or units for each column. */
  const given: Partial<Record<"lsl" | "usl" | "unit", readonly Cell[]>> = {};
  rows.forEach((r, i) => {
    if (i === header) return;
    const first = r.slice(0, Math.max(1, Math.min(3, Math.max(part, operator, trial) + 1)));
    // Below the names a part may be called "Low" or "Max", so there the word has to be clear.
    const clear = i < header || first.some((c) => /[lu]sl|limit|grenze|toleranz|^unit$|einheit|[상하]한|단위|[上下]限|单位|単位/i.test(say(c)));
    const role = clear ? (["lsl", "usl", "unit"] as const).find((k) => first.some((c) => is(k, c))) : undefined;
    if (role && test < 0) given[role] ??= r;
    // Numbers above the names that nobody understands may be limits.
    else if (i < header && test < 0 && r.some((c) => typeof toNumber(c, decimal) === "number")) notes.push(note("Row {n} above the column names was not understood: {text}", { n: i + 1, text: r.map(say).filter(Boolean).slice(0, 4).join(" · ").slice(0, 80) }));
    else if (i > header && r.some((c) => say(c) !== "")) data.push({ r, line: i + 1 });
  });
  const nameless = data.filter((d) => say(d.r[part]) === "").length;
  if (nameless > 0) notes.push(note("{n} rows without a part are left out.", { n: nameless }));
  const used = data.filter((d) => say(d.r[part]) !== "");

  const tests = new Map<string, MsaTest>();
  const place = (line: number, column: string): string => `${column}, ${line}`;
  const add = (t: MsaTest, r: readonly Cell[], line: number, column: number) => {
    const v = toNumber(r[column], decimal);
    if (v === null) return;
    if (v === undefined) {
      if (t.text.count++ === 0) t.text = { count: 1, example: say(r[column]).slice(0, 40), where: place(line, names[column]!) };
      return;
    }
    t.part.push(say(r[part]));
    t.operator.push(operator >= 0 ? say(r[operator]) : "");
    t.value.push(v);
  };
  const fresh = (name: string): MsaTest => ({ name, unit: "", lsl: null, usl: null, part: [], operator: [], value: [], text: { count: 0, example: "", where: "" } });

  if (test >= 0 && value >= 0) {
    const role = (k: Role) => names.findIndex((n, i) => ![part, operator, trial, test, value].includes(i) && is(k, n));
    const lsl = role("lsl");
    const usl = role("usl");
    const unit = role("unit");
    for (const { r, line } of used) {
      const name = say(r[test]);
      if (name === "") continue;
      let t = tests.get(name);
      if (!t) {
        if (tests.size >= TEST_LIMIT) continue;
        t = fresh(name);
        const number = (c: number) => (c >= 0 ? toNumber(r[c], decimal) ?? null : null);
        t.lsl = number(lsl);
        t.usl = number(usl);
        t.unit = unit >= 0 ? say(r[unit]) : "";
        tests.set(name, t);
      }
      add(t, r, line, value);
    }
  } else {
    for (let c = 0; c < names.length; c++) {
      if (c === part || c === operator || c === trial) continue;
      const filled = used.filter((d) => say(d.r[c]) !== "");
      if (filled.length === 0) continue;
      const numbers = filled.filter((d) => typeof toNumber(d.r[c], decimal) === "number").length;
      if (numbers === 0 || (header >= 0 && is("skip", names[c])) || (header >= 0 && (is("trial", names[c]) || is("lsl", names[c]) || is("usl", names[c])))) {
        unused.push(names[c]!);
        continue;
      }
      if (tests.size >= TEST_LIMIT) { unused.push(names[c]!); continue; }
      let name = names[c]!;
      for (let k = 2; tests.has(name); k++) name = `${names[c]} (${k})`;
      const t = fresh(name);
      const limit = (k: "lsl" | "usl") => toNumber(given[k]?.[c], decimal) ?? null;
      t.lsl = limit("lsl");
      t.usl = limit("usl");
      t.unit = say(given.unit?.[c]);
      for (const { r, line } of used) add(t, r, line, c);
      tests.set(name, t);
    }
  }
  if (tests.size >= TEST_LIMIT) notes.push(note("Only the first {n} tests are used.", { n: TEST_LIMIT }));
  const everywhere = typed.get("*");
  for (const t of tests.values()) {
    const l = typed.get(t.name) ?? everywhere;
    if (!l) continue;
    t.lsl = l.lsl;
    t.usl = l.usl;
    if (l.unit) t.unit = l.unit;
  }
  const strangers = [...typed.keys()].filter((k) => k !== "*" && !tests.has(k));
  if (strangers.length > 0) notes.push(note("Limits for tests that are not in the data: {names}.", { names: strangers.slice(0, 5).join(", ") }));
  return { tests: [...tests.values()], notes, unused };
}

/** One column for each test, readings below; rows named LSL, USL, Reference, Unit are recognised. */
export interface ColumnSeries {
  name: string;
  unit: string;
  lsl: number | null;
  usl: number | null;
  reference: number | null;
  values: number[];
  text: number;
}

export function readColumns(rows: readonly (readonly Cell[])[]): ColumnSeries[] {
  const { sign } = findDecimal(rows);
  const w = width(rows);
  const labelled = rows.some((r) => is("lsl", r[0]) || is("usl", r[0]) || is("reference", r[0]) || is("unit", r[0]));
  const from = labelled ? 1 : 0;
  const role = (k: "lsl" | "usl" | "reference" | "unit") => (labelled ? rows.find((r) => is(k, r[0])) : undefined);
  const rest = rows.filter((r) => !labelled || !(["lsl", "usl", "reference", "unit"] as const).some((k) => is(k, r[0])));
  const isNames = rest.length > 0 && rest[0]!.slice(from).every((c) => typeof toNumber(c, sign) !== "number");
  const names = isNames ? rest[0]! : [];
  const out: ColumnSeries[] = [];
  for (let c = from; c < w; c++) {
    const s: ColumnSeries = {
      name: say(names[c]) || `#${c - from + 1}`, unit: say(role("unit")?.[c]), values: [], text: 0,
      lsl: toNumber(role("lsl")?.[c], sign) ?? null, usl: toNumber(role("usl")?.[c], sign) ?? null, reference: toNumber(role("reference")?.[c], sign) ?? null,
    };
    for (const r of rest.slice(isNames ? 1 : 0)) {
      const v = toNumber(r[c], sign);
      if (typeof v === "number") s.values.push(v);
      else if (v === undefined) s.text++;
    }
    if (s.values.length > 0 || s.text > 0) out.push(s);
  }
  return out;
}

/** Two columns (reference, reading), or one column for each reference with its value on top. */
export function readPairs(rows: readonly (readonly Cell[])[]): { pairs: { reference: number; value: number }[]; text: number } {
  const { sign } = findDecimal(rows);
  const numeric = (r: readonly Cell[]) => r.map((c) => toNumber(c, sign));
  const table = rows.map(numeric);
  const start = table.findIndex((r) => r.filter((v) => typeof v === "number").length >= 2);
  const pairs: { reference: number; value: number }[] = [];
  if (start < 0) return { pairs, text: 0 };
  let text = 0;
  const names = start > 0 ? rows[start - 1]! : [];
  const x = names.findIndex((c) => is("reference", c));
  const y = names.findIndex((c, i) => i !== x && is("value", c));
  if (x >= 0 && y >= 0) {
    for (const r of table.slice(start)) {
      const a = r[x];
      const b = r[y];
      if (typeof a === "number" && typeof b === "number") pairs.push({ reference: a, value: b });
      else if (a === undefined || b === undefined) text++;
    }
    return { pairs, text };
  }
  const w = Math.max(...table.slice(start).map((r) => r.length));
  if (w <= 2) {
    for (const [a, b] of table.slice(start)) {
      if (typeof a === "number" && typeof b === "number") pairs.push({ reference: a, value: b });
      else if (a === undefined || b === undefined) text++;
    }
    return { pairs, text };
  }
  const references = table[start]!;
  for (const r of table.slice(start + 1)) {
    r.forEach((v, c) => {
      const reference = references[c];
      if (typeof reference !== "number") return;
      if (typeof v === "number") pairs.push({ reference, value: v });
      else if (v === undefined) text++;
    });
  }
  return { pairs, text };
}

/** One row for each check: a label, then the readings. */
export function readChecks(rows: readonly (readonly Cell[])[]): { checks: { label: string; values: number[] }[]; text: number } {
  const { sign } = findDecimal(rows);
  let body = rows.filter((r) => r.some((c) => say(c) !== ""));
  if (body.length > 0 && !body[0]!.slice(1).some((c) => typeof toNumber(c, sign) === "number")) body = body.slice(1);
  let text = 0;
  const checks = body.map((r) => {
    const values: number[] = [];
    for (const c of r.slice(1)) {
      const v = toNumber(c, sign);
      if (typeof v === "number") values.push(v);
      else if (v === undefined) text++;
    }
    return { label: say(r[0]), values };
  });
  return { checks, text };
}

const PASS = /^(1|p|pass|passed|ok|good|go|yes|y|true|accept(ed)?|io|i\.o\.|gut|ja|gutteil|합격|양품|적합|양호|合格|良品|良|是|通过)$/i;
const FAIL = /^(0|f|fail|failed|nok|ng|n\.?ok|bad|no ?go|nogo|no|n|false|reject(ed)?|nio|n\.i\.o\.|schlecht|nein|ausschuss|불합격|불량|부적합|不合格|不良|不良品|否|未通过)$/i;

/** true for pass, false for fail, null for empty, undefined for anything else. */
export function toDecision(c: Cell | undefined): boolean | null | undefined {
  const s = say(c);
  return s === "" ? null : PASS.test(s) ? true : FAIL.test(s) ? false : undefined;
}

/**
 * Decisions as a list (part, appraiser, decision, and the right answer) or as a table with a column for
 * each trial, whose names end in the number of the trial: "Kim 1", "Kim 2", "Lee 1".
 */
export function readDecisions(rows: readonly (readonly Cell[])[]): AttributeInput | { problem: MsaNote } {
  const header = rows.findIndex((r) => r.some((c) => is("part", c)));
  if (header < 0) return { problem: note("The first row must name the columns: Part, Truth, and the appraisers, or Part, Appraiser, Result.") };
  const names = rows[header]!;
  const data = rows.slice(header + 1).filter((r) => r.some((c) => say(c) !== ""));
  const part = names.findIndex((c) => is("part", c));
  const truth = names.findIndex((c, i) => i !== part && is("truth", c));
  const operator = names.findIndex((c, i) => i !== part && i !== truth && is("operator", c));
  const parts: string[] = [];
  const answers = new Map<string, boolean | null>();
  const wrong = (c: Cell | undefined, line: number) => ({ problem: note("“{value}” in row {line} is neither pass nor fail. Use 1 and 0, or pass and fail.", { value: say(c), line }) });
  const appraisers = new Map<string, Map<string, boolean[]>>();
  const see = (r: readonly Cell[], line: number): MsaNote | string => {
    const p = say(r[part]);
    if (!answers.has(p)) { parts.push(p); answers.set(p, null); }
    if (truth >= 0) {
      const t = toDecision(r[truth]);
      if (t === undefined) return wrong(r[truth], line).problem;
      const old = answers.get(p);
      if (t !== null && old !== null && old !== t) return note("Part {part} has two different right answers.", { part: p });
      if (t !== null) answers.set(p, t);
    }
    return p;
  };
  const put = (who: string, p: string, d: boolean) => {
    const a = appraisers.get(who) ?? new Map<string, boolean[]>();
    a.set(p, [...(a.get(p) ?? []), d]);
    appraisers.set(who, a);
  };
  const trial = names.findIndex((c, i) => i !== part && i !== truth && i !== operator && is("trial", c));
  if (operator >= 0) {
    const free = names.map((_, i) => i).filter((i) => ![part, truth, operator, trial].includes(i));
    const result = free.find((i) => is("value", names[i])) ?? free.find((i) => data.some((r) => typeof toDecision(r[i]) === "boolean")) ?? -1;
    if (result < 0) return { problem: note("There is no column with the decisions.") };
    for (const [i, r] of data.entries()) {
      const p = see(r, header + i + 2);
      if (typeof p !== "string") return { problem: p };
      const d = toDecision(r[result]);
      if (d === undefined) return wrong(r[result], header + i + 2);
      if (d !== null) put(say(r[operator]), p, d);
    }
  } else {
    const columns = names.map((c, i) => ({ i, who: say(c).replace(/[\s_\-.#]*(trial|versuch|t|r|반복|회)?[\s_\-.#]*\d+$/i, "").trim() || say(c) })).filter((c) => c.i !== part && c.i !== truth && say(names[c.i]) !== "");
    for (const [i, r] of data.entries()) {
      const p = see(r, header + i + 2);
      if (typeof p !== "string") return { problem: p };
      for (const c of columns) {
        const d = toDecision(r[c.i]);
        if (d === undefined) return wrong(r[c.i], header + i + 2);
        if (d !== null) put(c.who, p, d);
      }
    }
  }
  return {
    parts, truth: parts.map((p) => answers.get(p)!),
    appraisers: [...appraisers].map(([name, m]) => ({ name, decisions: parts.map((p) => m.get(p) ?? []) })),
  };
}
