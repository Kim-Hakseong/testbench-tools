// Failure rates for a worksheet from a project saved by the MTBF calculator.
// Kept apart from fmeca.ts: the handbook data behind it is large and is loaded
// only when such a file is opened.

import { emptyFmecaRow, FMECA_LIMIT, type FmecaRow } from "./fmeca";
import { loadMtbfProject, mtbfPartName, mtbfSource, mtbfSummary } from "./mtbfproject";

export type FmecaMtbfProblem = "not-project" | "has-errors" | "nothing-counted" | "too-many";

export class FmecaMtbfError extends Error {
  constructor(readonly problem: FmecaMtbfProblem) {
    super(problem);
    this.name = "FmecaMtbfError";
  }
}

export interface FmecaBoard {
  title: string;
  environment: string;
  /** One for each counted or unclassified BOM line, without failure modes yet. */
  rows: FmecaRow[];
  /** Unclassified lines: their rows have no failure rate. */
  unclassified: number;
  /** Lines not fitted or excluded in the project: no row. */
  excluded: number;
  /** Counted lines with more than one part. */
  several: number;
}

/** `rate` says whether lambda_p of a line with several parts is that of one part or of all of them. */
export function fmecaFromMtbfProject(text: string, rate: "part" | "line"): FmecaBoard {
  let project;
  try {
    project = loadMtbfProject(text);
  } catch {
    throw new FmecaMtbfError("not-project");
  }
  const summary = mtbfSummary(project.lines, project.environment);
  if (summary.errors > 0) throw new FmecaMtbfError("has-errors");
  if (summary.counted.lines === 0) throw new FmecaMtbfError("nothing-counted");
  if (project.lines.length > FMECA_LIMIT) throw new FmecaMtbfError("too-many");
  const rows: FmecaRow[] = [];
  let several = 0;
  project.lines.forEach((line, i) => {
    const r = summary.results[i]!;
    if (line.method === "excluded") return;
    const item = (line.ref || line.mpn || line.description || line.value).trim() || `Line ${i + 1}`;
    const name = [mtbfPartName(line), line.mpn, line.value].filter((s, n, all) => s && all.indexOf(s) === n).join(", ");
    if (r.state !== "counted") {
      rows.push(emptyFmecaRow({ item, remarks: `${name ? `${name}. ` : ""}No failure rate: unclassified in the MTBF project.` }));
      return;
    }
    if (r.qty > 1) several++;
    const count = r.qty > 1 ? ` ${r.qty} parts on this line; λp is that of ${rate === "part" ? "one part" : "all of them together"}.` : "";
    const from = mtbfSource(line) || "Failure rate given in the MTBF project";
    rows.push(emptyFmecaRow({
      item,
      lambda: String(rate === "part" ? r.each : r.total),
      source: line.method === "given" ? from : `${from}; environment ${project.environment}`,
      remarks: `${name}${name ? "." : ""}${count}`.trim(),
    }));
  });
  return { title: project.title.trim(), environment: project.environment, rows, unclassified: summary.unclassified.lines, excluded: summary.excluded.lines, several };
}
