// Distribution functions and range constants for the measurement system analysis. Pure TS, no DOM.
//
// Nothing here is read from a printed table: the probabilities come from the incomplete beta and
// gamma functions, the range constants d2 and d3 from integrating the normal distribution.

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

export function lnGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  const z = x - 1;
  let a = LANCZOS[0]!;
  for (let i = 1; i < 9; i++) a += LANCZOS[i]! / (z + i);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

const TINY = 1e-300;
const PRECISION = 1e-16;

/** Regularized incomplete beta function I_x(a, b). */
export function betaI(x: number, a: number, b: number): number {
  if (!(x > 0)) return 0;
  if (x >= 1) return 1;
  // The continued fraction converges fast on this side only.
  if (x > (a + 1) / (a + b + 2)) return 1 - betaI(1 - x, b, a);
  const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log1p(-x)) / a;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  d = 1 / (Math.abs(d) < TINY ? TINY : d);
  let h = d;
  for (let m = 1; m <= 10_000; m++) {
    const m2 = 2 * m;
    for (const k of [(m * (b - m) * x) / ((a + m2 - 1) * (a + m2)), (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1))]) {
      d = 1 + k * d;
      d = 1 / (Math.abs(d) < TINY ? TINY : d);
      c = 1 + k / c;
      if (Math.abs(c) < TINY) c = TINY;
      h *= d * c;
      if (k < 0 && Math.abs(d * c - 1) < PRECISION) return front * h;
    }
  }
  return front * h;
}

/** Regularized lower incomplete gamma function P(a, x). */
export function gammaP(a: number, x: number): number {
  if (!(x > 0)) return 0;
  const front = Math.exp(a * Math.log(x) - x - lnGamma(a));
  if (x < a + 1) {
    let sum = 1 / a;
    for (let term = sum, n = a + 1; n < a + 100_000; n++) {
      term *= x / n;
      sum += term;
      if (term < sum * PRECISION) break;
    }
    return front * sum;
  }
  let b = x + 1 - a;
  let c = 1 / TINY;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 100_000; i++) {
    const k = -i * (i - a);
    b += 2;
    d = 1 / (Math.abs(k * d + b) < TINY ? TINY : k * d + b);
    c = Math.abs(b + k / c) < TINY ? TINY : b + k / c;
    h *= d * c;
    if (Math.abs(d * c - 1) < PRECISION) break;
  }
  return 1 - front * h;
}

/** Probability of an F ratio at least this large. */
export function fTail(f: number, df1: number, df2: number): number {
  return f === Infinity ? 0 : f > 0 ? betaI(df2 / (df2 + df1 * f), df2 / 2, df1 / 2) : 1;
}

/** Probability of a t value at least this far from zero, on both sides. */
export function tTwoSided(t: number, df: number): number {
  return Number.isFinite(t) ? betaI(df / (df + t * t), df / 2, 0.5) : 0;
}

/** Where a function that grows from 0 to 1 reaches p. */
function solve(rising: (x: number) => number, p: number, from: number, to: number): number {
  let lo = from;
  let hi = to;
  for (let i = 0; i < 200 && hi - lo > 1e-15 * Math.max(Math.abs(hi), 1e-300); i++) {
    const mid = (lo + hi) / 2;
    if (rising(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The chi-square value with this probability below it. */
export function chiSquareInverse(p: number, df: number): number {
  let top = df + 10;
  while (gammaP(df / 2, top / 2) < p) top *= 2;
  return solve((x) => gammaP(df / 2, x / 2), p, 0, top);
}

/** The t value outside which this share lies, both sides together. */
export function tInverseTwoSided(share: number, df: number): number {
  let top = 10;
  while (tTwoSided(top, df) > share) top *= 2;
  return solve((t) => 1 - tTwoSided(t, df), 1 - share, 0, top);
}

/** Clopper-Pearson interval for k successes in n. */
export function exactInterval(k: number, n: number, confidence = 0.95): [number, number] {
  const a = (1 - confidence) / 2;
  return [
    k === 0 ? 0 : solve((x) => betaI(x, k, n - k + 1), a, 0, 1),
    k === n ? 1 : solve((x) => betaI(x, k + 1, n - k), 1 - a, 0, 1),
  ];
}

const STEP = 0.02;
const EDGE = 9;
const POINTS = Math.round((2 * EDGE) / STEP) + 1;
let density: Float64Array | null = null;
let cumulative: Float64Array | null = null;

function normalTables(): [Float64Array, Float64Array] {
  if (!density || !cumulative) {
    density = new Float64Array(POINTS);
    cumulative = new Float64Array(POINTS);
    for (let i = 0; i < POINTS; i++) {
      const x = (i - (POINTS - 1) / 2) * STEP;
      density[i] = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
      cumulative[i] = x < 0 ? (1 - gammaP(0.5, x * x / 2)) / 2 : (1 + gammaP(0.5, x * x / 2)) / 2;
    }
  }
  return [density, cumulative];
}

const known = new Map<number, { d2: number; d3: number }>();

/** Mean and standard deviation of the range of n normal values, in units of their standard deviation. */
export function rangeConstants(n: number): { d2: number; d3: number } {
  const old = known.get(n);
  if (old) return old;
  const [pdf, cdf] = normalTables();
  // Beyond the range of the table the probability is 0 for every practical n.
  const above = (w: number): number => {
    let s = 0;
    for (let i = 0; i < POINTS; i++) s += pdf[i]! * ((i + w < POINTS ? cdf[i + w]! : 1) - cdf[i]!) ** (n - 1);
    return Math.max(0, 1 - n * s * STEP);
  };
  // E[W] = integral of P(W > w), E[W^2] = 2 x integral of w P(W > w); Simpson's rule.
  let first = 0;
  let second = 0;
  const last = Math.round(16 / STEP);
  for (let k = 0; k <= last; k++) {
    const weight = k === 0 || k === last ? 1 : k % 2 === 1 ? 4 : 2;
    const p = weight * (k === 0 ? 1 : above(k));
    first += p;
    second += p * k * STEP;
  }
  const d2 = (first * STEP) / 3;
  const r = { d2, d3: Math.sqrt((2 * second * STEP) / 3 - d2 * d2) };
  known.set(n, r);
  return r;
}

/** Divides an average range over `groups` groups of n values, so that its square is an unbiased variance. */
export function rangeDivisor(n: number, groups: number): number {
  const { d2, d3 } = rangeConstants(n);
  return Math.sqrt(d2 * d2 + (d3 * d3) / groups);
}
