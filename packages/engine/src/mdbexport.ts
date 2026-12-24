// CSV from an Access database. Pure TS, no DOM, no libraries.
//
// Output is handed over in chunks through `keep`, so that a page can turn each
// one into a Blob and a large export does not have to fit in memory at once.

import { BLOB_LIMIT, mdbText, type MdbFilter, type MdbReader, type MdbSort } from "./mdb";

export interface MdbExportOptions<P> {
  keep: (bytes: Uint8Array) => P;
  /** Rows written so far. */
  progress?: (rows: number) => void;
  /** Called for each binary value that is too long to write out: the CSV has its size instead. */
  shortened?: () => void;
}

const utf8 = new TextEncoder();

const csvField = (s: string) => (/[",\r\n]|^ | $/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** One table as CSV: UTF-8 with a mark so that Excel reads it as such, and CRLF line ends. */
export function mdbToCsv<P>(db: MdbReader, table: number, sort: MdbSort | null, filters: MdbFilter[], { keep, progress, shortened }: MdbExportOptions<P>): P[] {
  const parts: P[] = [];
  const { columns } = db.tables[table]!;
  // An empty line is skipped by most programs, so the one empty field of a row is quoted.
  const line = (fields: string[]) => `${fields.length === 1 && fields[0] === "" ? '""' : fields.map(csvField).join(",")}\r\n`;
  let text = `\ufeff${line(columns.map((c) => c.name))}`;
  let done = 0;
  for (const row of db.each(table, sort, filters)) {
    text += line(row.map((v) => {
      if (v instanceof Uint8Array && v.length > BLOB_LIMIT) shortened?.();
      return mdbText(v);
    }));
    done++;
    if (text.length > 1 << 20) {
      parts.push(keep(utf8.encode(text)));
      text = "";
      progress?.(done);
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
