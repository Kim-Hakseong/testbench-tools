// MIL-HDBK-217F (Notice 1 and 2) part stress reliability prediction.
//
// The models live in mtbf217-data.json, exported from the RAM Toolkit's
// spec/217f-models.md, where every equation is tested against the handbook's
// printed tables. Nothing here is a handbook constant: this file only knows the
// four equation shapes, how a model is multiplied out, and the one model that is
// not a product (surface mount solder joints, section 16.2).
import data from "./mtbf217-data.json";

export interface Mtbf217Equation {
  kind: "arrhenius" | "power" | "exp" | "exp-power";
  a?: number;
  b?: number;
  n?: number;
  div?: number;
  add?: number;
  /** Subtracted from the input before dividing, in the power forms. */
  sub?: number;
  tref?: number;
  min?: number;
  max?: number;
  /** [input, value]: at or below input the factor is fixed at value. */
  low?: [number, number];
  /** [input, value]: at or above input the factor is fixed at value. */
  high?: [number, number];
}

export interface Mtbf217Factor {
  name: string;
  /** What the analyst types; absent when the factor is only a choice. */
  input?: string;
  levels?: Record<string, number>;
  equation?: Mtbf217Equation;
  equations?: Record<string, Mtbf217Equation>;
}

export interface Mtbf217Family {
  id: string;
  name: string;
  source: string;
  /** Base failure rate, failures per million hours. */
  base: number;
  factors: Mtbf217Factor[];
  sum?: string[][];
  /** Section 16.2: cycles to failure instead of a product of factors. steps are [upper limit or null, ECF]. */
  surfaceMount?: { a: number; div: number; n: number; steps: [number | null, number][] };
}

export const MTBF217_FAMILIES = data as unknown as Mtbf217Family[];
const BY_ID = new Map(MTBF217_FAMILIES.map((f) => [f.id, f]));

export interface Mtbf217Part {
  family: string;
  levels: Record<string, string>;
  values: Record<string, number>;
}

export type Mtbf217Result =
  | { ok: true; fpmh: number; factors: { name: string; value: number }[] }
  | { ok: false; error: string };

export function mtbf217Family(id: string): Mtbf217Family | undefined {
  return BY_ID.get(id);
}

function evaluate(e: Mtbf217Equation, x: number): number | string {
  const min = e.min ?? (e.kind === "arrhenius" ? -100 : 0);
  const max = e.max ?? Infinity;
  if (!Number.isFinite(x)) return "needs a number";
  if (x < min || x > max) return max === Infinity ? `must be at least ${min}` : `must be between ${min} and ${max}`;
  if (e.low && x <= e.low[0]) return e.low[1];
  if (e.high && x >= e.high[0]) return e.high[1];
  const a = e.a ?? 1;
  const b = e.b ?? 0;
  const scaled = (x - (e.sub ?? 0)) / (e.div ?? 1);
  switch (e.kind) {
    case "arrhenius":
      return a * Math.exp(-b * (1 / (x + 273) - 1 / (e.tref ?? 298)));
    case "power":
      return a * Math.pow(scaled, e.n ?? 1) + (e.add ?? 0);
    case "exp":
      return a * Math.exp(b * x);
    case "exp-power":
      return a * Math.exp(Math.pow(scaled, e.n ?? 1));
  }
}

/** The weakest surface mount device stands for the whole board. piE is the environment's temperature swing here. */
function surfaceMount(m: NonNullable<Mtbf217Family["surfaceMount"]>, of: (name: string) => number): Mtbf217Result {
  const dT = of("piE");
  const strain = Math.abs(of("alphaS") * dT - of("alphaCC") * (dT + of("Trise"))) * 1e-6;
  // Worked as 1 / Nf, so that no strain gives a rate of zero instead of a division by zero.
  const perCycle = Math.pow((of("d") / (m.div * of("h"))) * strain, m.n) / (m.a * of("piLC"));
  const perHour = perCycle * of("CR");
  const ratio = of("years") * 8760 * perHour;
  const ecf = m.steps.find(([limit]) => limit === null || ratio <= limit)?.[1] ?? NaN;
  return {
    ok: true,
    fpmh: ecf * perHour * 1e6,
    factors: [
      { name: "ΔT", value: dT },
      { name: "αs", value: of("alphaS") },
      { name: "αcc", value: of("alphaCC") },
      { name: "strain ppm", value: strain * 1e6 },
      { name: "πLC", value: of("piLC") },
      { name: "CR", value: of("CR") },
      { name: "life/αSMT", value: ratio },
      { name: "ECF", value: ecf },
    ],
  };
}

/** Failure rate of one part, in failures per million hours, with every factor it used. */
export function mtbf217Part(part: Mtbf217Part): Mtbf217Result {
  const f = BY_ID.get(part.family);
  if (!f) return { ok: false, error: `Unknown part family ${part.family}` };

  const v: Record<string, number> = {};
  for (const factor of f.factors) {
    const level = part.levels[factor.name] ?? "";
    const known = Object.hasOwn(factor.levels ?? factor.equations ?? {}, level);
    if (factor.levels) {
      const value = known ? factor.levels[level] : undefined;
      if (value === undefined) {
        return { ok: false, error: level ? `${factor.name}: the handbook gives no value for "${level}"` : `${factor.name}: choose a level` };
      }
      v[factor.name] = value;
      continue;
    }
    const equation = factor.equation ?? (known ? factor.equations?.[level] : undefined);
    if (!equation) return { ok: false, error: `${factor.name}: choose a level` };
    const value = evaluate(equation, part.values[factor.name] ?? NaN);
    if (typeof value === "string") return { ok: false, error: `${factor.name} (${factor.input}) ${value}` };
    v[factor.name] = value;
  }

  const of = (name: string) => v[name] ?? NaN;
  if (f.surfaceMount) return surfaceMount(f.surfaceMount, of);

  const summed = new Set(f.sum?.flat());
  let fpmh = f.base;
  if (f.sum) fpmh *= f.sum.reduce((s, term) => s + term.reduce((p, n) => p * of(n), 1), 0);
  for (const factor of f.factors) if (!summed.has(factor.name)) fpmh *= of(factor.name);
  return { ok: true, fpmh, factors: f.factors.map(({ name }) => ({ name, value: of(name) })) };
}

/** The 14 environments of the handbook, in the order of its tables. */
export const MTBF217_ENVIRONMENTS = Object.keys(BY_ID.get("resistor-RL")!.factors.find((f) => f.name === "piE")!.levels!);
