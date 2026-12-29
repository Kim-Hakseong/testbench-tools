// A parts list with its prediction: one line per BOM item, each worked by the
// parts count method (217F Appendix A), by part stress, from a failure rate the
// user gives, or not at all. A line that is not in the total is always listed as
// such; nothing drops out quietly.

import { capacitanceUf, guessPartType, type BomUnknown } from "./bomguess";
import { csvCell, type BomLine } from "./bom";
import { mtbf217Family, mtbf217Part, MTBF217_ENVIRONMENTS, type Mtbf217Factor } from "./mtbf217";
import { mtbf217Count, mtbf217CountType } from "./mtbf217count";

export type MtbfMethod = "count" | "stress" | "given" | "unclassified" | "excluded";
export const MTBF_METHODS: MtbfMethod[] = ["count", "stress", "given", "unclassified", "excluded"];

const REASONS = ["", "no-match", "memory-too-large", "large-logic", "no-model", "not-a-part", "dnp", "qty-zero"] as const;
export type MtbfWhy = (typeof REASONS)[number];

export interface MtbfLine {
  ref: string;
  /** As typed, so that a half finished entry can stay on screen. */
  qty: string;
  mpn: string;
  description: string;
  value: string;
  package: string;
  method: MtbfMethod;
  /** Parts count: generic part type and quality level. */
  type: string;
  quality: string;
  /** Part stress: family, chosen levels and typed values. */
  family: string;
  levels: Record<string, string>;
  values: Record<string, string>;
  /** A failure rate from elsewhere, in FIT, and where it comes from. */
  fit: string;
  source: string;
  /** The part type was guessed from the BOM and nobody has confirmed it. */
  estimated: boolean;
  why: MtbfWhy;
}

const optionsOf = (f: Mtbf217Factor) => Object.keys(f.levels ?? f.equations ?? {});

/** A plausible starting input, so that a new line shows a result instead of an error. */
function startValue(f: Mtbf217Factor): string {
  if (f.equation?.kind === "arrhenius") return "40";
  if (f.equation?.max === 1) return "0.5";
  if (f.equation?.kind === "exp-power") return "16";
  const known: Record<string, string> = { C2: "16", piL: f.equations ? "0.5" : "2", piCYC: "1", life: "10000", B1size: "65536",
    N1: "200", N2: "0", d: "200", h: "8", Trise: "10", years: "10", LBP: "100", freq: "10", volts: "12", area: "0.5", Xs: "1", chars: "4" };
  if (known[f.name]) return known[f.name]!;
  if (f.equation?.min) return String(f.equation.min);
  return "0.1";
}

/** Unknown or commercial screening is the honest default; the handbook lists it last. */
function startLevel(f: Mtbf217Factor): string {
  const o = optionsOf(f);
  const known: Record<string, string> = { piLC: "Gull wing", alphaS: "FR-4 multilayer board", CR: "Industrial", piMFG: "Non-QML or non-QPL" };
  return known[f.name] ?? (f.name === "piQ" ? o[o.length - 1]! : o[0]!);
}

export function emptyLine(over: Partial<MtbfLine> = {}): MtbfLine {
  return {
    ref: "", qty: "1", mpn: "", description: "", value: "", package: "",
    method: "unclassified", type: "", quality: "", family: "", levels: {}, values: {},
    fit: "", source: "", estimated: false, why: "",
    ...over,
  };
}

/** The line worked by part stress with a family's starting inputs. */
export function asStress(line: MtbfLine, family: string): MtbfLine {
  const out: MtbfLine = { ...line, method: "stress", family, levels: {}, values: {}, why: "" };
  for (const f of mtbf217Family(family)!.factors) {
    if (f.name === "piE") continue;
    if (optionsOf(f).length) out.levels[f.name] = startLevel(f);
    if (f.input) out.values[f.name] = startValue(f);
  }
  // A capacitor's size is in the BOM; the handbook wants it in microfarads.
  const uf = family.startsWith("capacitor-") ? capacitanceUf(`${line.value} ${line.description}`) : null;
  if (uf !== null && "piC" in out.values) out.values.piC = String(uf);
  return out;
}

export function asCount(line: MtbfLine, type: string): MtbfLine {
  const t = mtbf217CountType(type)!;
  const quality = t.qualities.includes(line.quality) ? line.quality : t.defaultQuality;
  return { ...line, method: "count", type, quality, why: "" };
}

export function linesFromBom(bom: BomLine[]): MtbfLine[] {
  return bom.map((b) => {
    const line = emptyLine({ ref: b.ref, qty: String(b.qty), mpn: b.mpn, description: b.description, value: b.value, package: b.package });
    const guess = guessPartType(b);
    if (b.dnp || b.qty === 0) return { ...line, method: "excluded", why: b.dnp ? "dnp" : "qty-zero", type: guess.type };
    if (guess.type === "") return { ...line, why: (guess as { why: BomUnknown }).why };
    return { ...asCount(line, guess.type), estimated: true };
  });
}

export type MtbfLineResult =
  | { state: "counted"; qty: number; each: number; total: number; factors: { name: string; value: number }[] }
  | { state: "left-out" }
  | { state: "error"; error: string };

export const QTY_ERROR = "Quantity must be a whole number of at least 1";

export function mtbfLine(line: MtbfLine, environment: string): MtbfLineResult {
  if (line.method === "unclassified" || line.method === "excluded") return { state: "left-out" };
  let each: number;
  let factors: { name: string; value: number }[];
  if (line.method === "count") {
    const r = mtbf217Count(line.type, environment, line.quality);
    if (!r.ok) return { state: "error", error: r.error };
    each = r.fpmh;
    factors = [{ name: "λg", value: r.lambdaG }, { name: "πQ", value: r.piQ }];
  } else if (line.method === "stress") {
    const values = Object.fromEntries(Object.entries(line.values).map(([k, v]) => [k, v.trim() === "" ? NaN : Number(v)]));
    const r = mtbf217Part({ family: line.family, levels: { ...line.levels, piE: environment }, values });
    if (!r.ok) return { state: "error", error: r.error };
    each = r.fpmh;
    factors = r.factors;
  } else {
    const fit = line.fit.trim() === "" ? NaN : Number(line.fit);
    if (!Number.isFinite(fit) || fit < 0) return { state: "error", error: "Failure rate in FIT must be a number of 0 or more" };
    each = fit / 1000;
    factors = [{ name: "FIT", value: fit }];
  }
  const qty = /^\d+$/.test(line.qty.trim()) ? Number(line.qty) : 0;
  if (qty < 1) return { state: "error", error: QTY_ERROR };
  return { state: "counted", qty, each, total: each * qty, factors };
}

export interface MtbfSummary {
  results: MtbfLineResult[];
  /** Lines that must be fixed before there is a total. */
  errors: number;
  /** Sum of the counted lines, FPMH. */
  fpmh: number;
  /** Hours; null while a line has an error or nothing is counted. */
  mtbf: number | null;
  counted: { lines: number; parts: number };
  unclassified: { lines: number; parts: number };
  excluded: { lines: number; parts: number };
  estimated: number;
  methods: Record<"count" | "stress" | "given", number>;
  /** Indexes of the counted lines with the largest share, at most ten. */
  top: number[];
}

export function mtbfSummary(lines: MtbfLine[], environment: string): MtbfSummary {
  const s: MtbfSummary = {
    results: lines.map((l) => mtbfLine(l, environment)),
    errors: 0, fpmh: 0, mtbf: null,
    counted: { lines: 0, parts: 0 }, unclassified: { lines: 0, parts: 0 }, excluded: { lines: 0, parts: 0 },
    estimated: 0, methods: { count: 0, stress: 0, given: 0 }, top: [],
  };
  lines.forEach((l, i) => {
    const r = s.results[i]!;
    if (r.state === "error") s.errors++;
    else if (r.state === "counted") {
      s.fpmh += r.total;
      s.counted.lines++;
      s.counted.parts += r.qty;
      if (l.estimated) s.estimated++;
      s.methods[l.method as "count" | "stress" | "given"]++;
      s.top.push(i);
    } else {
      const to = l.method === "excluded" ? s.excluded : s.unclassified;
      to.lines++;
      to.parts += Math.max(0, Math.trunc(Number(l.qty)) || 0);
    }
  });
  s.mtbf = s.errors === 0 && s.fpmh > 0 ? 1e6 / s.fpmh : null;
  const total = (i: number) => (s.results[i] as { total: number }).total;
  s.top = s.top.sort((a, b) => total(b) - total(a)).slice(0, 10);
  return s;
}

export const formatRate = (v: number) => (v === 0 ? "0" : v >= 1e-3 && v < 1e7 ? String(Number(v.toPrecision(4))) : v.toExponential(3));
export const formatHours = (v: number) => Math.round(v).toLocaleString("en-US");

/** What the line is, in handbook words. */
export function mtbfPartName(line: MtbfLine): string {
  if (line.method === "stress") return mtbf217Family(line.family)?.name ?? line.family;
  if (line.method === "count") return mtbf217CountType(line.type)?.name ?? line.type;
  return line.description || line.value || line.mpn;
}

/** Where in the handbook the line's rate comes from. */
export function mtbfSource(line: MtbfLine): string {
  if (line.method === "stress") return mtbf217Family(line.family)?.source ?? "";
  if (line.method === "count") return `MIL-HDBK-217F Notice 2, Appendix A, p. ${mtbf217CountType(line.type)?.page ?? "?"}`;
  return line.method === "given" ? line.source : "";
}

export function mtbfCsv(lines: MtbfLine[], environment: string): string {
  const s = mtbfSummary(lines, environment);
  const rows = [["Reference", "Quantity", "Manufacturer part number", "Description", "Value", "Package", "Method", "Part type", "Source", "Inputs", "Factors", "Each (FPMH)", "Line (FPMH)"].map(csvCell).join(",")];
  lines.forEach((l, i) => {
    const r = s.results[i]!;
    const inputs = l.method === "stress" ? [...Object.entries(l.levels), ...Object.entries(l.values)].map(([k, v]) => `${k}: ${v}`).join("; ") : l.method === "count" ? `quality: ${l.quality}` : "";
    const method = l.method === "count" ? "parts count" : l.method === "stress" ? "part stress" : l.method === "given" ? "given rate" : l.method === "excluded" ? "not fitted or excluded" : "unclassified, not in total";
    rows.push([
      csvCell(l.ref), csvCell(l.qty), csvCell(l.mpn), csvCell(l.description), csvCell(l.value), csvCell(l.package),
      csvCell(method), csvCell(l.method === "count" || l.method === "stress" ? mtbfPartName(l) + (l.estimated ? " (estimated)" : "") : ""), csvCell(mtbfSource(l)), csvCell(inputs),
      csvCell(r.state === "counted" ? r.factors.map((x) => `${x.name}=${formatRate(x.value)}`).join(" ") : ""),
      r.state === "counted" ? String(r.each) : "", r.state === "counted" ? String(r.total) : "",
    ].join(","));
  });
  rows.push([csvCell("TOTAL"), "", "", "", "", "", "", "", csvCell(`Environment: ${environment}`), csvCell(`MTBF ${s.mtbf ? formatHours(s.mtbf) : "-"} h`), csvCell(`${s.unclassified.lines} unclassified lines not included`), "", String(s.fpmh)].join(","));
  return "\uFEFF" + rows.join("\r\n") + "\r\n";
}

export interface MtbfProject {
  title: string;
  environment: string;
  lines: MtbfLine[];
}

const FORMAT = "testbench-mtbf-project";

export function saveMtbfProject(p: MtbfProject): string {
  return JSON.stringify({ format: FORMAT, version: 1, title: p.title, environment: p.environment, lines: p.lines }, null, 1) + "\n";
}

/** Reads a saved project, checking every field; throws with a reason. */
export function loadMtbfProject(text: string): MtbfProject {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("This is not a JSON file");
  }
  const d = data as { format?: unknown; version?: unknown; title?: unknown; environment?: unknown; lines?: unknown };
  if (d?.format !== FORMAT || d.version !== 1) throw new Error("This is not an MTBF project of this calculator");
  if (typeof d.environment !== "string" || !MTBF217_ENVIRONMENTS.includes(d.environment)) throw new Error("The project names an unknown environment");
  if (!Array.isArray(d.lines) || d.lines.length > 50_000) throw new Error("The project has no parts list");
  const strings = (o: unknown): Record<string, string> =>
    o && typeof o === "object" ? Object.fromEntries(Object.entries(o).filter((e): e is [string, string] => typeof e[1] === "string" && e[0] !== "__proto__")) : {};
  const lines = d.lines.map((raw, i) => {
    const l = (raw ?? {}) as Record<string, unknown>;
    const line = emptyLine();
    for (const key of ["ref", "qty", "mpn", "description", "value", "package", "type", "quality", "family", "fit", "source", "why"] as const) {
      if (typeof l[key] === "string") (line as unknown as Record<string, string>)[key] = l[key] as string;
    }
    if (!MTBF_METHODS.includes(l.method as MtbfMethod)) throw new Error(`Line ${i + 1}: unknown method`);
    line.method = l.method as MtbfMethod;
    if (!REASONS.includes(line.why)) line.why = "";
    line.levels = strings(l.levels);
    line.values = strings(l.values);
    line.estimated = l.estimated === true;
    if (line.method === "count" && !mtbf217CountType(line.type)) throw new Error(`Line ${i + 1}: unknown part type`);
    if (line.method === "stress" && !mtbf217Family(line.family)) throw new Error(`Line ${i + 1}: unknown part family`);
    return line;
  });
  return { title: typeof d.title === "string" ? d.title : "", environment: d.environment, lines };
}
