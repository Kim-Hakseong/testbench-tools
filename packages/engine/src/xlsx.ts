// Reads the values out of an Excel workbook (.xlsx, .xlsm). Pure TS, no DOM.
//
// Only what a table of numbers needs: sheet names, texts, numbers. No formulas are calculated; the
// value that Excel stored is used. A damaged file gives a reason, never a part of its numbers.

import { T_CDATA, T_CLOSE, T_END, T_OPEN, T_TEXT, XmlScanner } from "./odfxml";
import { Zip } from "./odfzip";

export type Cell = string | number | null;

export interface XlsxSheet {
  name: string;
  hidden: boolean;
  rows: Cell[][];
  /** The sheet is larger than what was read. */
  cut: boolean;
}

export type XlsxProblem = "encrypted-or-xls" | "not-xlsx" | "ods" | "too-large" | "damaged";

export class XlsxError extends Error {
  constructor(readonly code: XlsxProblem) {
    super(code);
  }
}

const PART = 300_000_000;
export const XLSX_LIMITS = { rows: 100_000, columns: 4_000, cells: 3_000_000 };

/** Cells of other programs may carry a prefix: <x:c>. */
const local = (s: XmlScanner): string => {
  const n = s.string(s.nameFrom, s.nameTo);
  const i = n.indexOf(":");
  return i < 0 ? n : n.slice(i + 1);
};

const attribute = (s: XmlScanner, name: string): string | null => {
  s.rewind();
  while (s.attribute()) {
    const n = s.string(s.aFrom, s.aTo);
    if (n === name || n.endsWith(`:${name}`)) return s.value();
  }
  return null;
};

function sharedStrings(b: Uint8Array): string[] {
  const out: string[] = [];
  const s = new XmlScanner(b);
  let text = "";
  let inText = false;
  for (let t = s.next(); t !== T_END; t = s.next()) {
    if (t === T_OPEN) {
      const n = local(s);
      if (n === "si") {
        text = "";
        if (s.empty) out.push("");
      } else if (n === "t") inText = !s.empty;
      else if (n === "rPh") s.skip(); // reading aids for Japanese
    } else if (t === T_CLOSE) {
      const n = local(s);
      if (n === "si") out.push(text);
      else if (n === "t") inText = false;
    } else if (inText && (t === T_TEXT || t === T_CDATA)) text += s.string(s.from, s.to, t === T_CDATA);
  }
  return out;
}

/** "AB12" to column and row, counted from 0; null when it is something else. */
export function cellPosition(ref: string): [number, number] | null {
  const m = /^\$?([A-Za-z]{1,3})\$?([0-9]{1,7})$/.exec(ref);
  if (!m) return null;
  let c = 0;
  for (const ch of m[1]!.toUpperCase()) c = c * 26 + ch.charCodeAt(0) - 64;
  return [c - 1, Number(m[2]) - 1];
}

function readSheet(b: Uint8Array, strings: string[]): { rows: Cell[][]; cut: boolean } {
  const rows: Cell[][] = [];
  let cut = false;
  let count = 0;
  let row = -1;
  let column = -1;
  let type = "n";
  let text = "";
  let open = false;
  let inCell = false;
  const s = new XmlScanner(b);
  for (let t = s.next(); t !== T_END; t = s.next()) {
    if (t === T_OPEN) {
      const n = local(s);
      if (n === "row") {
        const r = Number(attribute(s, "r"));
        row = Number.isInteger(r) && r > 0 ? r - 1 : row + 1;
        column = -1;
        if (row >= XLSX_LIMITS.rows) return { rows, cut: true };
      } else if (n === "c") {
        const at = cellPosition(attribute(s, "r") ?? "");
        column = at ? at[0] : column + 1;
        if (at) row = at[1];
        if (row < 0) row = 0;
        if (row >= XLSX_LIMITS.rows) return { rows, cut: true };
        type = attribute(s, "t") ?? "n";
        text = "";
        inCell = !s.empty;
      } else if (n === "v" || n === "t") open = inCell && !s.empty;
      else if (n === "f" || n === "rPh") s.skip();
    } else if (t === T_CLOSE) {
      const n = local(s);
      if (n === "v" || n === "t") open = false;
      else if (n === "c" && inCell) {
        inCell = false;
        if (text === "") continue;
        if (column >= XLSX_LIMITS.columns) { cut = true; continue; }
        if (++count > XLSX_LIMITS.cells) return { rows, cut: true };
        let value: Cell;
        if (type === "s") value = strings[Number(text)] ?? null;
        else if (type === "b") value = text === "1" ? "TRUE" : "FALSE";
        else if (type === "n") value = text.trim() !== "" && Number.isFinite(Number(text)) ? Number(text) : text;
        else value = text;
        if (value === null || value === "") continue;
        while (rows.length <= row) rows.push([]);
        const r = rows[row]!;
        while (r.length < column) r.push(null);
        r[column] = value;
      }
    } else if (open && (t === T_TEXT || t === T_CDATA)) text += s.string(s.from, s.to, t === T_CDATA);
  }
  return { rows, cut };
}

/** Every worksheet of the workbook, in its order. */
export function readXlsx(bytes: Uint8Array): XlsxSheet[] {
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new XlsxError("encrypted-or-xls");
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b ? Zip.open(bytes) : null;
  if (!zip) throw new XlsxError("not-xlsx");
  if (zip.entry("mimetype")) throw new XlsxError("ods");
  const part = (name: string): Uint8Array | null => {
    const e = zip.entry(name) ?? zip.entries.find((x) => x.name.toLowerCase() === name.toLowerCase());
    const u = e ? zip.file(e.name, PART) : null;
    // Half a table would give a result that looks right and is not.
    if (u && !u.complete) throw new XlsxError(u.bytes.length >= PART ? "too-large" : "damaged");
    return u?.bytes ?? null;
  };
  const book = part("xl/workbook.xml");
  if (!book) throw new XlsxError(zip.repaired ? "damaged" : "not-xlsx");

  const targets = new Map<string, string>();
  const relations = part("xl/_rels/workbook.xml.rels");
  if (relations) {
    const s = new XmlScanner(relations);
    for (let t = s.next(); t !== T_END; t = s.next()) {
      if (t !== T_OPEN || local(s) !== "Relationship") continue;
      const id = s.get("Id");
      const target = s.get("Target");
      if (id && target) targets.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target}`.replace(/\/\.\//g, "/"));
    }
  }
  const listed: { name: string; id: string; hidden: boolean }[] = [];
  const s = new XmlScanner(book);
  for (let t = s.next(); t !== T_END; t = s.next()) {
    if (t === T_OPEN && local(s) === "sheet") listed.push({ name: attribute(s, "name") ?? "", id: attribute(s, "id") ?? "", hidden: (attribute(s, "state") ?? "visible") !== "visible" });
  }
  const shared = part("xl/sharedStrings.xml");
  const strings = shared ? sharedStrings(shared) : [];
  const sheets: XlsxSheet[] = [];
  listed.forEach((l, i) => {
    const b = part(targets.get(l.id) ?? `xl/worksheets/sheet${i + 1}.xml`);
    // Sheets that hold only a chart are no worksheets.
    if (!b || /chartsheets?\//.test(targets.get(l.id) ?? "")) return;
    sheets.push({ name: l.name, hidden: l.hidden, ...readSheet(b, strings) });
  });
  if (sheets.length === 0) throw new XlsxError("damaged");
  return sheets;
}
