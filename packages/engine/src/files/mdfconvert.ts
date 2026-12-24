// Conversions of the MDF format: from the raw value in a record to the physical one.

/** A raw or physical value. bigint only for 64-bit integers a number cannot hold. */
export type Phys = number | bigint | string;

export type Conversion = { unit?: string } & (
  | { kind: "linear"; offset: number; factor: number }
  | { kind: "rational"; p: number[] }
  | { kind: "polynomial"; p: number[] }
  | { kind: "exp-log"; log: boolean; p: number[] }
  | { kind: "formula"; f: (x: number) => number }
  | { kind: "table"; interpolate: boolean; keys: number[]; values: number[] }
  /** Value or range to a number, a text or another conversion. */
  | { kind: "ranges"; low: number[]; high: number[]; out: (number | string | Conversion | null)[]; other: number | string | Conversion | null }
  | { kind: "from-text"; keys: string[]; out: (number | string)[]; other: number | string | null }
  | { kind: "bits"; parts: { mask: bigint; to: Conversion | null; name: string }[] }
);

export function convert(c: Conversion, value: Phys, isInt: boolean): Phys {
  if (typeof value === "string") {
    if (c.kind !== "from-text") return value;
    const i = c.keys.indexOf(value);
    return i >= 0 ? c.out[i] ?? value : c.other ?? value;
  }
  if (c.kind === "bits") {
    const raw = BigInt.asUintN(64, typeof value === "bigint" ? value : BigInt(Math.trunc(Number.isFinite(value) ? value : 0)));
    const texts: string[] = [];
    for (const { mask, to, name } of c.parts) {
      const masked = raw & mask;
      const p = to ? convert(to, Number(masked), true) : masked;
      if (p !== "" && to) texts.push(name ? `${name} = ${p}` : String(p));
    }
    return texts.join("|");
  }
  const x = Number(value);
  switch (c.kind) {
    case "linear": return c.factor === 1 && c.offset === 0 ? value : x * c.factor + c.offset;
    case "rational": {
      const [a, b, d, e, f, g] = c.p as [number, number, number, number, number, number];
      return (a * x * x + b * x + d) / (e * x * x + f * x + g);
    }
    case "polynomial": {
      const [p1, p2, p3, p4, p5, p6] = c.p as [number, number, number, number, number, number];
      return (p2 - p4 * (x - p5 - p6)) / (p3 * (x - p5 - p6) - p1);
    }
    case "exp-log": {
      const [p1, p2, p3, p4, p5, p6, p7] = c.p as [number, number, number, number, number, number, number];
      const f = c.log ? Math.exp : Math.log;
      if (p4 === 0) return f(((x - p7) * p6 - p3) / p1) / p2;
      if (p1 === 0) return f((p3 / (x - p7) - p6) / p4) / p5;
      return NaN;
    }
    case "formula": return c.f(x);
    case "table": {
      const { keys, values } = c, n = keys.length;
      if (n === 0) return x;
      if (!(x > keys[0]!)) return Number.isNaN(x) ? NaN : values[0]!;
      if (x >= keys[n - 1]!) return values[n - 1]!;
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (keys[mid]! <= x) lo = mid; else hi = mid; }
      const a = keys[lo]!, b = keys[hi]!;
      if (c.interpolate) return values[lo]! + ((x - a) * (values[hi]! - values[lo]!)) / (b - a);
      return x - a > b - x ? values[hi]! : values[lo]!;
    }
    case "ranges": {
      for (let i = 0; i < c.low.length; i++) {
        const lo = c.low[i]!, hi = c.high[i]!;
        // Whole numbers include the upper limit; for fractions it belongs to the next range.
        if (x === lo || (x > lo && (isInt ? x <= hi : x < hi))) return follow(c.out[i] ?? null, value, isInt);
      }
      return follow(c.other, value, isInt);
    }
    case "from-text": return value;
  }
}

function follow(to: number | string | Conversion | null, value: Phys, isInt: boolean): Phys {
  if (to === null) return value;
  return typeof to === "object" ? convert(to, value, isInt) : to;
}

// ---------------------------------------------------------------------------
// Formulas such as "0.1*X1+sin(X1)^2"

const FUNCTIONS: Record<string, (a: number, b: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
  arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  exp: Math.exp, log: Math.log, ln: Math.log, log10: Math.log10, sqrt: Math.sqrt, abs: Math.abs, pow: Math.pow,
  floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max,
};

type Fn = (x: number) => number;

/** Compiles a formula in X, X1 or {X}. Null when it holds anything else than arithmetic. */
export function compileFormula(source: string): Fn | null {
  const tokens = source.replace(/\{X\}/gi, "X").match(/\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|[A-Za-z_]\w*|\*\*|<<|>>|[-+*/^%(),&|~]|\S/g) ?? [];
  let at = 0, depth = 0;
  const eat = (t: string) => (tokens[at] === t ? (at++, true) : false);
  class Bad extends Error {}
  const LEVELS: Record<string, (a: number, b: number) => number>[] = [
    { "|": (a, b) => a | b }, { "&": (a, b) => a & b }, { "<<": (a, b) => a * 2 ** b, ">>": (a, b) => Math.floor(a / 2 ** b) },
    { "+": (a, b) => a + b, "-": (a, b) => a - b }, { "*": (a, b) => a * b, "/": (a, b) => a / b, "%": (a, b) => a % b },
  ];
  const level = (n: number): Fn => {
    if (n === LEVELS.length) return unary();
    let left = level(n + 1);
    for (;;) {
      const t = tokens[at] ?? "";
      if (!Object.hasOwn(LEVELS[n]!, t)) return left;
      const op = LEVELS[n]![t]!;
      at++;
      const a = left, b = level(n + 1);
      left = (x) => op(a(x), b(x));
    }
  };
  const unary = (): Fn => {
    if (++depth > 200) throw new Bad();
    try {
      if (eat("-")) { const a = unary(); return (x) => -a(x); }
      if (eat("+")) return unary();
      if (eat("~")) { const a = unary(); return (x) => ~a(x); }
      const base = atom();
      if (eat("^") || eat("**")) { const e = unary(); return (x) => base(x) ** e(x); }
      return base;
    } finally {
      depth--;
    }
  };
  const atom = (): Fn => {
    const t = tokens[at++];
    if (t === undefined) throw new Bad();
    if (t === "(") { const a = level(0); if (!eat(")")) throw new Bad(); return a; }
    if (/^[\d.]/.test(t)) { const n = Number(t); return () => n; }
    if (/^x1?$/i.test(t)) return (x) => x;
    if (/^pi$/i.test(t)) return () => Math.PI;
    const name = t.toLowerCase();
    if (!Object.hasOwn(FUNCTIONS, name) || !eat("(")) throw new Bad();
    const f = FUNCTIONS[name]!;
    const a = level(0);
    const b = eat(",") ? level(0) : () => NaN;
    if (!eat(")")) throw new Bad();
    return (x) => f(a(x), b(x));
  };
  try {
    const f = level(0);
    return at === tokens.length && tokens.length > 0 ? f : null;
  } catch (e) {
    if (e instanceof Bad) return null;
    throw e;
  }
}
