// The diagram as it is typed: every number is still text, and a block may be
// half finished. Nothing is calculated from a value that was not given.

import {
  equivalentMtbf, evaluateRbdAvailability, evaluateRbdReliability, failureRateFromMtbf, validateRbd,
  type CalcTrace, type RbdIssue, type RbdIssueCode, type RbdNode,
} from "./rbd";

/** MTBF in hours; failure rate per hour, per 10^6 h or per 10^9 h; or a fixed reliability. */
export type RbdDataKind = "mtbf" | "rate" | "fpmh" | "fit" | "r";

export interface RbdDraftBlock {
  id: number;
  kind: "block";
  name: string;
  data: RbdDataKind;
  value: string;
  mttr: string;
  /** Where an imported value came from. */
  note?: string;
}

export interface RbdDraftGroup {
  id: number;
  kind: "series" | "parallel" | "koon";
  name: string;
  k: string;
  items: RbdDraftNode[];
}

export type RbdDraftNode = RbdDraftBlock | RbdDraftGroup;

export type RbdDraftCode = RbdIssueCode | "no-value" | "bad-mtbf" | "bad-rate" | "bad-r" | "bad-mttr" | "bad-k";

export interface RbdDraftIssue {
  id: number;
  path: string;
  code: RbdDraftCode;
  /** "all": nothing can be calculated. "availability": reliability still can. */
  scope: "all" | "availability";
  k?: number;
  n?: number;
}

/** A plain decimal or exponent number; no units, no thousands separators. */
export function rbdNumber(text: string): number {
  const s = text.trim();
  return /^\+?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s) ? Number(s) : NaN;
}

const PER_HOUR: Record<"rate" | "fpmh" | "fit", number> = { rate: 1, fpmh: 1e6, fit: 1e9 };

export interface RbdAnalysis {
  issues: RbdDraftIssue[];
  reliability: CalcTrace | null;
  mtbf: CalcTrace | null;
  availability: CalcTrace | null;
  /** Reliability at the mission time of every node, by id; empty without a result. */
  values: Map<number, { r: number; q: number }>;
}

/** missionTime is NaN when the field does not hold a time; availability does not need one. */
export function analyseRbd(draft: RbdDraftNode, missionTime: number): RbdAnalysis {
  const issues: RbdDraftIssue[] = [];
  const ids = new Map<RbdNode, number>();

  const build = (node: RbdDraftNode, above: string): RbdNode => {
    const name = node.name.trim() || "?";
    const path = above ? `${above} / ${name}` : name;
    const add = (code: RbdDraftCode, scope: "all" | "availability" = "all") => issues.push({ id: node.id, path, code, scope });
    let out: RbdNode;
    if (node.kind !== "block") {
      let k = 1;
      if (node.kind === "koon") {
        const typed = rbdNumber(node.k);
        if (Number.isInteger(typed) && typed >= 1) k = typed;
        else add("bad-k");
      }
      out = { kind: node.kind, name, k, items: node.items.map((n) => build(n, path)) };
    } else {
      const v = rbdNumber(node.value);
      let failureRate = 0;
      let reliability = 1;
      if (node.value.trim() === "") add("no-value");
      else if (node.data === "r") {
        if (v >= 0 && v <= 1) reliability = v;
        else add("bad-r");
      } else if (node.data === "mtbf") {
        if (v > 0 && Number.isFinite(1 / v)) failureRate = Number.isFinite(v) ? failureRateFromMtbf(v) : 0;
        else add("bad-mtbf");
      } else {
        if (v >= 0 && Number.isFinite(v)) failureRate = v / PER_HOUR[node.data];
        else add("bad-rate");
      }
      let mttrHours: number | null = null;
      if (node.data !== "r" && node.mttr.trim() !== "") {
        const m = rbdNumber(node.mttr);
        if (Number.isFinite(m) && m >= 0) mttrHours = m;
        else add("bad-mttr", "availability");
      }
      out = { kind: "block", name, source: node.data === "r" ? "fixed" : "rate", failureRate, reliability, mttrHours };
    }
    ids.set(out, node.id);
    return out;
  };

  const root = build(draft, "");
  const toIssue = (i: RbdIssue, scope: "all" | "availability"): RbdDraftIssue => ({
    id: ids.get(i.node)!, path: i.path, code: i.code, scope,
    ...(i.node.kind === "koon" ? { k: i.node.k, n: i.node.items.length } : {}),
  });

  const structural = validateRbd(root);
  issues.push(...structural.map((i) => toIssue(i, "all")));
  const blocked = issues.some((i) => i.scope === "all");

  // A block with an unreadable MTTR is already listed; it does not also lack one.
  const listed = new Set(issues.map((i) => i.id));
  issues.push(
    ...validateRbd(root, true)
      .filter((i) => (i.code === "fixed-availability" || i.code === "no-mttr") && !listed.has(ids.get(i.node)!))
      .map((i) => toIssue(i, "availability")),
  );

  const reliability = !blocked && Number.isFinite(missionTime) && missionTime >= 0 ? evaluateRbdReliability(root, missionTime) : null;
  const mtbf = reliability && missionTime > 0 ? equivalentMtbf(reliability, missionTime) : null;
  const availability = !blocked && issues.length === 0 ? evaluateRbdAvailability(root) : null;

  const values = new Map<number, { r: number; q: number }>();
  const read = (node: RbdNode, trace: CalcTrace) => {
    values.set(ids.get(node)!, { r: trace.value, q: trace.complement });
    if (node.kind !== "block") node.items.forEach((child, i) => read(child, trace.inputs[i]!));
  };
  if (reliability) read(root, reliability);

  return { issues, reliability, mtbf, availability, values };
}
