// Measurement system analysis: Gage R&R (crossed), Type 1 study, linearity and bias, stability,
// and agreement of pass/fail decisions. Pure TS, no DOM.
//
// Everything is calculated from the published statistics (two-way analysis of variance with random
// factors, regression, control charts, Cohen's and Fleiss' kappa). A study that cannot be calculated
// correctly gives a reason instead of a number.

import { chiSquareInverse, exactInterval, fTail, rangeConstants, rangeDivisor, tInverseTwoSided, tTwoSided } from "./msastats";

/** A reason in words. {placeholders} are filled by the page, which also translates. */
export interface MsaNote {
  template: string;
  params: Record<string, string | number>;
}

const note = (template: string, params: Record<string, string | number> = {}): MsaNote => ({ template, params });

export type Verdict = "ok" | "marginal" | "bad" | "flat" | "check";

export interface MsaTest {
  name: string;
  unit: string;
  lsl: number | null;
  usl: number | null;
  /** One entry for each reading that is a number. */
  part: string[];
  operator: string[];
  value: number[];
  /** Cells that hold something else, for example "FAIL". */
  text: { count: number; example: string; where: string };
}

export interface GrrOptions {
  judge: "tolerance" | "study" | "worse";
  /** What to do with the part-by-operator interaction. */
  interaction: "auto" | "keep" | "pool";
  /** Pooled when its p value is above this. */
  alpha: number;
  /** Width of the study variation in standard deviations. */
  width: number;
  /** Per cent: up to `good` is ok, above `bad` is not. */
  good: number;
  bad: number;
  /** Standard deviations of the guard band. */
  guard: number;
}

export const GRR_DEFAULTS: GrrOptions = { judge: "tolerance", interaction: "auto", alpha: 0.05, width: 6, good: 10, bad: 30, guard: 1.645 };

export const GRR_LIMITS = { parts: 200, operators: 30, trials: 50 };

export interface AnovaRow {
  source: "part" | "operator" | "interaction" | "repeatability" | "total";
  df: number;
  ss: number;
  ms: number | null;
  f: number | null;
  p: number | null;
}

export interface Components {
  repeatability: number;
  operator: number;
  interaction: number;
  part: number;
}

export interface Share {
  /** Standard deviation, and what it is in % of the study variation and of the tolerance. */
  sd: number;
  contribution: number | null;
  study: number | null;
  tolerance: number | null;
}

export interface Shares {
  grr: Share;
  repeatability: Share;
  /** Operator and interaction together. */
  reproducibility: Share;
  part: Share;
  total: Share;
}

export interface GrrStudy {
  parts: string[];
  operators: string[];
  trials: number;
  n: number;
  mean: number;
  /** null with a single operator, where there is nothing to interact. */
  withInteraction: { rows: AnovaRow[]; components: Components } | null;
  withoutInteraction: { rows: AnovaRow[]; components: Components };
  interactionP: number | null;
  /** The table without interaction was used. */
  pooled: boolean;
  anova: Shares;
  range: Shares;
  tolerance: number | null;
  oneSided: boolean;
  ndc: number | null;
  /** 95 % interval of the repeatability standard deviation. */
  repeatabilityRange: [number, number] | null;
  guardedLsl: number | null;
  guardedUsl: number | null;
  /** [operator][part] */
  means: number[][];
  ranges: number[][];
  rangeLimit: number;
  /** [operator][part][trial] */
  readings: number[][][];
}

export interface GrrResult {
  test: MsaTest;
  verdict: Verdict;
  /** The per cent value that the verdict rests on. */
  used: number | null;
  usedIs: "tolerance" | "study" | null;
  larger: "repeatability" | "operator" | null;
  study: GrrStudy | null;
  notes: MsaNote[];
}

const mean = (x: readonly number[]): number => {
  let s = 0;
  for (const v of x) s += v;
  const m = s / x.length;
  // A second pass takes out the rounding error of a large common offset.
  let r = 0;
  for (const v of x) r += v - m;
  return m + r / x.length;
};

const squares = (x: readonly number[], m = mean(x)): number => {
  let s = 0;
  let c = 0;
  for (const v of x) {
    s += (v - m) * (v - m);
    c += v - m;
  }
  return s - (c * c) / x.length;
};

const spread = (x: readonly number[]): number => {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of x) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return hi - lo;
};

const natural = new Intl.Collator("en", { numeric: true });
/** Upper and lower case, and spaces around a name, do not make another part. */
const key = (s: string): string => s.trim().toLowerCase();

function levels(x: readonly string[]): { names: string[]; index: number[] } {
  const seen = new Map<string, string>();
  for (const s of x) if (!seen.has(key(s))) seen.set(key(s), s.trim());
  const sorted = [...seen].sort((a, b) => natural.compare(a[1], b[1]));
  const at = new Map(sorted.map(([k], i) => [k, i]));
  return { names: sorted.map(([, n]) => n), index: x.map((s) => at.get(key(s))!) };
}

function shares(v: { ev: number; op: number; pv: number }, width: number, tolerance: number | null): Shares {
  const grr = v.ev + v.op;
  const total = grr + v.pv;
  const share = (x: number): Share => ({
    sd: Math.sqrt(x),
    contribution: total > 0 ? (100 * x) / total : null,
    study: total > 0 ? 100 * Math.sqrt(x / total) : null,
    tolerance: tolerance ? (100 * width * Math.sqrt(x)) / tolerance : null,
  });
  return { grr: share(grr), repeatability: share(v.ev), reproducibility: share(v.op), part: share(v.pv), total: share(total) };
}

export function gageRr(test: MsaTest, options: GrrOptions = GRR_DEFAULTS): GrrResult {
  const notes: MsaNote[] = [];
  const fail = (n: MsaNote, verdict: Verdict = "check"): GrrResult => ({ test, verdict, used: null, usedIs: null, larger: null, study: null, notes: [n, ...notes] });
  const { value } = test;
  if (test.text.count > 0) return fail(note("{n} cells hold no number, for example “{example}” in {where}.", { n: test.text.count, example: test.text.example, where: test.text.where }));
  if (value.length === 0) return fail(note("There are no numbers."));

  const parts = levels(test.part);
  const operators = levels(test.operator);
  const P = parts.names.length;
  const O = operators.names.length;
  if (P < 2) return fail(note("At least two parts are needed."));
  if (P > GRR_LIMITS.parts) return fail(note("More than {n} parts.", { n: GRR_LIMITS.parts }));
  if (O > GRR_LIMITS.operators) return fail(note("More than {n} operators.", { n: GRR_LIMITS.operators }));

  const readings: number[][][] = operators.names.map(() => parts.names.map(() => []));
  for (let i = 0; i < value.length; i++) readings[operators.index[i]!]![parts.index[i]!]!.push(value[i]!);
  // Balanced? If not, name the cell that differs from most others.
  const sizes = new Map<number, number>();
  for (const row of readings) for (const cell of row) sizes.set(cell.length, (sizes.get(cell.length) ?? 0) + 1);
  const trials = [...sizes].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]![0];
  if (sizes.size > 1) {
    for (let o = 0; o < O; o++) {
      for (let p = 0; p < P; p++) {
        const n = readings[o]![p]!.length;
        if (n !== trials) return fail(note("Not balanced: part {part}, operator {operator} has {n} readings, most others have {trials}. Look for a missing row or a misspelt name.", { part: parts.names[p]!, operator: operators.names[o]! || "–", n, trials }));
      }
    }
  }
  if (trials < 2) return fail(note("Each part was measured only once by each operator. At least two trials are needed."));
  if (trials > GRR_LIMITS.trials) return fail(note("More than {n} trials.", { n: GRR_LIMITS.trials }));

  const n = value.length;
  const m = mean(value);
  const means = readings.map((row) => row.map((cell) => mean(cell)));
  const sst = squares(value, m);
  if (sst <= 1e-24 * n * m * m) return fail(note("All readings are the same. Is the resolution too coarse?"), "flat");
  /** What is left over after subtracting nearly equal sums is noise of the arithmetic. */
  const clean = (x: number): number => (x < 1e-13 * sst ? 0 : x);
  const partMeans = parts.names.map((_, p) => mean(means.map((row) => row[p]!)));
  const operatorMeans = means.map((row) => mean(row));
  const ssp = clean(O * trials * squares(partMeans));
  const sso = O === 1 ? 0 : clean(P * trials * squares(operatorMeans));
  const ssc = trials * squares(means.flat());
  const ssi = O === 1 ? 0 : clean(ssc - ssp - sso);
  const sse = clean(sst - ssc);
  const dfp = P - 1;
  const dfo = O - 1;
  const dfi = dfp * dfo;
  const dfe = P * O * (trials - 1);

  const row = (source: AnovaRow["source"], df: number, ss: number, over: number | null, dfOver: number): AnovaRow => {
    const ms = df > 0 ? ss / df : 0;
    const f = over === null ? null : over > 0 ? ms / over : ms > 0 ? Infinity : null;
    return { source, df, ss, ms, f, p: f === null ? null : fTail(f, df, dfOver) };
  };
  const total: AnovaRow = { source: "total", df: n - 1, ss: sst, ms: null, f: null, p: null };
  const mse = sse / dfe;
  const msp = ssp / dfp;
  const mso = O > 1 ? sso / dfo : 0;

  let withInteraction: GrrStudy["withInteraction"] = null;
  if (O > 1) {
    const msi = ssi / dfi;
    withInteraction = {
      rows: [row("part", dfp, ssp, msi, dfi), row("operator", dfo, sso, msi, dfi), row("interaction", dfi, ssi, mse, dfe), row("repeatability", dfe, sse, null, 0), total],
      components: { repeatability: mse, operator: Math.max(0, (mso - msi) / (P * trials)), interaction: Math.max(0, (msi - mse) / trials), part: Math.max(0, (msp - msi) / (O * trials)) },
    };
  }
  const dfPooled = dfi + dfe;
  const pooledMs = (ssi + sse) / dfPooled;
  const withoutInteraction: GrrStudy["withoutInteraction"] = {
    rows: [
      row("part", dfp, ssp, pooledMs, dfPooled),
      ...(O > 1 ? [row("operator", dfo, sso, pooledMs, dfPooled)] : []),
      row("repeatability", dfPooled, ssi + sse, null, 0),
      total,
    ],
    components: { repeatability: pooledMs, operator: O > 1 ? Math.max(0, (mso - pooledMs) / (P * trials)) : 0, interaction: 0, part: Math.max(0, (msp - pooledMs) / (O * trials)) },
  };
  // Without any repeat error nothing can be tested; an interaction that is there then counts.
  const interactionRow = withInteraction?.rows[2];
  const interactionP = interactionRow ? interactionRow.p ?? 1 : null;
  const pooled = interactionP === null || options.interaction === "pool" || (options.interaction === "auto" && interactionP > options.alpha);
  const c = pooled ? withoutInteraction.components : withInteraction!.components;

  const { lsl, usl } = test;
  const hasLimit = lsl !== null || usl !== null;
  let tolerance: number | null = null;
  if (lsl !== null && usl !== null) {
    if (usl > lsl) tolerance = usl - lsl;
    else notes.push(note("The upper limit is not above the lower limit, so there is no verdict."));
  } else if (hasLimit) {
    const distance = usl !== null ? usl - m : m - lsl!;
    if (distance > 0) tolerance = 2 * distance;
    else notes.push(note("The mean is outside the only limit, so there is no verdict."));
  }

  // Average-and-range method
  const ranges = readings.map((r) => r.map(spread));
  const meanRange = mean(ranges.flat());
  const ev = meanRange / rangeConstants(trials).d2;
  const av = O > 1 ? Math.max(0, (spread(operatorMeans) / rangeDivisor(O, 1)) ** 2 - (ev * ev) / (P * trials)) : 0;
  const pv = spread(partMeans) / rangeDivisor(P, 1);
  const { d2, d3 } = rangeConstants(trials);

  const anova = shares({ ev: c.repeatability, op: c.operator + c.interaction, pv: c.part }, options.width, tolerance);
  const dfRepeat = pooled ? dfPooled : dfe;
  const study: GrrStudy = {
    parts: parts.names, operators: operators.names, trials, n, mean: m, withInteraction, withoutInteraction, interactionP, pooled, anova,
    range: shares({ ev: ev * ev, op: av, pv: pv * pv }, options.width, tolerance),
    tolerance, oneSided: hasLimit && (lsl === null || usl === null),
    ndc: anova.grr.sd > 0 ? Math.floor((1.41 * anova.part.sd) / anova.grr.sd) : null,
    repeatabilityRange: c.repeatability > 0
      ? [Math.sqrt((dfRepeat * c.repeatability) / chiSquareInverse(0.975, dfRepeat)), Math.sqrt((dfRepeat * c.repeatability) / chiSquareInverse(0.025, dfRepeat))]
      : null,
    guardedLsl: lsl === null || tolerance === null ? null : lsl + options.guard * anova.grr.sd,
    guardedUsl: usl === null || tolerance === null ? null : usl - options.guard * anova.grr.sd,
    means, ranges, rangeLimit: meanRange * (1 + (3 * d3) / d2), readings,
  };

  const larger = anova.grr.sd === 0 ? null : c.repeatability >= c.operator + c.interaction ? "repeatability" : "operator";
  if (hasLimit && tolerance === null) return { test, verdict: "check", used: null, usedIs: null, larger, study, notes };
  if (!hasLimit) notes.push(note("No limits: judged by the study variation."));
  if (study.guardedLsl !== null && study.guardedUsl !== null && study.guardedLsl >= study.guardedUsl) notes.push(note("The guard band uses up the whole tolerance."));
  const byTolerance = anova.grr.tolerance;
  const byStudy = anova.grr.study ?? 0;
  const usedIs = byTolerance === null || options.judge === "study" || (options.judge === "worse" && byStudy > byTolerance) ? "study" : "tolerance";
  const used = usedIs === "study" ? byStudy : byTolerance!;
  return { test, verdict: used <= options.good ? "ok" : used <= options.bad ? "marginal" : "bad", used, usedIs, larger, study, notes };
}

/** The worst first; tests without a value stand in front, because somebody has to look at them. */
export function rankTests(results: readonly GrrResult[]): GrrResult[] {
  const weight = (r: GrrResult): number => (r.used === null ? Infinity : r.used);
  return results.map((r, i) => ({ r, i })).sort((a, b) => (weight(a.r) === weight(b.r) ? a.i - b.i : weight(b.r) - weight(a.r))).map((x) => x.r);
}

// ---------------------------------------------------------------------------
// Type 1 study
// ---------------------------------------------------------------------------
export interface Type1Options {
  /** Share of the tolerance, in per cent. */
  share: number;
  /** Spread in standard deviations. */
  width: number;
  least: number;
}

export const TYPE1_DEFAULTS: Type1Options = { share: 20, width: 6, least: 1.33 };

export interface Type1Result {
  verdict: Verdict;
  n: number;
  mean: number | null;
  sd: number | null;
  bias: number | null;
  biasP: number | null;
  cg: number | null;
  cgk: number | null;
  /** The smallest tolerance with which Cg and Cgk would both reach the target. */
  smallestTolerance: number | null;
  notes: MsaNote[];
}

export function type1Study(values: readonly number[], reference: number | null, lsl: number | null, usl: number | null, o: Type1Options = TYPE1_DEFAULTS): Type1Result {
  const n = values.length;
  const r: Type1Result = { verdict: "check", n, mean: null, sd: null, bias: null, biasP: null, cg: null, cgk: null, smallestTolerance: null, notes: [] };
  if (n < 2) return { ...r, notes: [note("At least two readings are needed.")] };
  r.mean = mean(values);
  r.sd = Math.sqrt(Math.max(0, squares(values, r.mean)) / (n - 1));
  if (r.sd <= 1e-12 * Math.abs(r.mean)) r.sd = 0;
  if (n < 25) r.notes.push(note("Fewer than 25 readings: Cg and Cgk are uncertain."));
  if (reference === null) return { ...r, notes: [note("The known value of the part is missing."), ...r.notes] };
  r.bias = r.mean - reference;
  if (r.sd === 0) return { ...r, verdict: "flat", notes: [note("All readings are the same. Is the resolution too coarse?"), ...r.notes] };
  r.biasP = tTwoSided(r.bias / (r.sd / Math.sqrt(n)), n - 1);
  r.smallestTolerance = Math.max((o.least * o.width * r.sd * 100) / o.share, ((o.least * (o.width / 2) * r.sd + Math.abs(r.bias)) * 200) / o.share);
  if (lsl === null || usl === null) return { ...r, notes: [note("Cg and Cgk need both limits."), ...r.notes] };
  if (usl <= lsl) return { ...r, notes: [note("The upper limit is not above the lower limit, so there is no verdict."), ...r.notes] };
  const t = usl - lsl;
  r.cg = ((o.share / 100) * t) / (o.width * r.sd);
  r.cgk = ((o.share / 200) * t - Math.abs(r.bias)) / ((o.width / 2) * r.sd);
  r.verdict = Math.min(r.cg, r.cgk) >= o.least ? "ok" : "bad";
  return r;
}

// ---------------------------------------------------------------------------
// Linearity and bias
// ---------------------------------------------------------------------------
export interface LinearityLevel {
  reference: number;
  n: number;
  mean: number;
  bias: number;
  /** That the bias is zero, by a t test on the readings of this reference alone. */
  p: number | null;
  fitted: number;
  low: number;
  high: number;
}

export interface LinearityResult {
  verdict: Verdict;
  n: number;
  slope: number;
  intercept: number;
  slopeP: number | null;
  interceptP: number | null;
  /** Standard deviation about the line. */
  scatter: number;
  r2: number;
  meanBias: number;
  largestBias: number;
  /** In per cent of the tolerance. */
  largestShare: number | null;
  levels: LinearityLevel[];
  notes: MsaNote[];
}

export function linearityStudy(pairs: readonly { reference: number; value: number }[], tolerance: number | null = null): LinearityResult | { problem: MsaNote } {
  const references = [...new Set(pairs.map((p) => p.reference))].sort((a, b) => a - b);
  if (references.length < 2) return { problem: note("At least two different reference values are needed.") };
  if (pairs.length < 3) return { problem: note("At least three readings are needed.") };
  const n = pairs.length;
  const x = pairs.map((p) => p.reference);
  const y = pairs.map((p) => p.value - p.reference);
  const mx = mean(x);
  const my = mean(y);
  const sxx = squares(x, mx);
  let sxy = 0;
  for (let i = 0; i < n; i++) sxy += (x[i]! - mx) * (y[i]! - my);
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let rest = 0;
  for (let i = 0; i < n; i++) rest += (y[i]! - intercept - slope * x[i]!) ** 2;
  const syy = squares(y, my);
  const largest = Math.max(...x.map(Math.abs));
  // Rounding of the differences, not scatter.
  if (rest <= n * (4 * Number.EPSILON * largest) ** 2) rest = 0;
  const df = n - 2;
  const s = Math.sqrt(rest / df);
  const t95 = tInverseTwoSided(0.05, df);
  const levelsOut = references.map((reference): LinearityLevel => {
    const v = pairs.filter((p) => p.reference === reference).map((p) => p.value - reference);
    const b = mean(v);
    const sd = v.length > 1 ? Math.sqrt(squares(v, b) / (v.length - 1)) : null;
    const fitted = intercept + slope * reference;
    const half = t95 * s * Math.sqrt(1 / n + (reference - mx) ** 2 / sxx);
    return { reference, n: v.length, mean: reference + b, bias: b, p: sd ? tTwoSided(b / (sd / Math.sqrt(v.length)), v.length - 1) : null, fitted, low: fitted - half, high: fitted + half };
  });
  const largestBias = Math.max(...levelsOut.map((l) => Math.abs(l.bias)));
  const slopeP = s > 0 ? tTwoSided(slope / (s / Math.sqrt(sxx)), df) : null;
  const interceptP = s > 0 ? tTwoSided(intercept / (s * Math.sqrt(1 / n + (mx * mx) / sxx)), df) : null;
  const notes: MsaNote[] = [];
  if (references.length < 5) notes.push(note("Fewer than five reference values: the line is uncertain."));
  if (slopeP === null || interceptP === null) notes.push(note("The readings lie exactly on a line, so nothing can be tested."));
  else if (slopeP < 0.05) notes.push(note("The bias changes along the measuring range."));
  else if (interceptP < 0.05) notes.push(note("The bias is not zero, but it stays the same along the range."));
  else notes.push(note("No bias and no slope can be shown with these readings."));
  return {
    verdict: slopeP === null || interceptP === null ? "check" : slopeP < 0.05 || interceptP < 0.05 ? "bad" : "ok",
    n, slope, intercept, slopeP, interceptP, scatter: s, r2: syy > 0 ? 1 - rest / syy : 0, meanBias: my, largestBias,
    largestShare: tolerance !== null && tolerance > 0 ? (100 * largestBias) / tolerance : null, levels: levelsOut, notes,
  };
}

// ---------------------------------------------------------------------------
// Stability
// ---------------------------------------------------------------------------
export type Signal = "mean" | "range" | "run";

export interface StabilityResult {
  verdict: Verdict;
  size: number;
  mean: number;
  meanRange: number;
  lower: number;
  upper: number;
  rangeLower: number;
  rangeUpper: number;
  /** Standard deviation of the repeats, from the mean range. */
  sd: number;
  checks: { label: string; mean: number; range: number; signals: Signal[] }[];
  notes: MsaNote[];
}

/** So many means in a row on one side of the centre line are a signal. */
export const RUN_LENGTH = 8;

export function stabilityStudy(checks: readonly { label: string; values: readonly number[] }[]): StabilityResult | { problem: MsaNote } {
  if (checks.length < 2) return { problem: note("At least two checks are needed.") };
  const size = checks[0]!.values.length;
  const odd = checks.find((c) => c.values.length !== size);
  if (odd) return { problem: note("Check {label} has {n} readings, the first check has {size}. Every check needs the same number.", { label: odd.label, n: odd.values.length, size }) };
  if (size < 2) return { problem: note("Each check needs at least two readings.") };
  if (size > 25) return { problem: note("More than {n} readings in one check.", { n: 25 }) };
  const { d2, d3 } = rangeConstants(size);
  const means = checks.map((c) => mean(c.values));
  const ranges = checks.map((c) => spread(c.values));
  const m = mean(means);
  const r = mean(ranges);
  const half = (3 * r) / (d2 * Math.sqrt(size));
  const rangeLower = Math.max(0, 1 - (3 * d3) / d2) * r;
  const rangeUpper = (1 + (3 * d3) / d2) * r;
  let run = 0;
  const out = checks.map((c, i) => {
    const side = Math.sign(means[i]! - m);
    run = side === 0 ? 0 : side === Math.sign(run) ? run + side : side;
    const signals: Signal[] = [];
    if (means[i]! > m + half || means[i]! < m - half) signals.push("mean");
    if (ranges[i]! > rangeUpper || ranges[i]! < rangeLower) signals.push("range");
    if (Math.abs(run) >= RUN_LENGTH) signals.push("run");
    return { label: c.label, mean: means[i]!, range: ranges[i]!, signals };
  });
  const notes: MsaNote[] = [];
  if (checks.length < 20) notes.push(note("Fewer than 20 checks: the control limits are provisional."));
  const verdict: Verdict = r === 0 ? "flat" : out.some((c) => c.signals.length > 0) ? "bad" : "ok";
  if (r === 0) notes.unshift(note("All readings are the same. Is the resolution too coarse?"));
  return { verdict, size, mean: m, meanRange: r, lower: m - half, upper: m + half, rangeLower, rangeUpper, sd: r / d2, checks: out, notes };
}

// ---------------------------------------------------------------------------
// Pass/fail agreement
// ---------------------------------------------------------------------------
export interface AttributeInput {
  parts: string[];
  /** The right answer for each part, or null when it is not known. */
  truth: (boolean | null)[];
  appraisers: { name: string; /** [part][trial] */ decisions: boolean[][] }[];
}

export interface Agreement {
  matched: number;
  of: number;
  percent: number;
  /** 95 % interval in per cent. */
  low: number;
  high: number;
}

export interface AppraiserResult {
  name: string;
  /** Always the same decision for a part; null with one trial. */
  within: Agreement | null;
  /** Always the right decision for a part. */
  right: Agreement | null;
  kappa: number | null;
  /** Bad parts passed, good parts rejected, per cent of the decisions. */
  miss: number | null;
  falseAlarm: number | null;
  verdict: Verdict;
}

export interface AttributeResult {
  appraisers: AppraiserResult[];
  pairs: { a: string; b: string; kappa: number | null }[];
  /** All decisions of everybody the same. */
  between: Agreement | null;
  /** All decisions of everybody right. */
  allRight: Agreement | null;
  /** Fleiss' kappa over all decisions. */
  fleiss: number | null;
  notes: MsaNote[];
}

/** Cohen's kappa of two series of decisions; null when both always say the same one thing. */
export function cohenKappa(a: readonly boolean[], b: readonly boolean[]): number | null {
  let both = 0;
  let none = 0;
  let onlyA = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] && b[i]) both++;
    else if (!a[i] && !b[i]) none++;
    else if (a[i]) onlyA++;
  }
  const n = a.length;
  const onlyB = n - both - none - onlyA;
  const chance = ((both + onlyA) * (both + onlyB) + (none + onlyB) * (none + onlyA)) / (n * n);
  return n === 0 || chance === 1 ? null : ((both + none) / n - chance) / (1 - chance);
}

function agreement(matched: number, of: number): Agreement | null {
  if (of === 0) return null;
  const [low, high] = exactInterval(matched, of);
  return { matched, of, percent: (100 * matched) / of, low: 100 * low, high: 100 * high };
}

export function attributeStudy(input: AttributeInput, leastKappa = 0.75): AttributeResult | { problem: MsaNote } {
  const { appraisers, truth, parts } = input;
  if (appraisers.length === 0 || parts.length < 2) return { problem: note("At least two parts and one appraiser are needed.") };
  const trials = appraisers[0]!.decisions[0]?.length ?? 0;
  for (const a of appraisers) {
    const p = a.decisions.findIndex((d) => d.length !== trials);
    if (trials === 0 || p >= 0) return { problem: note("Not balanced: {name} has {n} decisions for part {part}, others have {trials}.", { name: a.name, n: a.decisions[Math.max(0, p)]!.length, part: parts[Math.max(0, p)]!, trials }) };
  }
  const known = truth.map((t, i) => ({ t, i })).filter((x): x is { t: boolean; i: number } => x.t !== null);
  const good = known.filter((x) => x.t).length;
  const notes: MsaNote[] = [];
  if (known.length === 0) notes.push(note("Without the right answers only the agreement can be judged, not whether the decisions are right."));
  else if (known.length < parts.length) notes.push(note("The right answer is missing for {n} parts. They count only for the agreement.", { n: parts.length - known.length }));
  if (known.length > 0 && (good === 0 || good === known.length)) notes.push(note("The study needs both good and bad parts, some of them close to the limit."));
  if (parts.length < 20) notes.push(note("Fewer than 20 parts: the percentages are uncertain, see their intervals."));

  const results = appraisers.map((a): AppraiserResult => {
    const flat = known.flatMap((k) => a.decisions[k.i]!);
    const answers = known.flatMap((k) => a.decisions[k.i]!.map(() => k.t));
    const passes = known.reduce((s, k) => s + (k.t ? 0 : a.decisions[k.i]!.filter(Boolean).length), 0);
    const rejects = known.reduce((s, k) => s + (k.t ? a.decisions[k.i]!.filter((d) => !d).length : 0), 0);
    const right = agreement(known.filter((k) => a.decisions[k.i]!.every((d) => d === k.t)).length, known.length);
    const kappa = known.length > 0 ? cohenKappa(flat, answers) : null;
    const miss = known.length > good ? (100 * passes) / ((known.length - good) * trials) : null;
    const falseAlarm = good > 0 ? (100 * rejects) / (good * trials) : null;
    let verdict: Verdict = "check";
    if (right && kappa !== null && miss !== null && falseAlarm !== null) {
      verdict = right.percent >= 90 && miss <= 2 && falseAlarm <= 5 && kappa >= leastKappa ? "ok"
        : right.percent >= 80 && miss <= 5 && falseAlarm <= 10 && kappa >= 0.4 ? "marginal" : "bad";
    }
    return { name: a.name, within: trials > 1 ? agreement(a.decisions.filter((d) => d.every((x) => x === d[0])).length, parts.length) : null, right, kappa, miss, falseAlarm, verdict };
  });

  const pairs: AttributeResult["pairs"] = [];
  for (let i = 0; i < appraisers.length; i++) {
    for (let j = i + 1; j < appraisers.length; j++) pairs.push({ a: appraisers[i]!.name, b: appraisers[j]!.name, kappa: cohenKappa(appraisers[i]!.decisions.flat(), appraisers[j]!.decisions.flat()) });
  }
  const every = parts.map((_, p) => appraisers.flatMap((a) => a.decisions[p]!));
  const m = trials * appraisers.length;
  const share = every.reduce((s, d) => s + d.filter(Boolean).length, 0) / (parts.length * m);
  const chance = share * share + (1 - share) * (1 - share);
  const observed = m > 1 ? every.reduce((s, d) => { const y = d.filter(Boolean).length; return s + (y * (y - 1) + (m - y) * (m - y - 1)) / (m * (m - 1)); }, 0) / parts.length : 0;
  return {
    appraisers: results, pairs,
    between: appraisers.length > 1 ? agreement(every.filter((d) => d.every((x) => x === d[0])).length, parts.length) : null,
    allRight: agreement(known.filter((k) => every[k.i]!.every((d) => d === k.t)).length, known.length),
    fleiss: m > 1 && chance < 1 ? (observed - chance) / (1 - chance) : null,
    notes,
  };
}
