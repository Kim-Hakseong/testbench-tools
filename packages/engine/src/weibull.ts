// Weibull life data analysis: failures and right-censored (suspended) units.
//
// Maximum likelihood: the usual profile equation for the shape, with the scale
// following from it. Checked against the worked example of the NIST/SEMATECH
// e-Handbook 8.4.1.3.
// Rank regression: Johnson adjusted ranks with Bernard's median rank
// (i − 0.3) / (n + 0.4), then least squares on ln t and ln(−ln(1 − F)).
// Confidence bounds: inverse of the observed (Fisher) information at the
// maximum likelihood estimate, normal on the logarithm of β, η, a life or −ln R.

export interface LifeRow {
  time: number;
  /** false: the unit was still working at this time (suspended, right censored). */
  failed: boolean;
  qty: number;
}

export type LifeProblemCode = "time" | "status" | "qty" | "columns" | "header" | "tooMany";

export interface LifeProblem {
  /** Line of the input, counted from 1. */
  line: number;
  code: LifeProblemCode;
  /** The line as written. */
  text: string;
}

export const LIFE_UNIT_LIMIT = 20_000;

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

const FAILED = /^(f|fail|failed|failure|고장)$/i;
const SUSPENDED = /^(s|c|r|susp|suspend|suspended|suspension|censored|right censored|survived|running|중단|관측중단|검열)$/i;

type StatusKind = "words" | "censored" | "event";

const TIME_HEADS = /^(time|times|t|failure time|time to failure|hours|hour|hrs|cycles|cycle|km|miles|age|life|value|시간|수명|사이클|고장시간|고장 시간)$/i;
const QTY_HEADS = /^(qty|quantity|frequency|freq|count|number|n|units|수량|빈도|개수)$/i;
const WORD_HEADS = /^(status|state|type|f\/s|상태|구분)$/i;
const CENSORED_HEADS = /^(censored|censor|suspended|suspension|is censored|중단|관측중단|검열)$/i;
const EVENT_HEADS = /^(event|failed|failure|is failure|고장)$/i;

function statusOf(cell: string, kind: StatusKind): boolean | null {
  if (FAILED.test(cell)) return true;
  if (SUSPENDED.test(cell)) return false;
  // 0 and 1 mean opposite things in different programs, so only a header that
  // says what the column counts gives them a meaning.
  if (kind === "words") return null;
  const yes = /^(1|y|yes|true)$/i.test(cell);
  if (!yes && !/^(0|n|no|false)$/i.test(cell)) return null;
  return kind === "event" ? yes : !yes;
}

const NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
const toNumber = (s: string) => (NUMBER.test(s) ? Number(s) : NaN);

/** Cells of one line. Tab, semicolon or comma if the line has one, else spaces. */
function cellsOf(line: string): string[] {
  const d = line.includes("\t") ? "\t" : line.includes(";") ? ";" : line.includes(",") ? "," : null;
  if (!d) return line.trim().split(/\s+/);
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (line[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      cell = "";
      quoted = true;
    } else if (c === d) {
      cells.push(cell.trim());
      cell = "";
    } else cell += c;
  }
  cells.push(cell.trim());
  while (cells.length > 1 && cells[cells.length - 1] === "") cells.pop();
  return cells;
}

interface Columns {
  time: number;
  status?: number;
  qty?: number;
  kind: StatusKind;
}

function headerColumns(cells: string[]): Columns | null {
  const names = cells.map((c) => c.toLowerCase().replace(/\s*[([].*?[)\]]\s*/g, " ").replace(/[_\s]+/g, " ").trim());
  const find = (re: RegExp) => {
    const i = names.findIndex((n) => re.test(n));
    return i < 0 ? undefined : i;
  };
  const words = find(WORD_HEADS);
  const censored = find(CENSORED_HEADS);
  const event = find(EVENT_HEADS);
  const qty = find(QTY_HEADS);
  const time = find(TIME_HEADS) ?? (cells.length === 1 ? 0 : undefined);
  if (time === undefined) return null;
  const status = words ?? censored ?? event;
  return { time, status, qty, kind: words !== undefined ? "words" : censored !== undefined ? "censored" : "event" };
}

/**
 * One unit or group per line: time, then optionally F or S and a quantity.
 * "500+" is a suspension. A header line may name the columns instead. A line
 * that cannot be read is reported, never skipped.
 */
export function parseLifeData(input: string): { rows: LifeRow[]; problems: LifeProblem[]; ignored: string[] } {
  const rows: LifeRow[] = [];
  const problems: LifeProblem[] = [];
  /** Header names of columns that are not read, so that the page can say so. */
  let ignored: string[] = [];
  let columns: Columns | null = null;
  let first = true;
  let units = 0;
  const lines = input.replace(/^﻿/, "").split(/\r\n|\r|\n/);
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i]!.trim();
    if (!text || text.startsWith("#")) continue;
    const bad = (code: LifeProblemCode) => problems.push({ line: i + 1, code, text: text.slice(0, 60) });
    let cells = cellsOf(lines[i]!.trim());
    if (first) {
      first = false;
      // A header is a first line without a single digit; "54h" is bad data, not a header.
      if (!/\d/.test(text)) {
        // "Failure time" alone is one column, not two.
        if (!/[\t;,]/.test(text) && TIME_HEADS.test(text.replace(/\s*[([].*?[)\]]\s*/g, " ").trim())) cells = [text];
        columns = headerColumns(cells);
        if (!columns) {
          bad("header");
          break;
        }
        const read = [columns.time, columns.status, columns.qty];
        ignored = cells.filter((c, k) => c && !read.includes(k));
        continue;
      }
    }

    let timeCell: string;
    let statusCell = "";
    let qtyCell = "";
    let kind: StatusKind = "words";
    if (columns) {
      timeCell = cells[columns.time] ?? "";
      if (columns.status !== undefined) statusCell = cells[columns.status] ?? "";
      if (columns.qty !== undefined) qtyCell = cells[columns.qty] ?? "";
      if (columns.status !== undefined) kind = columns.kind;
    } else {
      if (cells.length > 3) {
        bad("columns");
        continue;
      }
      timeCell = cells[0]!;
      const [, a = "", b = ""] = cells;
      const aNumber = NUMBER.test(a);
      if (cells.length === 3 && aNumber === NUMBER.test(b) && a && b) {
        bad(aNumber ? "columns" : "qty");
        continue;
      }
      if (aNumber) [qtyCell, statusCell] = [a, b];
      else [statusCell, qtyCell] = [a, b];
    }

    const plus = timeCell.endsWith("+");
    const time = toNumber(plus ? timeCell.slice(0, -1).trim() : timeCell);
    if (!(time > 0) || !Number.isFinite(time)) {
      bad("time");
      continue;
    }
    // A blank mark is a failure in a list of words; in a yes/no column it says nothing.
    let failed: boolean | null = statusCell === "" ? (kind === "words" ? !plus : null) : statusOf(statusCell, kind);
    if (failed === null || (plus && statusCell !== "" && failed)) {
      bad("status");
      continue;
    }
    const qty = qtyCell === "" ? 1 : toNumber(qtyCell);
    if (!Number.isInteger(qty) || qty < 1) {
      bad("qty");
      continue;
    }
    units += qty;
    if (units > LIFE_UNIT_LIMIT) {
      bad("tooMany");
      break;
    }
    rows.push({ time, failed, qty });
  }
  return { rows, problems, ignored };
}

export interface LifeSummary {
  failures: number;
  suspensions: number;
  failureTimes: number;
  first: number;
  last: number;
}

export function lifeSummary(rows: LifeRow[]): LifeSummary {
  let failures = 0;
  let suspensions = 0;
  let first = Infinity;
  let last = 0;
  const times = new Set<number>();
  for (const r of rows) {
    if (r.failed) {
      failures += r.qty;
      times.add(r.time);
    } else suspensions += r.qty;
    first = Math.min(first, r.time);
    last = Math.max(last, r.time);
  }
  return { failures, suspensions, failureTimes: times.size, first: rows.length ? first : 0, last };
}

// ---------------------------------------------------------------------------
// Special functions
// ---------------------------------------------------------------------------

const SQRT_PI = Math.sqrt(Math.PI);

/** ln of erfc(x): a series near zero, a continued fraction in the tail. */
function lnErfc(x: number): number {
  if (x < 0) return Math.log(2 - Math.exp(lnErfc(-x)));
  if (x < 2) {
    let term = x;
    let sum = x;
    for (let n = 1; n < 80; n++) {
      term *= (-x * x) / n;
      sum += term / (2 * n + 1);
    }
    return Math.log(1 - (2 / SQRT_PI) * sum);
  }
  let f = x;
  for (let n = 120; n >= 1; n--) f = x + n / 2 / f;
  return -x * x - Math.log(f * SQRT_PI);
}

/** ln of the probability that a standard normal value exceeds z. */
const lnUpper = (z: number) => lnErfc(z / Math.SQRT2) - Math.LN2;

export const normalCdf = (z: number) => 1 - Math.exp(lnUpper(z));

/** Inverse of the standard normal CDF (Acklam's approximation, refined twice). */
export function normalInv(p: number): number {
  if (!(p > 0 && p < 1)) return NaN;
  if (p > 0.5) return -normalInv(1 - p);
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  let x: number;
  if (p < 0.02425) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  } else {
    const q = p - 0.5;
    const r = q * q;
    x = ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
  }
  for (let i = 0; i < 2; i++) {
    const e = Math.exp(lnErfc(-x / Math.SQRT2)) / 2 - p;
    const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
    x -= u / (1 + (x * u) / 2);
  }
  return x;
}

/** Gamma function, Lanczos approximation. */
export function gamma(x: number): number {
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  const g = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  const y = x - 1;
  let sum = g[0]!;
  for (let i = 1; i < 9; i++) sum += g[i]! / (y + i);
  const t = y + 7.5;
  return Math.sqrt(2 * Math.PI) * t ** (y + 0.5) * Math.exp(-t) * sum;
}

// ---------------------------------------------------------------------------
// Ranks
// ---------------------------------------------------------------------------

export interface RankedFailure {
  time: number;
  /** Johnson adjusted rank. */
  rank: number;
  /** Bernard median rank, 0 to 1. */
  f: number;
}

/** One entry per failed unit, in time order. At equal times failures come first. */
export function medianRanks(rows: LifeRow[]): RankedFailure[] {
  const sorted = [...rows].sort((a, b) => a.time - b.time || Number(b.failed) - Number(a.failed));
  const n = sorted.reduce((s, r) => s + r.qty, 0);
  const out: RankedFailure[] = [];
  let before = 0;
  let rank = 0;
  for (const r of sorted) {
    if (r.failed) {
      for (let i = 0; i < r.qty; i++) {
        // Units still on test at this failure, itself included.
        rank += (n + 1 - rank) / (1 + n - before);
        before++;
        out.push({ time: r.time, rank, f: (rank - 0.3) / (n + 0.4) });
      }
    } else before += r.qty;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Fitting
// ---------------------------------------------------------------------------

export type FitMethod = "mle" | "rrx" | "rry";

export interface WeibullFit {
  method: FitMethod;
  beta: number;
  eta: number;
  /** Failure-free time; 0 for two parameters. */
  gamma: number;
  /** Log-likelihood of the data with these parameters. */
  logLik: number;
  /** Squared correlation of the plotted points (rank regression only). */
  r2?: number;
}

/**
 * Why there is no estimate. "few": fewer than two failures. "same": the data
 * fix no slope (one failure time). "noMaximum": three parameters, the fit keeps
 * improving as γ approaches the first failure.
 */
export type FitIssue = "few" | "same" | "noMaximum";
export type FitResult = WeibullFit | { issue: FitIssue };

export const isFit = <T extends object>(r: T | { issue: FitIssue }): r is T => !("issue" in r);

function logLikelihood(rows: LifeRow[], beta: number, eta: number, g: number): number {
  let sum = 0;
  for (const r of rows) {
    const t = r.time - g;
    if (t <= 0) {
      if (r.failed) return -Infinity;
      continue;
    }
    const z = Math.log(t / eta);
    const h = Math.exp(beta * z);
    sum += r.qty * (r.failed ? Math.log(beta / eta) + (beta - 1) * z - h : -h);
  }
  return sum;
}

function mle2(rows: LifeRow[], g: number): { beta: number; eta: number } | null {
  let max = 0;
  for (const r of rows) max = Math.max(max, r.time - g);
  const x: number[] = [];
  const w: number[] = [];
  let failures = 0;
  let logs = 0;
  for (const r of rows) {
    const t = r.time - g;
    // Suspended before the failure-free time ended: it says nothing.
    if (t <= 0) continue;
    const l = Math.log(t / max);
    x.push(l);
    w.push(r.qty);
    if (r.failed) {
      failures += r.qty;
      logs += r.qty * l;
    }
  }
  const mean = logs / failures;
  // With every failure at the largest time the likelihood has no maximum.
  if (!(mean < -1e-12)) return null;
  const at = (beta: number) => {
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < x.length; i++) {
      const p = w[i]! * Math.exp(beta * x[i]!);
      s0 += p;
      s1 += p * x[i]!;
      s2 += p * x[i]! * x[i]!;
    }
    const m = s1 / s0;
    return { value: m - 1 / beta - mean, slope: s2 / s0 - m * m + 1 / (beta * beta), s0 };
  };
  let lo = 0;
  let hi = 1;
  while (at(hi).value < 0) {
    lo = hi;
    hi *= 2;
    if (hi > 1e7) return null;
  }
  let beta = (lo + hi) / 2;
  for (let i = 0; i < 200; i++) {
    const e = at(beta);
    if (e.value < 0) lo = beta;
    else hi = beta;
    let next = beta - e.value / e.slope;
    if (!(next > lo && next < hi)) next = (lo + hi) / 2;
    const done = Math.abs(next - beta) <= 1e-13 * beta;
    beta = next;
    if (done) break;
  }
  return { beta, eta: max * Math.exp(Math.log(at(beta).s0 / failures) / beta) };
}

/** Least squares on (ln t, ln(−ln(1 − F))). */
function regression(points: RankedFailure[], g: number, method: "rrx" | "rry") {
  const n = points.length;
  let sx = 0;
  let sy = 0;
  const xs = points.map((p) => Math.log(p.time - g));
  const ys = points.map((p) => Math.log(-Math.log1p(-p.f)));
  for (let i = 0; i < n; i++) {
    sx += xs[i]!;
    sy += ys[i]!;
  }
  const mx = sx / n;
  const my = sy / n;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (let i = 0; i < n; i++) {
    xx += (xs[i]! - mx) ** 2;
    yy += (ys[i]! - my) ** 2;
    xy += (xs[i]! - mx) * (ys[i]! - my);
  }
  if (!(xx > 0 && xy > 0)) return null;
  // Y on X: distances along F are least. X on Y: distances along time are least.
  const beta = method === "rry" ? xy / xx : yy / xy;
  return { beta, eta: Math.exp(mx - my / beta), r2: (xy * xy) / (xx * yy) };
}

/**
 * The best γ between 0 and the first failure: an interior maximum of `score`.
 * Near the first failure the likelihood can grow without limit (β < 1), which
 * is not an estimate, so a score that only climbs gives null.
 */
function searchGamma(first: number, score: (g: number) => number): number | null {
  const shares = [];
  for (let i = 0; i < 100; i++) shares.push(i / 100);
  for (let i = 1; i <= 16; i++) shares.push(1 - 10 ** (-2 - i / 4));
  const values = shares.map((s) => score(s * first));
  let best = -1;
  for (let i = 1; i < shares.length - 1; i++) {
    if (values[i]! >= values[i - 1]! && values[i]! > values[i + 1]! && (best < 0 || values[i]! > values[best]!)) best = i;
  }
  if (best < 0 || values[best]! < values[0]!) return values[0]! >= values[1]! ? 0 : null;
  let lo = shares[best - 1]! * first;
  let hi = shares[best + 1]! * first;
  const ratio = (Math.sqrt(5) - 1) / 2;
  let a = hi - ratio * (hi - lo);
  let b = lo + ratio * (hi - lo);
  let fa = score(a);
  let fb = score(b);
  for (let i = 0; i < 60 && hi - lo > 1e-10 * first; i++) {
    if (fa > fb) {
      [hi, b, fb] = [b, a, fa];
      a = hi - ratio * (hi - lo);
      fa = score(a);
    } else {
      [lo, a, fa] = [a, b, fb];
      b = lo + ratio * (hi - lo);
      fb = score(b);
    }
  }
  return (lo + hi) / 2;
}

export function fitWeibull(rows: LifeRow[], method: FitMethod, threeParameter = false): FitResult {
  const s = lifeSummary(rows);
  if (s.failures < 2) return { issue: "few" };
  // Three parameters need three different failure times.
  if (threeParameter && s.failureTimes < 3) return { issue: "same" };
  if (method !== "mle" && s.failureTimes < 2) return { issue: "same" };
  const points = method === "mle" ? [] : medianRanks(rows);
  const at = (g: number) => (method === "mle" ? mle2(rows, g) : regression(points, g, method));

  let g = 0;
  if (threeParameter) {
    const firstFailure = rows.reduce((m, r) => (r.failed ? Math.min(m, r.time) : m), Infinity);
    const found = searchGamma(firstFailure, (value) => {
      const p = at(value);
      if (!p) return -Infinity;
      return "r2" in p ? (p.r2 as number) : logLikelihood(rows, p.beta, p.eta, value);
    });
    if (found === null) return { issue: "noMaximum" };
    g = found;
  }
  const p = at(g);
  if (!p) return { issue: "same" };
  return { method, gamma: g, logLik: logLikelihood(rows, p.beta, p.eta, g), ...p };
}

// ---------------------------------------------------------------------------
// Values read from a fit, and their bounds
// ---------------------------------------------------------------------------

type Parameters = Pick<WeibullFit, "beta" | "eta" | "gamma">;

/** Time by which the fraction p has failed (p = 0.1 gives the B10 life). */
export const bLife = (fit: Parameters, p: number) => fit.gamma + fit.eta * (-Math.log1p(-p)) ** (1 / fit.beta);

export const reliabilityAt = (fit: Parameters, t: number) => (t <= fit.gamma ? 1 : Math.exp(-(((t - fit.gamma) / fit.eta) ** fit.beta)));

export const meanLife = (fit: Parameters) => fit.gamma + fit.eta * gamma(1 + 1 / fit.beta);

export interface FisherBounds {
  /** 0.9 or 0.95, two sided. */
  confidence: number;
  z: number;
  beta: [number, number];
  eta: [number, number];
  seBeta: number;
  seEta: number;
  cov: number;
}

/** Bounds of a two parameter maximum likelihood fit; null for any other fit. */
export function fisherBounds(rows: LifeRow[], fit: WeibullFit, confidence: number): FisherBounds | null {
  if (fit.method !== "mle" || fit.gamma !== 0) return null;
  const { beta, eta } = fit;
  let r = 0;
  let h = 0;
  let h1 = 0;
  let h2 = 0;
  for (const row of rows) {
    const l = Math.log(row.time / eta);
    const p = row.qty * Math.exp(beta * l);
    if (row.failed) r += row.qty;
    h += p;
    h1 += p * l;
    h2 += p * l * l;
  }
  // Minus the second derivatives of the log-likelihood.
  const ee = (-r * beta + beta * (beta + 1) * h) / (eta * eta);
  const bb = r / (beta * beta) + h2;
  const eb = (r - h - beta * h1) / eta;
  const det = ee * bb - eb * eb;
  if (!(det > 0 && ee > 0)) return null;
  const seBeta = Math.sqrt(ee / det);
  const seEta = Math.sqrt(bb / det);
  const z = normalInv(0.5 + confidence / 2);
  const around = (v: number, se: number): [number, number] => [v * Math.exp((-z * se) / v), v * Math.exp((z * se) / v)];
  return { confidence, z, beta: around(beta, seBeta), eta: around(eta, seEta), seBeta, seEta, cov: -eb / det };
}

export function bLifeBounds(fit: WeibullFit, b: FisherBounds, p: number): [number, number] {
  const k = Math.log(-Math.log1p(-p));
  // ln t = ln η + k / β
  const de = 1 / fit.eta;
  const db = -k / (fit.beta * fit.beta);
  const se = Math.sqrt(Math.max(0, de * de * b.seEta ** 2 + db * db * b.seBeta ** 2 + 2 * de * db * b.cov));
  const t = bLife(fit, p);
  return [t * Math.exp(-b.z * se), t * Math.exp(b.z * se)];
}

export function reliabilityBounds(fit: WeibullFit, b: FisherBounds, t: number): [number, number] {
  // u = ln(−ln R) = β (ln t − ln η)
  const db = Math.log(t / fit.eta);
  const de = -fit.beta / fit.eta;
  const u = fit.beta * db;
  const se = Math.sqrt(Math.max(0, de * de * b.seEta ** 2 + db * db * b.seBeta ** 2 + 2 * de * db * b.cov));
  return [Math.exp(-Math.exp(u + b.z * se)), Math.exp(-Math.exp(u - b.z * se))];
}

// ---------------------------------------------------------------------------
// Lognormal, for comparison
// ---------------------------------------------------------------------------

export interface LognormalFit {
  mu: number;
  sigma: number;
  logLik: number;
}

/** Maximum likelihood, by Newton's method in (1/σ, μ/σ), where the likelihood is concave. */
export function fitLognormal(rows: LifeRow[]): LognormalFit | null {
  const s = lifeSummary(rows);
  if (s.failures < 2) return null;
  const units = s.failures + s.suspensions;
  const centre = rows.reduce((m, r) => m + r.qty * Math.log(r.time), 0) / units;
  const y = rows.map((r) => Math.log(r.time) - centre);
  const spread = Math.sqrt(rows.reduce((m, r, i) => m + r.qty * y[i]! ** 2, 0) / units);
  if (!(spread > 0)) return null;
  const value = (a: number, b: number) => {
    let sum = 0;
    rows.forEach((r, i) => {
      const z = a * y[i]! - b;
      sum += r.qty * (r.failed ? Math.log(a) - y[i]! - centre - (z * z) / 2 - Math.log(2 * Math.PI) / 2 : lnUpper(z));
    });
    return sum;
  };
  let a = 1 / spread;
  let b = 0;
  let now = value(a, b);
  for (let step = 0; step < 100; step++) {
    let ga = 0;
    let gb = 0;
    let aa = 0;
    let bb = 0;
    let ab = 0;
    rows.forEach((r, i) => {
      const yi = y[i]!;
      const z = a * yi - b;
      if (r.failed) {
        ga += r.qty * (1 / a - z * yi);
        gb += r.qty * z;
        aa -= r.qty * (1 / (a * a) + yi * yi);
        bb -= r.qty;
        ab += r.qty * yi;
      } else {
        const h = Math.exp(-(z * z) / 2 - lnUpper(z)) / Math.sqrt(2 * Math.PI);
        const k = r.qty * h * (h - z);
        ga -= r.qty * h * yi;
        gb += r.qty * h;
        aa -= k * yi * yi;
        bb -= k;
        ab += k * yi;
      }
    });
    const det = aa * bb - ab * ab;
    if (!(det > 0)) return null;
    const da = -(bb * ga - ab * gb) / det;
    const db = -(aa * gb - ab * ga) / det;
    // Twice the gain still to be had; rounding noise in the likelihood is larger than this.
    if (ga * da + gb * db < 1e-10) return { mu: centre + (b + db) / (a + da), sigma: 1 / (a + da), logLik: now };
    let scale = 1;
    let next = now;
    for (; scale > 1e-8; scale /= 2) {
      if (a + scale * da <= 0) continue;
      next = value(a + scale * da, b + scale * db);
      if (next >= now - 1e-12) break;
    }
    if (scale <= 1e-8) return null;
    a += scale * da;
    b += scale * db;
    now = next;
    if (a > 1e6) return null;
  }
  return null;
}

export const lognormalBLife = (fit: LognormalFit, p: number) => Math.exp(fit.mu + fit.sigma * normalInv(p));

/** Akaike's criterion; smaller is better. */
export const aic = (logLik: number, parameters: number) => 2 * parameters - 2 * logLik;

// ---------------------------------------------------------------------------
// Probability paper
// ---------------------------------------------------------------------------

/** Failure percentages that Weibull paper usually rules. */
export const PAPER_PERCENTS = [0.001, 0.01, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 50, 63.2, 80, 90, 95, 99, 99.9, 99.99];

/** Height on the paper of a failed fraction f: ln(−ln(1 − f)). */
export const paperY = (f: number) => Math.log(-Math.log1p(-f));

export interface PaperOptions {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface PaperPoint {
  x: number;
  y: number;
}

export interface WeibullPaper {
  plot: { x0: number; x1: number; y0: number; y1: number };
  /** Position of a time (with γ already taken off) and of a failed fraction. */
  x: (time: number) => number;
  y: (f: number) => number;
  xTicks: { value: number; x: number }[];
  yTicks: { percent: number; y: number }[];
  points: (PaperPoint & RankedFailure)[];
  line: PaperPoint[];
  lower: PaperPoint[];
  upper: PaperPoint[];
}

/** 1-2-5 marks on a logarithmic axis; evenly spaced ones when the range is narrower than that. */
function timeTicks(lo: number, hi: number): number[] {
  const marks: number[] = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) {
    for (const m of [1, 2, 5]) {
      const v = Number(`${m}e${e}`);
      if (v >= lo && v <= hi) marks.push(v);
    }
  }
  if (marks.length >= 3) return marks.length > 9 ? marks.filter((v) => /^1(\.0+)?e/.test(v.toExponential())) : marks;
  const raw = (hi - lo) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = power * (raw / power >= 5 ? 5 : raw / power >= 2 ? 2 : 1);
  const even: number[] = [];
  for (let k = Math.ceil(lo / step); k * step <= hi; k++) even.push(Number((k * step).toPrecision(12)));
  return even;
}

/** Where everything on the plot goes. With γ > 0 the time axis is t − γ, so the fit stays straight. */
export function weibullPaper(rows: LifeRow[], fit: WeibullFit, bounds: FisherBounds | null, size: PaperOptions): WeibullPaper {
  const ranked = medianRanks(rows).map((p) => ({ ...p, time: p.time - fit.gamma }));
  const fMin = Math.min(0.01, ...ranked.slice(0, 1).map((p) => p.f));
  const fMax = Math.max(0.99, ...ranked.slice(-1).map((p) => p.f));
  const low = [...PAPER_PERCENTS].reverse().find((p) => p <= fMin * 100 + 1e-9) ?? PAPER_PERCENTS[0]!;
  const high = PAPER_PERCENTS.find((p) => p >= fMax * 100 - 1e-9) ?? PAPER_PERCENTS[PAPER_PERCENTS.length - 1]!;

  const last = lifeSummary(rows).last - fit.gamma;
  let tMin = ranked.length ? ranked[0]!.time : last;
  let tMax = Math.max(last, fit.eta);
  // Room for the B1 life when it is not far off the data.
  tMin = Math.max(Math.min(tMin, bLife(fit, 0.01) - fit.gamma), tMin / 20);
  tMin /= 1.15;
  tMax *= 1.15;

  const plot = { x0: size.left, x1: size.width - size.right, y0: size.top, y1: size.height - size.bottom };
  const lx = Math.log(tMin);
  const hx = Math.log(tMax);
  const ly = paperY(low / 100);
  const hy = paperY(high / 100);
  const x = (t: number) => plot.x0 + ((Math.log(t) - lx) / (hx - lx)) * (plot.x1 - plot.x0);
  const atHeight = (v: number) => plot.y1 - ((v - ly) / (hy - ly)) * (plot.y1 - plot.y0);
  const y = (f: number) => atHeight(paperY(f));

  const lineAt = (t: number) => ({ x: x(t), y: atHeight(fit.beta * Math.log(t / fit.eta)) });
  const lower: PaperPoint[] = [];
  const upper: PaperPoint[] = [];
  if (bounds) {
    for (let i = 0; i <= 60; i++) {
      const v = ly + ((hy - ly) * i) / 60;
      const [a, b] = bLifeBounds(fit, bounds, -Math.expm1(-Math.exp(v)));
      lower.push({ x: x(a), y: atHeight(v) });
      upper.push({ x: x(b), y: atHeight(v) });
    }
  }
  return {
    plot,
    x,
    y,
    xTicks: timeTicks(tMin, tMax).map((value) => ({ value, x: x(value) })),
    yTicks: PAPER_PERCENTS.filter((p) => p >= low && p <= high).map((percent) => ({ percent, y: y(percent / 100) })),
    points: ranked.map((p) => ({ ...p, x: x(p.time), y: y(p.f) })),
    line: [lineAt(tMin), lineAt(tMax)],
    lower,
    upper,
  };
}
