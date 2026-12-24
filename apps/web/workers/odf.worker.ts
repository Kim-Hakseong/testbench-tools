/// <reference lib="webworker" />
// OpenDocument worker: the file is unpacked, decrypted and read here, so that a
// large or damaged one never blocks the page. The page asks for what is on the
// screen. A worker that runs too long is ended by the page.
import {
  OdfError, OdfPackage, renderDrawing, sheetPage, TextDocument, Workbook, exactText, shownFormula,
  type CellKind, type OdfInfo, type OdfNote, type Rendered, type RenderOptions, type Sheet,
} from "@testbench/bench-core/src/odf";

export type OdfRequest =
  | { type: "open"; file: File; reader: string; view: RenderOptions }
  /** The same file again, with a password. */
  | { type: "unlock"; password: string }
  | { type: "render"; view: RenderOptions }
  | { type: "sheet"; sheet: number }
  | { type: "cells"; sheet: number; rows: [number, number]; columns: [number, number] }
  | { type: "find"; text: string }
  | { type: "copy"; sheet: number; rows: [number, number]; columns: [number, number] }
  | { type: "csv"; sheet: number; separator: string; exact: boolean }
  | { type: "print"; sheet: number };

export interface ShownDocument extends Omit<Rendered, "pictures"> {
  pictures: Blob[];
}

export interface OdfOpened {
  kind: OdfPackage["kind"];
  encrypted: boolean;
  info: OdfInfo;
  notes: OdfNote[];
  /** Of a spreadsheet. */
  sheets: { name: string; hidden: boolean; rows: number; columns: number }[];
  /** Whether the file writes numbers with a comma: its CSV then needs another separator. */
  comma: boolean;
  /** Of every other file. */
  document: ShownDocument | null;
}

export interface PlacedDrawing {
  /** From the corner of the cell it hangs on, or of the sheet, in points. */
  row: number;
  column: number;
  x: number;
  y: number;
  width: number;
  height: number;
  picture: Blob | null;
  document: ShownDocument | null;
}

export interface SheetShape {
  /** Points; hidden ones are negative. */
  widths: Float32Array;
  /** Runs of rows of the same height: the row behind each run, and its height. */
  runEnds: Uint32Array;
  runHeights: Float32Array;
  drawings: PlacedDrawing[];
  /** More pictures or charts than are shown. */
  undrawn: number;
}

export interface GridCell {
  row: number;
  column: number;
  rowSpan: number;
  columnSpan: number;
  look: number;
  kind: CellKind;
  text: string;
  /** The stored value where it says more than the text. */
  exact: string | null;
  formula: string | null;
  comment: string | null;
  link: string | null;
}

export interface GridLook {
  css: string;
  /** The text may run over empty cells beside it. */
  overflows: boolean;
  aligned: boolean;
}

export interface GridCells {
  cells: GridCell[];
  looks: Record<number, GridLook>;
}

export interface Found {
  /** sheet, row, column of each hit, one after the other */
  hits: Int32Array;
  /** There are more. */
  more: boolean;
}

export type OdfResponse =
  | { id: number; kind: "result"; result: unknown; notes: OdfNote[] }
  | { id: number; kind: "error"; code: string; template: string };

const MAX_HITS = 10_000;
const MAX_DRAWINGS = 200;

let data: Uint8Array | null = null;
let reader = "en-US";
let view: RenderOptions = { layout: "page", changes: "marked" };
let pack: OdfPackage | null = null;
let book: Workbook | null = null;
let text: TextDocument | null = null;
/** The newest search; older ones stop. */
let search = 0;
const looks = new Map<string, number>();

function shown(r: Rendered): ShownDocument {
  return { ...r, pictures: r.pictures.map((p) => new Blob([p.bytes as BlobPart], { type: p.type })) };
}

function open(password: string | null): OdfOpened {
  pack = book = text = null;
  looks.clear();
  const p = new OdfPackage(data!, password);
  const base = { kind: p.kind, encrypted: p.encrypted, info: p.info };
  if (p.kind === "sheet") {
    const w = new Workbook(p, reader);
    if (w.shown.length === 0) throw new OdfError("no-content");
    pack = p;
    book = w;
    data = null; // the workbook holds what it needs
    return {
      ...base, notes: p.notes, comma: w.styles.locale.decimal === ",", document: null,
      sheets: w.shown.map((t) => ({ name: t.name, hidden: t.hidden, rows: t.rowCount, columns: t.columnCount })),
    };
  }
  const d = new TextDocument(p, reader);
  const document = shown(d.render(view));
  pack = p;
  text = d;
  data = null;
  return { ...base, notes: p.notes, comma: false, sheets: [], document };
}

const points = (s: string | undefined): number => {
  const m = /^(-?[\d.]+)(cm|mm|in|pt|pc|px)$/.exec(s ?? "");
  return m ? Math.min(20_000, Math.max(-20_000, Number(m[1]) * { cm: 28.3465, mm: 2.83465, in: 72, pt: 1, pc: 12, px: 0.75 }[m[2] as "cm"]) || 0) : 0;
};

function shape(w: Workbook, t: Sheet): SheetShape {
  const runs = w.rowRuns(t);
  let end = 0;
  const drawings: PlacedDrawing[] = [];
  for (const d of t.drawings.slice(0, MAX_DRAWINGS)) {
    const n = w.drawing(d);
    if (!n || n.name === "draw:control") continue;
    const line = n.get("svg:x1") !== undefined;
    const at = (a: string) => points(n.get(a));
    const x = line ? Math.min(at("svg:x1"), at("svg:x2")) : at("svg:x"), y = line ? Math.min(at("svg:y1"), at("svg:y2")) : at("svg:y");
    const document = shown(renderDrawing(pack!, w.styles, reader, n));
    // A picture and nothing else needs no frame of its own.
    const only = document.pictures.length === 1 && /<body><img [^>]*><\/body>/.test(document.html) ? document.pictures[0]! : null;
    drawings.push({
      row: d.cell?.row ?? -1, column: d.cell?.column ?? -1, x, y,
      width: line ? Math.abs(at("svg:x1") - at("svg:x2")) : at("svg:width"), height: line ? Math.abs(at("svg:y1") - at("svg:y2")) : at("svg:height"),
      picture: only, document: only ? null : document,
    });
  }
  return {
    widths: Float32Array.from(w.columnWidths(t), (c) => (c.hidden ? -Math.max(1, c.width) : c.width)),
    runEnds: Uint32Array.from(runs, (r) => (end += r.times)),
    runHeights: Float32Array.from(runs, (r) => (r.hidden ? -Math.max(1, r.height) : r.height)),
    drawings, undrawn: Math.max(0, t.drawings.length - MAX_DRAWINGS),
  };
}

function cells(w: Workbook, t: Sheet, rows: [number, number], columns: [number, number]): GridCells {
  const out: GridCells = { cells: [], looks: {} };
  for (const c of w.window(t, rows[0], rows[1], columns[0], columns[1])) {
    const { value: v } = c;
    let look = looks.get(c.style);
    if (look === undefined) looks.set(c.style, (look = looks.size));
    out.looks[look] ??= w.look(c.style);
    const exact = v.kind === "text" || v.kind === "empty" ? null : exactText(v, false);
    out.cells.push({
      row: c.row, column: c.column, rowSpan: v.rowSpan, columnSpan: v.columnSpan, look, kind: v.kind,
      text: v.text.length > 3000 ? `${v.text.slice(0, 3000)}…` : v.text, exact: exact === v.text ? null : exact,
      formula: v.formula === null ? null : shownFormula(v.formula).slice(0, 3000), comment: v.comment?.slice(0, 3000) ?? null, link: v.link?.slice(0, 2000) ?? null,
    });
  }
  return out;
}

const pause = () => new Promise((r) => setTimeout(r));

async function find(w: Workbook, wanted: string): Promise<Found> {
  const mine = ++search;
  const q = wanted.toLowerCase();
  const hits: number[] = [];
  let until = performance.now() + 30;
  for (const [i, t] of w.shown.entries()) {
    let seen = 0;
    for (const [row, column, v] of w.each(t)) {
      if (v.text.toLowerCase().includes(q)) {
        if (hits.length >= MAX_HITS * 3) return { hits: Int32Array.from(hits), more: true };
        hits.push(i, row, column);
      }
      if ((++seen & 1023) === 0 && performance.now() > until) {
        await pause();
        if (mine !== search) return { hits: new Int32Array(0), more: false };
        until = performance.now() + 30;
      }
    }
  }
  return { hits: Int32Array.from(hits), more: false };
}

async function run(req: OdfRequest): Promise<unknown> {
  if (req.type === "open") {
    search++; // a search in the old file stops
    pack = book = text = data = null; // room for the next file
    ({ reader, view } = req);
    data = new Uint8Array(await req.file.arrayBuffer());
    return open(null);
  }
  if (req.type === "unlock") return open(req.password);
  if (req.type === "render") {
    view = req.view;
    return shown(text!.render(view));
  }
  const w = book!;
  if (req.type === "find") return find(w, req.text);
  const t = w.shown[req.sheet]!;
  switch (req.type) {
    case "sheet": return shape(w, t);
    case "cells": return cells(w, t, req.rows, req.columns);
    case "copy": return w.copy(t, req.rows[0], req.rows[1], req.columns[0], req.columns[1]);
    case "print": return sheetPage(w, t);
    case "csv": {
      // The mark in front tells Excel that the text is Unicode.
      const { parts, complete } = w.csv(t, { separator: req.separator, exact: req.exact }, (s) => new Blob([s]));
      return { blob: new Blob(["﻿", ...parts], { type: "text/csv" }), complete };
    }
  }
}

self.onmessage = async (e: MessageEvent<{ id: number; req: OdfRequest }>) => {
  const { id, req } = e.data;
  try {
    const result = await run(req);
    self.postMessage({ id, kind: "result", result, notes: pack?.notes ?? [] } satisfies OdfResponse);
  } catch (error) {
    const known = error instanceof OdfError ? error : null;
    const template = known
      ? known.template
      : error instanceof DOMException
        ? "The browser could not read this file. It may have been moved or changed since you chose it."
        : error instanceof RangeError
          ? "This file is too large for the memory of this browser."
          : "This file could not be read. It may be damaged.";
    self.postMessage({ id, kind: "error", code: known?.code ?? "", template } satisfies OdfResponse);
  }
};
