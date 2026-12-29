// The failure rate of a board, from a project saved by the MTBF calculator.
// Kept apart from rbd.ts: the handbook data behind it is large and is loaded
// only when such a file is opened.

import { loadMtbfProject, mtbfSummary } from "./mtbfproject";

export interface RbdBoard {
  title: string;
  environment: string;
  /** Failures per 10^6 hours. */
  fpmh: number;
  /** Unclassified lines, which are not in the rate. */
  leftOut: number;
}

export type RbdBoardProblem = "not-project" | "has-errors" | "nothing-counted";

export class RbdBoardError extends Error {
  constructor(readonly problem: RbdBoardProblem) {
    super(problem);
    this.name = "RbdBoardError";
  }
}

export function boardFromMtbfProject(text: string): RbdBoard {
  let project;
  try {
    project = loadMtbfProject(text);
  } catch {
    throw new RbdBoardError("not-project");
  }
  const summary = mtbfSummary(project.lines, project.environment);
  if (summary.errors > 0) throw new RbdBoardError("has-errors");
  if (summary.counted.lines === 0) throw new RbdBoardError("nothing-counted");
  return { title: project.title.trim(), environment: project.environment, fpmh: summary.fpmh, leftOut: summary.unclassified.lines };
}
