// Reads a bill of materials exported by a CAD program: delimited text (KiCad,
// Altium, OrCAD, a spreadsheet saved as CSV) or the rows of a workbook. Pure TS,
// no DOM. Nothing is dropped silently: every row below the header becomes a line.

export const BOM_FIELDS = ["ref", "qty", "mpn", "description", "value", "package", "dnp"] as const;
export type BomField = (typeof BOM_FIELDS)[number];
export type BomMapping = Partial<Record<BomField, number>>;

export const BOM_LIMIT = 20_000;

export interface BomLine {
  ref: string;
  qty: number;
  mpn: string;
  description: string;
  value: string;
  package: string;
  /** Marked "do not populate": listed, not counted. */
  dnp: boolean;
  /** 1-based row in the file, for messages. */
  row: number;
  /** "qty-from-ref": no quantity column value; "qty-mismatch": it disagrees with the designators; "qty-bad": unreadable, counted as the designators. */
  warnings: ("qty-from-ref" | "qty-mismatch" | "qty-bad")[];
}

/** UTF-8 and UTF-16 by their marks; otherwise UTF-8, then the Korean and western code pages. */
export function decodeBomText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    if (isKorean(bytes)) {
      try {
        return new TextDecoder("euc-kr", { fatal: true }).decode(bytes);
      } catch {
        // not Korean after all
      }
    }
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/**
 * True when every byte above 127 is one of a pair above 160, as Korean text is
 * written. A western "µF" or "±5" is not: there an ASCII letter or digit follows,
 * which the Korean decoder would swallow into a wrong syllable.
 */
function isKorean(bytes: Uint8Array): boolean {
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i]! < 0x80) continue;
    if (bytes[i]! < 0xa1 || (bytes[i + 1] ?? 0) < 0xa1) return false;
    i++;
  }
  return true;
}

export function splitDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const HEADERS: Record<BomField, string[]> = {
  ref: ["reference", "references", "ref", "refs", "designator", "designators", "reference designator", "reference designators", "refdes", "ref des", "part reference", "참조", "참조번호", "참조 번호", "부품번호"],
  qty: ["qty", "quantity", "qnty", "count", "qty per board", "quantity per pcb", "수량"],
  mpn: ["mpn", "manufacturer part number", "manufacturer part", "mfr part number", "mfg part number", "mfr part #", "manufacturer part #", "mfr. part #", "mfr pn", "mfg pn", "manufacturer pn", "part number", "제조사 품번", "품번"],
  description: ["description", "desc", "part description", "설명", "품명"],
  value: ["value", "val", "comment", "part", "값", "정격"],
  package: ["footprint", "package", "pcb footprint", "case", "case/package", "package/case", "pattern", "패키지", "풋프린트"],
  dnp: ["dnp", "dni", "do not populate", "do not place", "fitted", "미실장"],
};

const clean = (s: string) => s.trim().toLowerCase().replace(/[_\s]+/g, " ");

/** Which column holds what, judged by the header names. Earlier names win. */
export function guessBomMapping(header: string[]): BomMapping {
  const names = header.map(clean);
  const taken = new Set<number>();
  const map: BomMapping = {};
  for (const field of BOM_FIELDS) {
    for (const wanted of HEADERS[field]) {
      const i = names.findIndex((n, j) => n === wanted && !taken.has(j));
      if (i < 0) continue;
      map[field] = i;
      taken.add(i);
      break;
    }
  }
  return map;
}

/** The header is the first of the top rows that names the most known columns (at least two). */
export function findBomHeader(rows: string[][]): number {
  let best = 0;
  let score = 1;
  rows.slice(0, 40).forEach((r, i) => {
    const n = Object.keys(guessBomMapping(r)).length;
    if (n > score) {
      best = i;
      score = n;
    }
  });
  return best;
}

/** Comma, semicolon, tab or bar: the one that gives the best header. */
export function parseBomText(text: string): string[][] {
  const top = text.split(/\r\n|\r|\n/, 60).join("\n");
  let chosen = ",";
  let best = -1;
  for (const d of ["\t", ",", ";", "|"]) {
    const rows = splitDelimited(top, d);
    const header = rows[findBomHeader(rows)] ?? [];
    const score = Object.keys(guessBomMapping(header)).length * 1000 + Math.min(header.length, 100);
    if (header.length > 1 && score > best) {
      chosen = d;
      best = score;
    }
  }
  return splitDelimited(text, chosen);
}

/** Number of parts named by "R1, R2 R5-R8"; 0 when the cell is empty. */
export function countDesignators(cell: string): number {
  const joined = cell.replace(/\s*([-–~])\s*/g, "$1").trim();
  if (!joined) return 0;
  let n = 0;
  for (const item of joined.split(/[\s,;]+/)) {
    if (!item) continue;
    const range = /^([A-Za-z_]+)(\d+)(?:[-–~]|\.\.)([A-Za-z_]*)(\d+)$/.exec(item);
    const span = range && (!range[3] || range[3].toUpperCase() === range[1]!.toUpperCase()) ? Number(range[4]) - Number(range[2]) : -1;
    n += span > 0 && span < 10_000 ? span + 1 : 1;
  }
  return n;
}

const YES = /^(1|y|yes|true|x|dnp|dni|do not populate|not fitted|미실장)$/i;
const NOT_FITTED = /^(0|n|no|false|not fitted)$/i;

/** OrCAD reports draw a line of underscores under the header. */
const isRule = (r: string[]) => r.every((c) => /^[\s_=-]*$/.test(c));

export function bomLines(rows: string[][], headerRow: number, map: BomMapping): { lines: BomLine[]; cut: boolean } {
  const header = rows[headerRow] ?? [];
  const fittedColumn = map.dnp !== undefined && clean(header[map.dnp] ?? "") === "fitted";
  const lines: BomLine[] = [];
  /** Quantity cell of each line as written, to redo it after a wrapped list. */
  const written: string[] = [];
  let cut = false;
  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i]!;
    if (isRule(r)) continue;
    const at = (f: BomField) => (map[f] === undefined ? "" : (r[map[f]!] ?? "").trim());
    const ref = at("ref");
    const previous = lines[lines.length - 1];
    // A long designator list that the program wrapped onto the next row.
    if (previous && ref && /,\s*$/.test(previous.ref) && !at("qty") && !at("value") && !at("description") && !at("mpn")) {
      previous.ref = `${previous.ref.trim()} ${ref}`;
      continue;
    }
    if (lines.length >= BOM_LIMIT) {
      cut = true;
      break;
    }
    const dnpCell = at("dnp");
    written.push(at("qty"));
    lines.push({
      ref,
      qty: 0,
      mpn: at("mpn"),
      description: at("description"),
      value: at("value"),
      package: at("package"),
      // Some programs have no column for it and write it as the value.
      dnp: (fittedColumn ? NOT_FITTED.test(dnpCell) : YES.test(dnpCell)) || /^(dnp|dni|do not populate|미실장)(?![a-z0-9])/i.test(at("value")),
      row: i + 1,
      warnings: [],
    });
  }
  lines.forEach((l, i) => {
    l.ref = l.ref.replace(/,\s*$/, "");
    const named = countDesignators(l.ref);
    const text = written[i]!.replace(/(\d),(?=\d{3}\b)/g, "$1");
    const n = /^\d+(\.0+)?$/.test(text) ? Number(text) : NaN;
    if (Number.isFinite(n)) {
      l.qty = n;
      if (named > 0 && named !== n) l.warnings.push("qty-mismatch");
    } else {
      l.qty = named || 1;
      l.warnings.push(text ? "qty-bad" : "qty-from-ref");
    }
  });
  return { lines, cut };
}

/** One CSV cell. A leading = + - @ would run as a formula when the file is opened in a spreadsheet. */
export function csvCell(s: string): string {
  const safe = /^[\s]*[=+\-@]/.test(s) || /^[\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}
