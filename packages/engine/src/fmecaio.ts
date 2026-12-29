// A FMECA worksheet to and from a table: CSV text or the rows of a workbook.
// The columns carry the names of MIL-STD-1629A Figures 101.3 and 102.1. What is
// written is read back cell for cell; calculated columns are not read.

import { decodeBomText, splitDelimited } from "./bom";
import { emptyFmecaRow, fmecaSheet, FMECA_FIELDS, FMECA_LIMIT, isBlankRow, normalLevel, normalSeverity, type FmecaField, type FmecaRow } from "./fmeca";

export const FMECA_HEADERS: Record<FmecaField, string> = {
  id: "Identification number",
  item: "Item / functional identification",
  func: "Function",
  mode: "Failure mode",
  cause: "Failure cause",
  phase: "Mission phase / operational mode",
  local: "Local effects",
  next: "Next higher level effects",
  end: "End effects",
  detection: "Failure detection method",
  provisions: "Compensating provisions",
  severity: "Severity class",
  level: "Probability of occurrence level",
  source: "Failure rate data source",
  beta: "Failure effect probability (beta)",
  alpha: "Failure mode ratio (alpha)",
  lambda: "Part failure rate (per 10^6 h)",
  time: "Operating time (h)",
  remarks: "Remarks",
  s: "RPN severity (S)",
  o: "RPN occurrence (O)",
  d: "RPN detection (D)",
};

/** Other names a column of a foreign sheet may have. */
const ALIASES: Partial<Record<FmecaField, string[]>> = {
  id: ["id", "no", "no.", "identification", "식별번호"],
  item: ["item", "item/functional identification", "item/functional identification (nomenclature)", "nomenclature", "component", "part", "품목", "부품"],
  func: ["기능"],
  mode: ["failure modes", "failure modes and causes", "failure mode and cause", "mode", "고장 모드", "고장모드", "고장형태"],
  cause: ["cause", "failure causes", "causes", "고장 원인", "고장원인"],
  phase: ["mission phase", "phase", "operational mode", "mission phase/operational mode"],
  local: ["local effect"],
  next: ["next higher level", "next higher effect", "next level effects"],
  end: ["end effect"],
  detection: ["failure detection", "detection method"],
  provisions: ["compensating provision"],
  severity: ["severity classification", "severity category", "severity class.", "severity", "심각도"],
  level: ["failure probability", "probability level", "occurrence level"],
  source: ["failure rate source", "data source"],
  beta: ["beta", "β", "failure effect probability", "failure effect probability (β)"],
  alpha: ["alpha", "α", "failure mode ratio", "failure mode ratio (α)"],
  lambda: ["part failure rate", "failure rate (fpmh)", "lambda (fpmh)", "lambda p (fpmh)", "λp (fpmh)"],
  time: ["operating time", "t", "t (h)", "mission time (h)"],
  remarks: ["remark", "notes", "비고"],
  s: ["s", "severity (s)"],
  o: ["o", "occurrence", "occurrence (o)"],
  d: ["d", "detection", "detection (d)"],
};

const clean = (s: string) => s.replace(/^﻿/, "").trim().toLowerCase().replace(/[_\s]+/g, " ").replace(/ ?\/ ?/g, "/");
const COMPUTED = /^(cm|cr|rpn|failure mode crit(icality)? (#|number)|item crit(icality)? (#|number))( x 10\^6)?( \(computed\))?$/;

function columns(header: string[]): { map: Partial<Record<FmecaField, number>>; ignored: string[] } {
  const names = header.map(clean);
  const taken = new Set<number>();
  const map: Partial<Record<FmecaField, number>> = {};
  // The exact names first, so that "Detection" of another sheet does not take the place of one of ours.
  for (const pass of [(f: FmecaField) => [FMECA_HEADERS[f]], (f: FmecaField) => ALIASES[f] ?? []]) {
    for (const field of FMECA_FIELDS) {
      if (map[field] !== undefined) continue;
      for (const wanted of pass(field)) {
        const i = names.findIndex((n, j) => n === clean(wanted) && !taken.has(j));
        if (i < 0) continue;
        map[field] = i;
        taken.add(i);
        break;
      }
    }
  }
  const ignored = header.filter((h, i) => h.trim() !== "" && !taken.has(i) && !COMPUTED.test(names[i]!)).map((h) => h.trim());
  return { map, ignored };
}

export type FmecaImport =
  | { ok: true; rows: FmecaRow[]; ignored: string[] }
  | { ok: false; problem: "no-header" | "too-many" | "no-rows" };

/** The header is the first of the top 40 rows naming the most known columns, at least the item or the failure mode. */
function headerRow(table: string[][]): { at: number; known: number } {
  let at = -1;
  let known = 1;
  table.slice(0, 40).forEach((r, i) => {
    const { map } = columns(r);
    const n = Object.keys(map).length;
    if (n > known && (map.item !== undefined || map.mode !== undefined)) {
      at = i;
      known = n;
    }
  });
  return { at, known };
}

export function fmecaFromTable(table: string[][]): FmecaImport {
  const { at } = headerRow(table);
  if (at < 0) return { ok: false, problem: "no-header" };
  const { map, ignored } = columns(table[at]!);
  const rows: FmecaRow[] = [];
  for (let i = at + 1; i < table.length; i++) {
    const cells = table[i]!;
    const row = emptyFmecaRow();
    for (const f of FMECA_FIELDS) {
      const c = map[f];
      if (c !== undefined) row[f] = (cells[c] ?? "").replace(/\r\n?/g, "\n");
    }
    if (isBlankRow(row)) continue;
    row.severity = normalSeverity(row.severity);
    row.level = normalLevel(row.level);
    if (rows.length === FMECA_LIMIT) return { ok: false, problem: "too-many" };
    rows.push(row);
  }
  return rows.length ? { ok: true, rows, ignored } : { ok: false, problem: "no-rows" };
}

// A cell that a spreadsheet would run as a formula gets an apostrophe in front;
// one that already starts with apostrophes before such a character gets one more,
// so that taking one away is exactly the way back.
const RISKY = /^'*(\s*[=+\-@]|[\t\r])/;
const GUARDED = /^'+(\s*[=+\-@]|[\t\r])/;

const csvText = (s: string) => `"${(RISKY.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`;

export function fmecaFromCsv(bytes: Uint8Array): FmecaImport {
  const text = decodeBomText(bytes);
  let best: string[][] = [];
  let score = -1;
  for (const d of [",", "\t", ";", "|"]) {
    const table = splitDelimited(text, d);
    const found = headerRow(table);
    const value = found.at < 0 ? 0 : found.known;
    if (value > score) {
      best = table;
      score = value;
    }
  }
  return fmecaFromTable(best.map((r) => r.map((c) => (GUARDED.test(c) ? c.slice(1) : c))));
}

/** A workbook stores characters XML cannot hold as _x000B_ and the like. */
const unescapeXlsx = (s: string) => s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));

export function fmecaFromSheet(cells: (string | number | null | undefined)[][]): FmecaImport {
  return fmecaFromTable(Array.from(cells, (r) => Array.from(r ?? [], (c) => (c === null || c === undefined ? "" : typeof c === "number" ? String(c) : unescapeXlsx(c)))));
}

/**
 * Heading and rows, with the calculated Cm, Cr and RPN at the end. `million`
 * gives Cm and Cr times 10^6, as Appendix A of the standard writes them.
 */
export function fmecaTable(rows: FmecaRow[], million: boolean): (string | number)[][] {
  const sheet = fmecaSheet(rows);
  const times = million ? " x 10^6" : "";
  const scale = million ? 1e6 : 1;
  return [
    [...FMECA_FIELDS.map((f) => FMECA_HEADERS[f]), `Cm${times} (computed)`, `Cr${times} (computed)`, "RPN (computed)"],
    ...rows.map((row, i) => {
      const r = sheet.rows[i]!;
      const g = sheet.cr[sheet.group[i]!];
      return [
        ...FMECA_FIELDS.map((f) => row[f]),
        r.cm === null ? "" : r.cm * scale,
        // A sum with modes left out is not the item's number.
        !g || g.cr === null || g.missing ? "" : g.cr * scale,
        r.rpn ?? "",
      ];
    }),
  ];
}

export function fmecaCsv(rows: FmecaRow[], million: boolean): string {
  return "﻿" + fmecaTable(rows, million).map((r) => r.map((c) => (typeof c === "number" ? String(c) : csvText(c))).join(",")).join("\r\n") + "\r\n";
}

/** Rows for the workbook writer: a cell that is exactly a number is written as one. */
export function fmecaWorkbookRows(rows: FmecaRow[], million: boolean): (string | number)[][] {
  return fmecaTable(rows, million).map((r, i) => (i === 0 ? r : r.map((c) => (typeof c === "string" && c !== "" && String(Number(c)) === c && Number.isFinite(Number(c)) ? Number(c) : c))));
}
