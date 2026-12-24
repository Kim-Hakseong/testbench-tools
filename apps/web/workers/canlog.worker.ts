/// <reference lib="webworker" />
// CAN log worker: the log is read, decoded and written here, so that one with
// millions of frames never blocks the page.
import {
  framesToAsc, framesToCandump, framesToCsv, hexBytes, readCanLog, signalsToCsv, summarize, ERROR,
  type CanLog, type Decimal, type IdSummary, type SignalOptions, type SignalPick,
} from "@testbench/bench-core/src/files/canlog";
import { dbcText, decodeFrame, messageFinder, parseDbc, type Dbc } from "@testbench/bench-core/src/files/dbc";
import { FileSource } from "@/lib/file-source";
import { serve } from "@/lib/worker-serve";

export type CanLogRequest =
  | { type: "open"; file: File }
  | { type: "dbc"; files: File[]; language: string }
  | { type: "last"; row: number }
  | { type: "write"; as: "frames" | "asc" | "candump"; decimal: Decimal }
  | { type: "signals"; picks: SignalPick[]; options: SignalOptions };

export interface CanLogRow extends IdSummary { data: string; messageIndex: number }
export interface CanLogInfo {
  format: string;
  start: number | null;
  frames: number;
  errors: number;
  seconds: number;
  channels: string[];
  others: number;
  damaged: number;
  cut: boolean;
  rows: CanLogRow[];
}
export interface CanLogDbc { dbc: Dbc; rows: CanLogRow[] }
export type LastValues = { signal: number; text: string; label: string | undefined }[];
export interface CanLogOut { blob: Blob; rows: number }

let log: CanLog | null = null;
let dbc: Dbc | null = null;
let rows: CanLogRow[] = [];

function list(): CanLogRow[] {
  const find = dbc ? messageFinder(dbc) : null;
  return (rows = summarize(log!, dbc).map((s) => {
    const m = find?.(s.id, s.extended);
    return { ...s, data: hexBytes(log!.data(s.last)), messageIndex: m ? dbc!.messages.indexOf(m) : -1 };
  }));
}

serve<CanLogRequest>(async (req, progress): Promise<CanLogInfo | CanLogDbc | LastValues | CanLogOut> => {
  if (req.type === "open") {
    let told = 0;
    log = readCanLog(new FileSource(req.file), { progress: (x) => { if (x - told > 0.02) progress((told = x)); } });
    let errors = 0;
    for (let i = 0; i < log.count; i++) if (log.flags(i) & ERROR) errors++;
    return {
      format: log.format, start: log.epoch && log.count ? log.time(0) * 1000 : log.start, frames: log.count, errors,
      seconds: log.count ? log.time(log.count - 1) - log.time(0) : 0,
      channels: log.channels, others: log.others, damaged: log.damaged, cut: log.cut, rows: list(),
    };
  }
  if (req.type === "dbc") {
    const all: Dbc[] = [];
    for (const f of req.files) all.push(parseDbc(dbcText(new Uint8Array(await f.arrayBuffer()), req.language)));
    dbc = { version: "", nodes: [], messages: all.flatMap((d) => d.messages), skipped: all.flatMap((d) => d.skipped) };
    return { dbc, rows: log ? list() : [] };
  }
  const l = log!;
  if (req.type === "last") {
    const r = rows[req.row]!, m = dbc!.messages[r.messageIndex]!;
    return decodeFrame(m, l.data(r.last)).map((d) => ({ signal: m.signals.indexOf(d.signal), text: d.text, label: d.label }));
  }
  const hooks = { keep: (b: Uint8Array) => new Blob([b as BlobPart]), progress };
  const out = req.type === "signals" ? signalsToCsv(l, dbc!, req.picks, req.options, hooks)
    : req.as === "asc" ? framesToAsc(l, hooks) : req.as === "candump" ? framesToCandump(l, hooks) : framesToCsv(l, dbc, req.decimal, hooks);
  return { blob: new Blob(out.parts, { type: req.type === "signals" || req.as === "frames" ? "text/csv" : "text/plain" }), rows: out.rows };
});
