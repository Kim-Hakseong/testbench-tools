/// <reference lib="webworker" />
// STDF worker: the file is read, summed up and exported here, so that a lot with
// millions of results never blocks the page.
import {
  figures, histogram, partTable, StdfError, StdfFile, testTable,
  type StdfBin, type StdfCell, type StdfFigures, type StdfLot, type StdfWafer,
} from "@testbench/bench-core/src/files/stdf";
import { writeXlsx, XLSX_MAX_COLUMNS, XLSX_MAX_ROWS } from "@testbench/bench-core/src/files/xlsx";
import { serve } from "@/lib/worker-serve";

export type StdfRequest =
  | { type: "open"; file: File }
  | { type: "histogram"; test: number; steps: number }
  | { type: "map"; wafer: number }
  | { type: "write"; what: "parts" | "tests"; as: "xlsx" | "csv"; decimal: "." | "," };

export interface StdfTestRow extends StdfFigures {
  number: number; name: string; pin: string; unit: string; low1: number | null; high1: number | null; executed: number; failed: number; functional: boolean;
}
export interface StdfInfo {
  lot: StdfLot;
  parts: number;
  passed: number;
  retests: number;
  sites: number;
  hard: StdfBin[];
  soft: StdfBin[];
  wafers: StdfWafer[];
  tests: StdfTestRow[];
  texts: string[];
  cut: boolean;
  damaged: number;
}
export interface StdfHistogram { from: number; to: number; counts: Uint32Array }
export interface StdfMap { dies: { x: number; y: number; bin: number; soft: number | null; passed: boolean | null; id: string }[]; flat: string; left: boolean; down: boolean }

let f: StdfFile | null = null;

async function open(file: File, progress: (share: number) => void): Promise<StdfInfo> {
  const s = (f = new StdfFile());
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const packed = head[0] === 0x1f && head[1] === 0x8b;
  let read = 0;
  const counted = file.stream().pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, c) { read += chunk.length; progress(read / file.size); c.enqueue(chunk); },
  }));
  const reader = (packed ? counted.pipeThrough(new DecompressionStream("gzip")) : counted).getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      s.push(value);
    }
  } catch (e) {
    // A cut or damaged gzip file: what came out of it before stays. Anything else is for the reader.
    if (!packed || e instanceof StdfError || s.parts.length === 0) throw e;
    s.cut = true;
  }
  s.finish();
  if (s.parts.length === 0) throw new StdfError("This STDF file holds no tested parts.");
  return {
    lot: s.lot, parts: s.parts.length, passed: s.parts.filter((p) => p.passed).length, retests: s.parts.filter((p) => p.retest).length,
    sites: new Set(s.parts.map((p) => p.head * 256 + p.site)).size,
    hard: s.bins("hard"), soft: s.bins("soft"), wafers: s.wafers,
    tests: s.tests.map((t) => {
      const x = figures(t);
      return { ...x, number: t.number, name: t.name, pin: t.pin, unit: t.unit, low1: t.low, high1: t.high, executed: t.executed, failed: t.failed, functional: t.kind === "functional" };
    }),
    texts: s.texts.slice(0, 1000), cut: s.cut, damaged: s.damaged,
  };
}

function* counted(rows: Iterable<StdfCell[]>, total: number, progress: (share: number) => void): Generator<StdfCell[]> {
  let n = 0;
  for (const r of rows) { if (++n % 500 === 0) progress(n / total); yield r; }
}

serve<StdfRequest>(async (req, progress) => {
  if (req.type === "open") return open(req.file, progress);
  const s = f!;
  if (req.type === "histogram") {
    // The limits belong into the picture, a few wild values do not have to: they go into the outer steps.
    const t = s.tests[req.test]!, x = figures(t);
    let from = Math.min(x.low, t.low ?? Infinity), to = Math.max(x.high, t.high ?? -Infinity);
    const inner = [Math.min(t.low ?? Infinity, x.mean - 8 * x.deviation), Math.max(t.high ?? -Infinity, x.mean + 8 * x.deviation)] as const;
    if (Number.isFinite(x.deviation) && x.deviation > 0) { from = Math.max(from, inner[0]); to = Math.min(to, inner[1]); }
    const room = (to - from) * 0.04 || Math.abs(from) * 0.05 || 1;
    from -= room;
    to += room;
    return { from, to, counts: histogram(t, from, to, req.steps) } satisfies StdfHistogram;
  }
  if (req.type === "map") {
    const at = new Map<string, StdfMap["dies"][number]>(); // a die tested again shows its last result
    for (const p of s.parts) if (p.wafer === req.wafer && p.x !== null && p.y !== null) at.set(`${p.x}/${p.y}`, { x: p.x, y: p.y, bin: p.hardBin, soft: p.softBin, passed: p.passed, id: p.id });
    return { dies: [...at.values()], flat: s.flat, left: s.positiveX === "L", down: s.positiveY === "D" } satisfies StdfMap;
  }
  const rows: Iterable<StdfCell[]> = req.what === "parts" ? partTable(s) : testTable(s), total = req.what === "parts" ? s.parts.length : s.tests.length;
  if (req.as === "xlsx") {
    if (req.what === "parts" && (s.parts.length + 3 > XLSX_MAX_ROWS || s.tests.length + 12 > XLSX_MAX_COLUMNS)) {
      throw new StdfError("An Excel sheet holds at most {r} rows and {c} columns. Save this lot as CSV.", { r: XLSX_MAX_ROWS, c: XLSX_MAX_COLUMNS });
    }
    return writeXlsx([{ name: req.what === "parts" ? "Parts" : "Tests", rows: counted(rows, total, progress), widths: req.what === "tests" ? [11, 32, 12, 8, 11, 11, 8, 8, 12, 12, 12, 12, 8] : undefined }]);
  }
  const separator = req.decimal === "," ? ";" : ",";
  const cell = (v: StdfCell) => {
    if (v === null) return "";
    if (typeof v === "number") return req.decimal === "," ? String(v).replace(".", ",") : String(v);
    return /["\r\n]/.test(v) || v.includes(separator) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const parts: Blob[] = [];
  let text = "﻿";
  for (const r of counted(rows, total, progress)) {
    text += `${r.map(cell).join(separator)}\r\n`;
    if (text.length > 1 << 20) { parts.push(new Blob([text])); text = ""; }
  }
  return new Blob([...parts, text], { type: "text/csv" });
});
