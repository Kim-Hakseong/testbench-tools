/// <reference lib="webworker" />
// TDMS worker: the file is read in pieces and written out here, so that one of
// several gigabytes neither blocks the page nor fills the memory.
import {
  tdmsPropertyRows, TdmsReader, tdmsTable, tdmsText,
  type TdmsCell, type TdmsGroupInfo, type TdmsPick, type TdmsProperties, type TdmsTimeColumn,
} from "@testbench/bench-core/src/files/tdmsread";
import { writeXlsx, XLSX_MAX_ROWS, type XlsxCell, type XlsxSheet } from "@testbench/bench-core/src/files/xlsx";
import { FileSource } from "@/lib/file-source";
import { serve } from "@/lib/worker-serve";

export type TdmsRequest =
  | { type: "open"; file: File }
  | { type: "look"; pick: TdmsPick; count: number; buckets: number }
  | { type: "write"; as: "xlsx" | "csv"; picks: TdmsPick[]; time: TdmsTimeColumn; decimal: "." | "," };

export interface TdmsInfo { properties: TdmsProperties; groups: TdmsGroupInfo[]; warnings: { template: string; params: Record<string, string | number> }[] }
/** The first values of a channel, and for the plot the smallest and largest one in each of many equal stretches. */
export interface TdmsLook { first: string[]; min: Float64Array; max: Float64Array; low: number; high: number; mean: number }
export interface TdmsOut { blob: Blob; rows: number; sheets: number }

let f: TdmsReader | null = null;

function csv(picks: TdmsPick[], time: TdmsTimeColumn, decimal: "." | ",", progress: (share: number) => void): TdmsOut {
  const table = tdmsTable(f!, picks, time, true), separator = decimal === "," ? ";" : ",";
  const cell = (v: TdmsCell): string => {
    if (v === null) return "";
    if (typeof v === "number") return decimal === "," ? String(v).replace(".", ",") : String(v);
    const s = typeof v === "string" ? v : v.text;
    return /["\r\n]/.test(s) || s.includes(separator) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const parts: Blob[] = [];
  let text = `﻿${table.heads.map(cell).join(separator)}\r\n`, n = 0;
  for (const row of table.cells()) {
    text += `${row.map(cell).join(separator)}\r\n`;
    n++;
    if (text.length > 1 << 20) { parts.push(new Blob([text])); text = ""; progress(n / table.rows); }
  }
  return { blob: new Blob([...parts, text], { type: "text/csv" }), rows: table.rows, sheets: 1 };
}

async function xlsx(picks: TdmsPick[], time: TdmsTimeColumn, progress: (share: number) => void): Promise<TdmsOut> {
  // A sheet for each group, and more than one where a group is longer than a sheet.
  const sheets: XlsxSheet[] = [], groups = [...new Set(picks.map((p) => p.group))], LONGEST = XLSX_MAX_ROWS - 1;
  let total = 0, done = 0;
  for (const g of groups) {
    const own = picks.filter((p) => p.group === g), length = tdmsTable(f!, own, time, false).rows;
    total += length;
    for (let from = 0; from === 0 || from < length; from += LONGEST) {
      const table = tdmsTable(f!, own, time, false, from, from + LONGEST);
      const rows = function* (): Generator<XlsxCell[]> {
        yield table.heads;
        for (const row of table.cells()) {
          if (++done % 5000 === 0) progress(done / total);
          yield row.map((v) => (v !== null && typeof v === "object" ? { date: v.ms } : v));
        }
      };
      sheets.push({ name: f!.groups[g]!.name, rows: rows(), widths: table.heads.map((h) => Math.max(12, h.length + 2, h.startsWith("Time (") ? 24 : 0)) });
    }
  }
  sheets.push({ name: "Properties", rows: tdmsPropertyRows(f!), widths: [20, 24, 32, 50] });
  return { blob: await writeXlsx(sheets), rows: total, sheets: sheets.length };
}

function look({ group, channel }: TdmsPick, count: number, buckets: number): TdmsLook {
  const { length, kind } = f!.groups[group]!.channels[channel]!, start = f!.read(group, channel, 0, count);
  const n = Math.min(buckets, length), min = new Float64Array(n).fill(NaN), max = new Float64Array(n).fill(NaN);
  let low = Infinity, high = -Infinity, sum = 0, seen = 0;
  for (let at = 0; kind === "number" && at < length; at += 65536) {
    const v = f!.read(group, channel, at, 65536).numbers;
    for (let i = 0; i < v.length; i++) {
      const x = v[i]!, b = Math.min(n - 1, Math.floor(((at + i) / length) * n));
      if (!Number.isFinite(x)) continue;
      if (!(min[b]! <= x)) min[b] = x;
      if (!(max[b]! >= x)) max[b] = x;
      if (x < low) low = x;
      if (x > high) high = x;
      sum += x;
      seen++;
    }
  }
  return { first: Array.from(start.numbers, (_, i) => tdmsText(start, i)), min, max, low: seen ? low : NaN, high: seen ? high : NaN, mean: seen ? sum / seen : NaN };
}

serve<TdmsRequest>((req, progress): TdmsInfo | TdmsLook | TdmsOut | Promise<TdmsOut> => {
  if (req.type === "open") {
    f = TdmsReader.open(new FileSource(req.file));
    return { properties: f.properties, groups: f.groups, warnings: f.warnings };
  }
  if (req.type === "look") return look(req.pick, req.count, req.buckets);
  return req.as === "csv" ? csv(req.picks, req.time, req.decimal, progress) : xlsx(req.picks, req.time, progress);
});
