/// <reference lib="webworker" />
// Access database worker: the file is read, sorted, filtered and exported here,
// so a large database never blocks the page. The file is read in pieces with a
// bounded cache rather than loaded whole.
import {
  MdbError,
  MdbReader,
  mdbText,
  mdbToCsv,
  type MdbCell,
  type MdbColumn,
  type MdbFilter,
  type MdbLink,
  type MdbQuery,
  type MdbSort,
  type MdbSource,
  type MdbWarning,
} from "@testbench/bench-core/src/mdb";

/** A cell ready to show. Binary data is only counted. */
export type ShownCell = string | boolean | null | { bytes: number };

export interface MdbView {
  table: number;
  sort: MdbSort | null;
  filters: MdbFilter[];
}

export type MdbRequest =
  | { type: "open"; file: File }
  | ({ type: "rows"; offset: number; limit: number; full: boolean } & MdbView)
  | ({ type: "csv" } & MdbView);

export interface MdbInfo {
  format: string;
  tables: { name: string; columns: MdbColumn[]; rows: number }[];
  queries: MdbQuery[];
  links: MdbLink[];
  warnings: MdbWarning[];
}

export interface MdbRows {
  rows: ShownCell[][];
  count: number;
  /** Long values on these rows that a damaged file no longer holds. */
  unreadable: number;
}

export interface MdbFileOut {
  blob: Blob;
  unreadable: number;
  /** Binary values too long to write out, given as their size. */
  shortened: number;
}

export type MdbResponse =
  | { id: number; kind: "result"; result: MdbInfo | MdbRows | MdbFileOut }
  | { id: number; kind: "progress"; rows: number }
  | { id: number; kind: "error"; template: string; params: Record<string, string | number> };

const CHUNK = 256 * 1024;
const MAX_CHUNKS = 256; // 64 MB

class FileSource implements MdbSource {
  readonly size: number;
  private readonly chunks = new Map<number, Uint8Array>();
  private readonly reader = new FileReaderSync();

  constructor(private readonly file: File) {
    this.size = file.size;
  }

  private chunk(n: number): Uint8Array {
    let c = this.chunks.get(n);
    if (!c) {
      c = new Uint8Array(this.reader.readAsArrayBuffer(this.file.slice(n * CHUNK, (n + 1) * CHUNK)));
      if (this.chunks.size >= MAX_CHUNKS) this.chunks.delete(this.chunks.keys().next().value!);
      this.chunks.set(n, c);
    }
    return c;
  }

  // Pages are 2 or 4 KB and aligned, so one never spans two chunks.
  read(at: number, length: number): Uint8Array {
    const from = at % CHUNK;
    return this.chunk(Math.floor(at / CHUNK)).subarray(from, from + length);
  }
}

const SHORT = 300;

function show(v: MdbCell, full: boolean): ShownCell {
  if (v === null || typeof v === "boolean") return v;
  if (v instanceof Uint8Array) return { bytes: v.length };
  const s = mdbText(v);
  return full || s.length <= SHORT ? s : `${s.slice(0, SHORT)}…`;
}

let db: MdbReader | null = null;
/** The newest request for a page of rows; the page has stopped waiting for older ones. */
let latest = -1;

function run(id: number, req: MdbRequest): MdbInfo | MdbRows | MdbFileOut {
  if (req.type === "open") {
    const opened = MdbReader.open(new FileSource(req.file));
    db = opened;
    return {
      format: opened.format,
      tables: opened.tables.map((t, i) => ({ ...t, rows: opened.rowCount(i) })),
      queries: opened.queries,
      links: opened.links,
      warnings: opened.warnings,
    };
  }
  if (!db) throw new Error("no file is open");
  if (req.type === "rows") {
    db.rows(req.table, 0, 0, req.sort, req.filters); // sorts and filters, so that only the rows shown are counted below
    const before = db.unreadableValues;
    const rows = db.rows(req.table, req.offset, req.limit, req.sort, req.filters).map((r) => r.map((v) => show(v, req.full)));
    return { rows, count: db.rowCount(req.table, req.filters), unreadable: db.unreadableValues - before };
  }
  const before = db.unreadableValues;
  let shortened = 0;
  const parts = mdbToCsv(db, req.table, req.sort, req.filters, {
    keep: (bytes) => new Blob([bytes as BlobPart]),
    progress: (rows) => self.postMessage({ id, kind: "progress", rows } satisfies MdbResponse),
    shortened: () => shortened++,
  });
  return { blob: new Blob(parts, { type: "text/csv" }), unreadable: db.unreadableValues - before, shortened };
}

self.onmessage = async (e: MessageEvent<{ id: number; req: MdbRequest }>) => {
  const { id, req } = e.data;
  if (req.type === "rows" && !req.full) {
    // While a big table was being sorted, more requests may have queued up. Answer only the last.
    latest = id;
    await new Promise((r) => setTimeout(r));
    if (latest !== id) return self.postMessage({ id, kind: "result", result: { rows: [], count: 0, unreadable: 0 } } satisfies MdbResponse);
  }
  try {
    self.postMessage({ id, kind: "result", result: run(id, req) } satisfies MdbResponse);
  } catch (error) {
    const known = error instanceof MdbError
      ? { template: error.template, params: error.params }
      : {
          template: error instanceof DOMException
            ? "The browser could not read this file. It may have been moved or changed since you chose it."
            : "This file could not be read. It may be damaged.",
          params: {},
        };
    self.postMessage({ id, kind: "error", ...known } satisfies MdbResponse);
  }
};
