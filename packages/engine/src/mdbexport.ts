// CSV from an Access database. Pure TS, no DOM, no libraries.
//
// Output is handed over in chunks through `keep`, so that a page can turn each
// one into a Blob and a large export does not have to fit in memory at once.

import { mdbText, type MdbFilter, type MdbReader, type MdbSort } from "./mdb";

export interface MdbExportOptions<P> {
  keep: (bytes: Uint8Array) => P;
  /** Rows written so far. */
  progress?: (rows: number) => void;
}

const PAGE = 500;
const utf8 = new TextEncoder();

const csvField = (s: string) => (/[",\r\n]|^ | $/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** One table as CSV: UTF-8 with a mark so that Excel reads it as such, and CRLF line ends. */
export function mdbToCsv<P>(db: MdbReader, table: number, sort: MdbSort | null, filters: MdbFilter[], { keep, progress }: MdbExportOptions<P>): P[] {
  const parts: P[] = [];
  const count = db.rowCount(table, filters);
  let text = `\ufeff${db.tables[table]!.columns.map((c) => csvField(c.name)).join(",")}\r\n`;
  for (let at = 0; at < count; at += PAGE) {
    for (const row of db.rows(table, at, PAGE, sort, filters)) text += `${row.map((v) => csvField(mdbText(v))).join(",")}\r\n`;
    if (text.length > 1 << 20) {
      parts.push(keep(utf8.encode(text)));
      text = "";
      progress?.(Math.min(count, at + PAGE));
    }
  }
  parts.push(keep(utf8.encode(text)));
  return parts;
}

/** A table name as a file name: characters a file system refuses become `_`. */
export function mdbFileName(name: string): string {
  const base = name.replace(/[/\\:*?"<>|\u0000-\u001f]/g, "_");
  return base === "" || base.startsWith(".") ? `_${base}` : base;
}
