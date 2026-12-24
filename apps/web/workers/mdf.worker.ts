/// <reference lib="webworker" />
// Measurement file worker: the file is read, reduced for the plot and exported
// here, so a file of several gigabytes never blocks the page.
import {
  mdfEnvelope, MdfReader, mdfSpan, mdfText, mdfToCsv,
  type MdfCsvOptions, type MdfEnvelope, type MdfGroup, type MdfPick, type MdfWarning,
} from "@testbench/bench-core/src/files/mdf";
import { FileSource } from "@/lib/file-source";
import { serve } from "@/lib/worker-serve";

export type MdfRequest =
  | { type: "open"; file: File }
  | { type: "plot"; pick: MdfPick; from: number; to: number; buckets: number }
  | { type: "texts"; pick: MdfPick }
  | { type: "csv"; picks: MdfPick[]; options: MdfCsvOptions };

export interface MdfInfo {
  version: string;
  program: string;
  comment: string;
  start: { ms: number; utc: boolean } | null;
  groups: (MdfGroup & { span: { from: number; to: number } | null })[];
  warnings: MdfWarning[];
}
export interface MdfTexts { runs: { time: number; text: string }[]; more: boolean }
export interface MdfCsvOut { blob: Blob; rows: number }

let file: MdfReader | null = null;
const MAX_RUNS = 200;

serve<MdfRequest>((req, progress): MdfInfo | MdfEnvelope | MdfTexts | MdfCsvOut => {
  if (req.type === "open") {
    const f = (file = MdfReader.open(new FileSource(req.file)));
    return {
      version: f.version, program: f.program, comment: f.comment, start: f.start,
      groups: f.groups.map((g, i) => ({ ...g, span: mdfSpan(f, i) })),
      warnings: f.warnings,
    };
  }
  const f = file!;
  if (req.type === "plot") return mdfEnvelope(f, req.pick, req.from, req.to, req.buckets);
  if (req.type === "texts") {
    // A channel of texts: each time it changes.
    const g = f.groups[req.pick.group]!, runs: MdfTexts["runs"] = [];
    const STEP = 1 << 14;
    for (let i = 0; i < g.samples; i += STEP) {
      const c = f.read(req.pick.group, req.pick.channel, i, STEP);
      const t = g.master ? f.read(g.master.group, g.master.channel, i, STEP) : null;
      for (let k = 0; k < c.numbers.length; k++) {
        const text = mdfText(c, k);
        if (runs.length && runs[runs.length - 1]!.text === text) continue;
        if (runs.length === MAX_RUNS) return { runs, more: true };
        runs.push({ time: t ? t.numbers[k]! : i + k, text: text.length > 300 ? `${text.slice(0, 300)}…` : text });
      }
    }
    return { runs, more: false };
  }
  const out = mdfToCsv(f, req.picks, req.options, { keep: (b) => new Blob([b as BlobPart]), progress });
  return { blob: new Blob(out.parts, { type: "text/csv" }), rows: out.rows };
});
