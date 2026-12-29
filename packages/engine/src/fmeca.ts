// FMECA worksheet after MIL-STD-1629A (24 November 1980), a public US government
// standard: Task 101 (FMEA) and Task 102 (criticality analysis). Pure TS, no DOM.
//
// Cm = beta * alpha * lambda_p * t          Task 102, 3.2.1.6, p. 102-4
// Cr = sum of Cm of one item under one severity classification and mission
//      phase                                Task 102, 3.2.1.7, pp. 102-4, 102-5
//
// Ported from Ram.Core/Fmeca (RPN and the checks of a worksheet), which refused
// the criticality numbers because it had no record of the model. RPN is not part
// of MIL-STD-1629A. No AIAG-VDA action priority table is used.
//
// Every cell is kept as the text that was typed or read, so that a worksheet
// comes back from a file as it was.

export const FMECA_FIELDS = [
  "id", "item", "func", "mode", "cause", "phase", "local", "next", "end", "detection", "provisions",
  "severity", "level", "source", "beta", "alpha", "lambda", "time", "remarks", "s", "o", "d",
] as const;
export type FmecaField = (typeof FMECA_FIELDS)[number];
export type FmecaRow = Record<FmecaField, string>;

export const FMECA_LIMIT = 20_000;

/** Severity classification categories, General Requirements 4.4.3, pp. 9-10 (wording of the standard). */
export const FMECA_SEVERITY = [
  { id: "I", name: "Catastrophic", text: "A failure which may cause death or weapon system loss (i.e., aircraft, tank, missile, ship, etc.)" },
  { id: "II", name: "Critical", text: "A failure which may cause severe injury, major property damage, or major system damage which will result in mission loss." },
  { id: "III", name: "Marginal", text: "A failure which may cause minor injury, minor property damage, or minor system damage which will result in delay or loss of availability or mission degradation." },
  { id: "IV", name: "Minor", text: "A failure not serious enough to cause injury, property damage, or system damage, but which will result in unscheduled maintenance or repair." },
] as const;
export type FmecaSeverityId = (typeof FMECA_SEVERITY)[number]["id"];

/**
 * Qualitative probability of occurrence levels, Task 102, 3.1, pp. 102-1, 102-2.
 * The share is of the item's overall probability of failure during the operating
 * time; the standard says a level "may be defined" so and leaves the boundary
 * values themselves open, so no level is ever assigned from a number here.
 */
export const FMECA_LEVELS = [
  { id: "A", name: "Frequent", share: "> 0.20" },
  { id: "B", name: "Reasonably probable", share: "> 0.10, < 0.20" },
  { id: "C", name: "Occasional", share: "> 0.01, < 0.10" },
  { id: "D", name: "Remote", share: "> 0.001, < 0.01" },
  { id: "E", name: "Extremely unlikely", share: "< 0.001" },
] as const;

/** Failure effect probability beta, Task 102, 3.2.1.2, p. 102-3. */
export const FMECA_BETA = [
  { effect: "Actual loss", value: "1.00" },
  { effect: "Probable loss", value: "> 0.10 to < 1.00" },
  { effect: "Possible loss", value: "> 0 to 0.10" },
  { effect: "No effect", value: "0" },
] as const;

export function emptyFmecaRow(over: Partial<FmecaRow> = {}): FmecaRow {
  const row = {} as FmecaRow;
  for (const f of FMECA_FIELDS) row[f] = "";
  return { ...row, ...over };
}

export const isBlankRow = (row: FmecaRow) => FMECA_FIELDS.every((f) => row[f].trim() === "");
/** Nothing but perhaps an identification number: a row not yet begun. */
export const isUnstartedRow = (row: FmecaRow) => FMECA_FIELDS.every((f) => f === "id" || row[f].trim() === "");

/** A number as typed; null when the cell is empty, NaN when it is no number. */
export function fmecaNumber(text: string): number | null {
  const s = text.trim();
  if (s === "") return null;
  return /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s) ? Number(s) : NaN;
}

const ROMAN: Record<string, FmecaSeverityId> = { i: "I", ii: "II", iii: "III", iv: "IV", "1": "I", "2": "II", "3": "III", "4": "IV" };

/** "Category II", "ii" and "2" are II; anything else is kept as it is. */
export function normalSeverity(text: string): string {
  const s = text.trim().toLowerCase().replace(/^(category|cat\.?)\s*/, "");
  return ROMAN[s] ?? text.trim();
}

export function normalLevel(text: string): string {
  const m = /^\s*(?:level\s*)?([a-e])\s*$/i.exec(text);
  return m ? m[1]!.toUpperCase() : text.trim();
}

const severityRank = (s: string) => FMECA_SEVERITY.findIndex((c) => c.id === s);

export type FmecaProblem =
  | "item-missing" | "mode-missing" | "duplicate-id"
  | "severity-unknown" | "severity-missing" | "level-unknown"
  | "beta-missing" | "beta-range" | "alpha-missing" | "alpha-range"
  | "lambda-missing" | "lambda-bad" | "time-missing" | "time-bad"
  | "rpn-bad";

export interface FmecaResult {
  /** beta * alpha * lambda_p * t with lambda_p per hour; null while something is missing or wrong. */
  cm: number | null;
  /** S * O * D when all three are whole numbers of at least 1. Not MIL-STD-1629A. */
  rpn: number | null;
  problems: FmecaProblem[];
}

/** One row. Criticality problems are reported only once the row has begun to give quantitative data. */
export function fmecaRow(row: FmecaRow): FmecaResult {
  const problems: FmecaProblem[] = [];
  if (isUnstartedRow(row)) return { cm: null, rpn: null, problems };
  if (!row.item.trim()) problems.push("item-missing");
  if (!row.mode.trim()) problems.push("mode-missing");
  const severity = row.severity.trim();
  if (severity && severityRank(severity) < 0) problems.push("severity-unknown");
  if (row.level.trim() && !FMECA_LEVELS.some((l) => l.id === row.level.trim())) problems.push("level-unknown");

  let cm: number | null = null;
  if (row.beta.trim() || row.alpha.trim() || row.lambda.trim() || row.time.trim()) {
    const beta = fmecaNumber(row.beta);
    const alpha = fmecaNumber(row.alpha);
    const lambda = fmecaNumber(row.lambda);
    const time = fmecaNumber(row.time);
    const share = (v: number | null, missing: FmecaProblem, range: FmecaProblem) => {
      if (v === null) problems.push(missing);
      else if (!(v >= 0 && v <= 1)) problems.push(range);
      else return true;
      return false;
    };
    const amount = (v: number | null, missing: FmecaProblem, bad: FmecaProblem) => {
      if (v === null) problems.push(missing);
      else if (!(v >= 0 && Number.isFinite(v))) problems.push(bad);
      else return true;
      return false;
    };
    const ok = [share(beta, "beta-missing", "beta-range"), share(alpha, "alpha-missing", "alpha-range"), amount(lambda, "lambda-missing", "lambda-bad"), amount(time, "time-missing", "time-bad")];
    if (ok.every(Boolean)) {
      const value = beta! * alpha! * (lambda! / 1e6) * time!;
      if (Number.isFinite(value)) cm = value;
      if (!severity) problems.push("severity-missing");
    }
  }

  let rpn: number | null = null;
  const ranks = [row.s, row.o, row.d].map(fmecaNumber);
  if (ranks.some((v) => v !== null && !(Number.isInteger(v) && v >= 1))) problems.push("rpn-bad");
  else if (ranks.every((v) => v !== null)) rpn = ranks[0]! * ranks[1]! * ranks[2]!;
  return { cm, rpn, problems };
}

/** Item criticality number: one item, one severity classification, one mission phase. */
export interface FmecaItemCr {
  item: string;
  severity: FmecaSeverityId;
  phase: string;
  /** Sum of the Cm that could be calculated; null when none could. */
  cr: number | null;
  /** Failure modes in the group. */
  modes: number;
  /** Of those, without a Cm: the Cr is then only a lower bound. */
  missing: number;
}

export type FmecaItemNote =
  | { kind: "alpha-over" | "alpha-under"; item: string; phase: string; sum: number }
  | { kind: "lambda-differs"; item: string; values: string[] };

export interface FmecaSheet {
  rows: FmecaResult[];
  /** In order of item, then category I first, then phase. */
  cr: FmecaItemCr[];
  notes: FmecaItemNote[];
  /** For each row, its group in cr, or -1. */
  group: number[];
}

/** Rounding of decimal fractions, not a rule of the standard: 0.1 + 0.2 + 0.7 is one. */
const ROUNDING = 1e-9;

export function fmecaSheet(rows: FmecaRow[]): FmecaSheet {
  const results = rows.map(fmecaRow);
  const ids = new Map<string, number>();
  for (const r of rows) {
    const id = r.id.trim().toLowerCase();
    if (id) ids.set(id, (ids.get(id) ?? 0) + 1);
  }
  const groups = new Map<string, FmecaItemCr & { at: number[] }>();
  const alphas = new Map<string, { item: string; phase: string; sum: number }>();
  const lambdas = new Map<string, { item: string; values: Map<number, string> }>();
  rows.forEach((row, i) => {
    const result = results[i]!;
    const id = row.id.trim().toLowerCase();
    if (id && ids.get(id)! > 1) result.problems.push("duplicate-id");
    const item = row.item.trim();
    if (!item) return;
    const phase = row.phase.trim();
    const alpha = fmecaNumber(row.alpha);
    if (alpha !== null && alpha >= 0 && alpha <= 1) {
      const key = JSON.stringify([item, phase]);
      const a = alphas.get(key) ?? { item, phase, sum: 0 };
      a.sum += alpha;
      alphas.set(key, a);
    }
    const lambda = fmecaNumber(row.lambda);
    if (lambda !== null && Number.isFinite(lambda)) {
      const l = lambdas.get(item) ?? { item, values: new Map<number, string>() };
      l.values.set(lambda, row.lambda.trim());
      lambdas.set(item, l);
    }
    const severity = row.severity.trim();
    if (severityRank(severity) < 0) return;
    const key = JSON.stringify([item, severity, phase]);
    const g = groups.get(key) ?? { item, severity: severity as FmecaSeverityId, phase, cr: null, modes: 0, missing: 0, at: [] };
    g.modes++;
    g.at.push(i);
    if (result.cm === null) g.missing++;
    else g.cr = (g.cr ?? 0) + result.cm;
    groups.set(key, g);
  });

  const notes: FmecaItemNote[] = [];
  for (const a of alphas.values()) {
    if (a.sum > 1 + ROUNDING) notes.push({ kind: "alpha-over", ...a });
    else if (a.sum < 1 - ROUNDING) notes.push({ kind: "alpha-under", ...a });
  }
  for (const l of lambdas.values()) if (l.values.size > 1) notes.push({ kind: "lambda-differs", item: l.item, values: [...l.values.values()] });

  const ordered = [...groups.values()].sort((a, b) =>
    compareText(a.item, b.item) || severityRank(a.severity) - severityRank(b.severity) || compareText(a.phase, b.phase));
  const group = rows.map(() => -1);
  ordered.forEach((g, n) => g.at.forEach((i) => { group[i] = n; }));
  return { rows: results, cr: ordered.map(({ at: _, ...g }) => g), notes, group };
}

const collator = new Intl.Collator("en", { numeric: true });
const compareText = (a: string, b: string) => collator.compare(a, b);

export const FMECA_SORTS = ["sheet", "item", "severity", "cm", "cr", "rpn"] as const;
export type FmecaSort = (typeof FMECA_SORTS)[number];

/**
 * Row numbers in the wanted order, those that pass the filter only. Rows without
 * the value sorted by come last; ties keep the order of the sheet.
 */
export function fmecaView(rows: FmecaRow[], sheet: FmecaSheet, sort: FmecaSort, text = "", severity = ""): number[] {
  const needle = text.trim().toLowerCase();
  const picked = rows.map((_, i) => i).filter((i) => {
    const row = rows[i]!;
    if (severity === "-" ? severityRank(row.severity.trim()) >= 0 : severity !== "" && row.severity.trim() !== severity) return false;
    return needle === "" || FMECA_FIELDS.some((f) => row[f].toLowerCase().includes(needle));
  });
  if (sort === "sheet") return picked;
  const cat = (i: number) => {
    const n = severityRank(rows[i]!.severity.trim());
    return n < 0 ? FMECA_SEVERITY.length : n;
  };
  const most = (a: number | null | undefined, b: number | null | undefined) => (b ?? -1) - (a ?? -1);
  return picked.sort((a, b) => {
    if (sort === "item") return compareText(rows[a]!.item.trim(), rows[b]!.item.trim());
    if (sort === "severity") return cat(a) - cat(b);
    if (sort === "cm") return most(sheet.rows[a]!.cm, sheet.rows[b]!.cm);
    if (sort === "cr") return most(sheet.cr[sheet.group[a]!]?.cr, sheet.cr[sheet.group[b]!]?.cr) || (sheet.group[a]! - sheet.group[b]!);
    // As in Ram.Core: by risk priority number, then by severity (the RPN rank), then by id.
    return most(sheet.rows[a]!.rpn, sheet.rows[b]!.rpn) || most(fmecaNumber(rows[a]!.s), fmecaNumber(rows[b]!.s)) || compareText(rows[a]!.id, rows[b]!.id);
  });
}

/**
 * Criticality matrix, Task 102, 4, p. 102-5 and Figure 102.2, p. 102-7: severity
 * across, category I on the right; up, either the item criticality number Cr (here
 * one line for each power of ten) or the probability of occurrence level.
 */
export interface FmecaMatrix {
  /** From the top. `key` is a level, a power of ten, or null for Cr = 0. */
  lines: { key: string | number | null; cells: string[][] }[];
  /** Failure modes (level) or item groups (Cr) that have no place. */
  left: number;
}

/** Categories as the matrix shows them, from the left. */
export const FMECA_MATRIX_COLUMNS: FmecaSeverityId[] = ["IV", "III", "II", "I"];
const DECADES = 12;

export function fmecaMatrix(rows: FmecaRow[], sheet: FmecaSheet, by: "cr" | "level", scale = 1): FmecaMatrix {
  const cells = () => FMECA_MATRIX_COLUMNS.map(() => [] as string[]);
  let left = 0;
  if (by === "level") {
    const lines = FMECA_LEVELS.map((l) => ({ key: l.id as string, cells: cells() }));
    rows.forEach((row, i) => {
      if (isUnstartedRow(row)) return;
      const line = lines.find((l) => l.key === row.level.trim());
      const column = FMECA_MATRIX_COLUMNS.indexOf(row.severity.trim() as FmecaSeverityId);
      if (line && column >= 0) line.cells[column]!.push(row.id.trim() || `#${i + 1}`);
      else left++;
    });
    return { lines, left };
  }
  const phases = new Set(sheet.cr.map((g) => g.phase)).size > 1;
  const placed: { decade: number | null; column: number; label: string; cr: number }[] = [];
  for (const g of sheet.cr) {
    if (g.cr === null) { left++; continue; }
    const cr = g.cr * scale;
    placed.push({
      decade: cr > 0 ? Number(cr.toExponential(9).split("e")[1]) : null,
      column: FMECA_MATRIX_COLUMNS.indexOf(g.severity),
      label: `${g.item}${phases && g.phase ? ` (${g.phase})` : ""}${g.missing ? " *" : ""}`,
      cr,
    });
  }
  // Modes outside categories I to IV are in no group.
  left += rows.filter((row, i) => !isUnstartedRow(row) && sheet.group[i] === -1).length;
  placed.sort((a, b) => b.cr - a.cr);
  const decades = placed.flatMap((p) => (p.decade === null ? [] : [p.decade]));
  const lines: FmecaMatrix["lines"] = [];
  if (decades.length) {
    const top = Math.max(...decades);
    const bottom = Math.max(Math.min(...decades), top - DECADES + 1);
    for (let d = top; d >= bottom; d--) lines.push({ key: d, cells: cells() });
    // The lowest line also takes everything smaller.
    for (const p of placed) if (p.decade !== null) lines[top - Math.max(p.decade, bottom)]!.cells[p.column]!.push(p.label);
  }
  const zero = placed.filter((p) => p.decade === null);
  if (zero.length) {
    const line = { key: null, cells: cells() };
    for (const p of zero) line.cells[p.column]!.push(p.label);
    lines.push(line);
  }
  return { lines, left };
}

/** Numbers of the worksheet: four significant figures, as the standard's example gives three. */
export const formatCriticality = (v: number) =>
  v === 0 ? "0" : Math.abs(v) >= 1e-3 && Math.abs(v) < 1e6 ? String(Number(v.toPrecision(4))) : Number(v.toPrecision(4)).toExponential();
