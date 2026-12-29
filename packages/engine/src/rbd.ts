// Reliability block diagrams: series, parallel and k-out-of-n groups nested to
// any depth, reliability at a mission time, steady-state availability and the
// calculation steps. Ported from Ram.Core (Rbd, Reliability, Calculation).
//
// Two things are added to the port. Every result carries its complement
// (unreliability or unavailability), worked separately, because 1 − R loses all
// its digits when R is close to 1. And a mean time to repair may be left out
// (null), which makes availability an issue of that block instead of a value of 1.
//
// The model assumes that blocks fail and are repaired independently of each other.

export interface RbdBlock {
  kind: "block";
  name: string;
  source: "rate" | "fixed";
  /** Failures per hour; used when source is "rate". */
  failureRate: number;
  /** Used when source is "fixed". */
  reliability: number;
  /** Hours; null when not given. */
  mttrHours: number | null;
}

export interface RbdGroup {
  kind: "series" | "parallel" | "koon";
  name: string;
  /** Units that must work; used when kind is "koon". */
  k: number;
  items: RbdNode[];
}

export type RbdNode = RbdBlock | RbdGroup;

function named(name: string): string {
  const n = name.trim();
  if (!n) throw new RangeError("An RBD node needs a non-empty name.");
  return n;
}

function finiteNonNegative(v: number, what: string): void {
  if (!Number.isFinite(v) || v < 0) throw new RangeError(`${what} must be finite and non-negative.`);
}

function finitePositive(v: number, what: string): void {
  if (!Number.isFinite(v) || v <= 0) throw new RangeError(`${what} must be finite and positive.`);
}

function unitInterval(v: number): void {
  if (!(v >= 0 && v <= 1)) throw new RangeError("A reliability must lie in [0, 1].");
}

export function rateBlock(name: string, failureRate: number, mttrHours: number | null = 0): RbdBlock {
  finiteNonNegative(failureRate, "A failure rate");
  if (mttrHours !== null) finiteNonNegative(mttrHours, "A mean time to repair");
  return { kind: "block", name: named(name), source: "rate", failureRate, reliability: 1, mttrHours };
}

export function fixedBlock(name: string, reliability: number): RbdBlock {
  unitInterval(reliability);
  return { kind: "block", name: named(name), source: "fixed", failureRate: 0, reliability, mttrHours: null };
}

export function seriesGroup(name: string, ...items: RbdNode[]): RbdGroup {
  return { kind: "series", name: named(name), k: items.length, items };
}

export function parallelGroup(name: string, ...items: RbdNode[]): RbdGroup {
  return { kind: "parallel", name: named(name), k: 1, items };
}

export function kOutOfNGroup(name: string, k: number, ...items: RbdNode[]): RbdGroup {
  if (!Number.isInteger(k) || k < 1) throw new RangeError("k must be a whole number of at least 1.");
  return { kind: "koon", name: named(name), k, items };
}

// Reliability mathematics

export function reliabilityAtRate(failureRate: number, t: number): number {
  finiteNonNegative(failureRate, "A failure rate");
  finiteNonNegative(t, "Time");
  return Math.exp(-failureRate * t);
}

export function mtbfFromFailureRate(failureRate: number): number {
  finitePositive(failureRate, "A failure rate");
  return 1 / failureRate;
}

export function failureRateFromMtbf(mtbf: number): number {
  finitePositive(mtbf, "MTBF");
  return 1 / mtbf;
}

function reliabilities(values: number[]): void {
  if (values.length === 0) throw new RangeError("At least one block reliability is required.");
  values.forEach(unitInterval);
}

export function seriesReliability(values: number[]): number {
  reliabilities(values);
  return values.reduce((p, r) => p * r, 1);
}

export function parallelReliability(values: number[]): number {
  reliabilities(values);
  return 1 - values.reduce((p, r) => p * (1 - r), 1);
}

/** Probability that exactly i of the units survive, for i = 0..n. */
function survivors(p: number[], q: number[]): number[] {
  const d = new Array<number>(p.length + 1).fill(0);
  d[0] = 1;
  p.forEach((r, unit) => {
    for (let i = unit + 1; i >= 1; i--) d[i] = d[i]! * q[unit]! + d[i - 1]! * r;
    d[0] = d[0]! * q[unit]!;
  });
  return d;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function kRange(k: number, n: number): void {
  if (!Number.isInteger(k) || k < 1 || k > n) throw new RangeError(`k must be between 1 and the unit count (${n}).`);
}

/** At least k of the units survive; each unit may have its own reliability. */
export function kOutOfNReliability(k: number, values: number[]): number {
  reliabilities(values);
  kRange(k, values.length);
  return sum(survivors(values, values.map((r) => 1 - r)).slice(k));
}

/** The binomial form for n identical units. */
export function kOutOfNIdentical(k: number, n: number, r: number): number {
  if (!Number.isInteger(n) || n < 1) throw new RangeError("A k-out-of-n group needs at least one unit.");
  kRange(k, n);
  unitInterval(r);
  let total = 0;
  for (let i = k; i <= n; i++) total += combinations(n, i) * Math.pow(r, i) * Math.pow(1 - r, n - i);
  return total;
}

function combinations(n: number, k: number): number {
  const m = Math.min(k, n - k);
  let result = 1;
  for (let i = 1; i <= m; i++) result = (result * (n - m + i)) / i;
  return Math.round(result);
}

export function availabilityOf(mtbf: number, mttr: number): number {
  finitePositive(mtbf, "MTBF");
  finiteNonNegative(mttr, "MTTR");
  return mtbf / (mtbf + mttr);
}

// Number formats

/** Six significant figures as .NET's "G6" writes them. */
export function formatG6(v: number): string {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? "NaN" : v > 0 ? "Infinity" : "-Infinity";
  if (v === 0) return "0";
  const [mantissa, power] = v.toExponential(5).split("e") as [string, string];
  const e = Number(power);
  if (e > -5 && e < 6) return String(Number(v.toPrecision(6)));
  return `${Number(mantissa)}E${e < 0 ? "-" : "+"}${String(Math.abs(e)).padStart(2, "0")}`;
}

/**
 * A probability with its complement q. Near 1 it shows as many digits as are
 * needed to see how far from 1 it is, instead of rounding to "1".
 */
export function formatProbability(v: number, q: number = 1 - v): string {
  if (q <= 0) return "1";
  if (q >= 1e-3) return formatG6(v);
  const decimals = Math.ceil(-Math.log10(q)) + 2;
  return decimals <= 15 ? (1 - q).toFixed(decimals).replace(/0+$/, "") : `1 - ${formatG6(q)}`;
}

// Calculation steps

export interface CalcTrace {
  label: string;
  formula: string;
  substitution: string;
  value: number;
  /** 1 − value for a probability, worked without the subtraction; NaN otherwise. */
  complement: number;
  inputs: CalcTrace[];
}

export function leafTrace(label: string, formula: string, substitution: string, value: number, complement = 1 - value): CalcTrace {
  if (!label.trim()) throw new RangeError("A calculation trace needs a non-empty label.");
  return { label, formula, substitution, value, complement, inputs: [] };
}

export function flattenTrace(trace: CalcTrace): CalcTrace[] {
  return [trace, ...trace.inputs.flatMap(flattenTrace)];
}

export function describeTrace(trace: CalcTrace, depth = 0): string {
  const value = Number.isNaN(trace.complement) ? formatG6(trace.value) : formatProbability(trace.value, trace.complement);
  const line = `${"  ".repeat(depth)}${trace.label} = ${value}  [${trace.formula} = ${trace.substitution}]`;
  return [line, ...trace.inputs.map((t) => describeTrace(t, depth + 1))].join("\n");
}

const shown = (t: CalcTrace) => formatProbability(t.value, t.complement);

export function rateTrace(failureRate: number, t: number, label: string): CalcTrace {
  return leafTrace(label, "R(t) = e^(-lambda*t)", `e^(-${formatG6(failureRate)}*${formatG6(t)})`,
    reliabilityAtRate(failureRate, t), -Math.expm1(-failureRate * t));
}

export function seriesTrace(inputs: CalcTrace[], label: string, symbol = "R"): CalcTrace {
  const values = inputs.map((i) => i.value);
  return {
    label,
    formula: `${symbol}s = prod(${symbol}i)`,
    substitution: inputs.map(shown).join(" * "),
    value: seriesReliability(values),
    complement: -Math.expm1(sum(inputs.map((i) => Math.log1p(-i.complement)))),
    inputs,
  };
}

export function parallelTrace(inputs: CalcTrace[], label: string, symbol = "R"): CalcTrace {
  const values = inputs.map((i) => i.value);
  return {
    label,
    formula: `${symbol}p = 1 - prod(1 - ${symbol}i)`,
    substitution: "1 - " + inputs.map((i) => `(1 - ${shown(i)})`).join(" * "),
    value: parallelReliability(values),
    complement: inputs.reduce((p, i) => p * i.complement, 1),
    inputs,
  };
}

export function kOutOfNTrace(k: number, inputs: CalcTrace[], label: string, symbol = "R"): CalcTrace {
  const values = inputs.map((i) => i.value);
  const value = kOutOfNReliability(k, values);
  return {
    label,
    formula: `${symbol}k = P(at least ${k} of ${values.length} survive)`,
    substitution: inputs.map(shown).join(", "),
    value,
    complement: sum(survivors(values, inputs.map((i) => i.complement)).slice(0, k)),
    inputs,
  };
}

export function availabilityTrace(mtbf: number, mttr: number, label: string): CalcTrace {
  return leafTrace(label, "A = MTBF / (MTBF + MTTR)", `${formatG6(mtbf)} / (${formatG6(mtbf)} + ${formatG6(mttr)})`,
    availabilityOf(mtbf, mttr), mttr / (mtbf + mttr));
}

// The tree

export const childrenOf = (node: RbdNode): RbdNode[] => (node.kind === "block" ? [] : node.items);

/** Depth first, the root included. */
export function rbdDescendants(root: RbdNode): RbdNode[] {
  return [root, ...childrenOf(root).flatMap(rbdDescendants)];
}

export function rbdParent(root: RbdNode, node: RbdNode): RbdGroup | null {
  return (rbdDescendants(root).find((c) => childrenOf(c).includes(node)) as RbdGroup | undefined) ?? null;
}

function pathNames(current: RbdNode, target: RbdNode): string[] | null {
  if (current === target) return [current.name];
  for (const child of childrenOf(current)) {
    const below = pathNames(child, target);
    if (below) return [current.name, ...below];
  }
  return null;
}

export function rbdPath(root: RbdNode, node: RbdNode): string {
  return pathNames(root, node)?.join(" / ") ?? node.name;
}

// Evaluation

export type RbdIssueCode = "empty-group" | "k-range" | "fixed-availability" | "no-mttr";

export interface RbdIssue {
  path: string;
  code: RbdIssueCode;
  message: string;
  node: RbdNode;
}

export class RbdModelError extends Error {
  constructor(readonly issues: RbdIssue[]) {
    super(issues.map((i) => `${i.path}: ${i.message}`).join("; "));
    this.name = "RbdModelError";
  }
}

export function validateRbd(root: RbdNode, forAvailability = false): RbdIssue[] {
  const issues: RbdIssue[] = [];
  const walk = (node: RbdNode, above: string) => {
    const path = above ? `${above} / ${node.name}` : node.name;
    const add = (code: RbdIssueCode, message: string) => issues.push({ path, code, message, node });
    if (node.kind !== "block") {
      if (node.items.length === 0) add("empty-group", "A group must contain at least one item.");
      else if (node.kind === "koon" && node.k > node.items.length) {
        add("k-range", `k is ${node.k} but the group has only ${node.items.length} items.`);
      }
      node.items.forEach((child) => walk(child, path));
    } else if (forAvailability && node.source === "fixed") {
      add("fixed-availability", "Availability needs a failure rate and an MTTR; this block uses a fixed reliability.");
    } else if (forAvailability && node.failureRate > 0 && node.mttrHours === null) {
      add("no-mttr", "Availability needs an MTTR; none is given for this block.");
    }
  };
  walk(root, "");
  return issues;
}

function requireValid(root: RbdNode, forAvailability: boolean): void {
  const issues = validateRbd(root, forAvailability);
  if (issues.length) throw new RbdModelError(issues);
}

function combine(group: RbdGroup, inputs: CalcTrace[], symbol: string): CalcTrace {
  return group.kind === "koon" ? kOutOfNTrace(group.k, inputs, group.name, symbol)
    : group.kind === "parallel" ? parallelTrace(inputs, group.name, symbol)
    : seriesTrace(inputs, group.name, symbol);
}

function reliabilityTree(node: RbdNode, t: number): CalcTrace {
  if (node.kind !== "block") return combine(node, node.items.map((n) => reliabilityTree(n, t)), "R");
  return node.source === "rate"
    ? rateTrace(node.failureRate, t, node.name)
    : leafTrace(node.name, "R = fixed", formatProbability(node.reliability), node.reliability);
}

export function evaluateRbdReliability(root: RbdNode, missionTimeHours: number): CalcTrace {
  finiteNonNegative(missionTimeHours, "Mission time");
  requireValid(root, false);
  return reliabilityTree(root, missionTimeHours);
}

function availabilityTree(node: RbdNode): CalcTrace {
  if (node.kind !== "block") return combine(node, node.items.map(availabilityTree), "A");
  if (node.failureRate === 0) {
    return leafTrace(node.name, "A = MTBF / (MTBF + MTTR)", "lambda = 0, the block never fails", 1, 0);
  }
  return availabilityTrace(mtbfFromFailureRate(node.failureRate), node.mttrHours!, node.name);
}

export function evaluateRbdAvailability(root: RbdNode): CalcTrace {
  requireValid(root, true);
  return availabilityTree(root);
}

/**
 * The MTBF of a single exponential block with the same reliability at this time.
 * Infinity when the system cannot fail; NaN when R(t) has underflowed to 0.
 */
export function equivalentMtbf(system: CalcTrace, missionTimeHours: number): CalcTrace {
  finitePositive(missionTimeHours, "Mission time");
  const r = system.value;
  const q = system.complement;
  const value = q <= 0 ? Infinity : r <= 0 ? NaN : -missionTimeHours / (q < 0.5 ? Math.log1p(-q) : Math.log(r));
  return {
    label: `${system.label} MTBF (equivalent)`,
    formula: "MTBF_eq = -t / ln(Rs(t))",
    substitution: `-${formatG6(missionTimeHours)} / ln(${formatProbability(r, q)})`,
    value,
    complement: NaN,
    inputs: [system],
  };
}
