// Number, date and time formats (number:*-style) of the OpenDocument reader. Pure TS, no DOM.

import type { Node } from "./odfxml";

type Field = "year" | "month" | "day" | "day-of-week" | "hours" | "minutes" | "seconds" | "am-pm" | "era" | "quarter" | "week-of-year";

type Part =
  | { type: "text"; text: string }
  | { type: "number"; decimals: number; least: number; digits: number; group: boolean; factor: number; replacement: string | undefined; general: boolean; inside: [number, string][] }
  | { type: "scientific"; decimals: number; exponent: number }
  | { type: "fraction"; digits: number; numerator: number; denominator: number; fixed: number }
  | { type: "content" }
  | { type: "boolean" }
  | { type: "field"; name: Field; long: boolean; textual: boolean; decimals: number };

export type FormatKind = "number" | "currency" | "percentage" | "date" | "time" | "text" | "boolean";

const KINDS: Record<string, FormatKind> = {
  "number:number-style": "number", "number:currency-style": "currency", "number:percentage-style": "percentage",
  "number:date-style": "date", "number:time-style": "time", "number:text-style": "text", "number:boolean-style": "boolean",
};
const FIELDS = new Set(["year", "month", "day", "day-of-week", "hours", "minutes", "seconds", "am-pm", "era", "quarter", "week-of-year"]);

const int = (s: string | undefined): number | null => (s !== undefined && /^[+-]?\d{1,9}$/.test(s) ? Number(s) : null);
const between = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));

/** A number as XML writes it, or null. */
export function decimal(s: string | undefined | null): number | null {
  if (s == null || !/^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

/** Rounds the decimal digits a person would see, half away from zero, the way spreadsheets do. */
export function fixed(v: number, places: number): string {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? "NaN" : v < 0 ? "-Inf" : "Inf";
  // 15 digits are what a spreadsheet shows: 1.005 is 1.005 here, not 1.00499999999999989.
  const [m, x] = Math.abs(v).toExponential(14).split("e") as [string, string];
  let whole = Number(x) + 1;
  let keep = whole + places;
  let d = Array.from(m.replace(".", ""), Number);
  if (keep < 0) {
    d = [0];
    whole = 1 - places;
  } else {
    if (keep < d.length) {
      const up = d[keep]! >= 5;
      d.length = keep;
      if (up) {
        let i = keep - 1;
        while (i >= 0 && d[i] === 9) d[i--] = 0;
        if (i >= 0) d[i]!++;
        else {
          d.unshift(1);
          whole++;
          keep++;
        }
      }
    }
    while (d.length < keep) d.push(0);
  }
  let digits = d.join("");
  if (whole <= 0) {
    digits = "0".repeat(1 - whole) + digits;
    whole = 1;
  }
  const r = places > 0 ? `${digits.slice(0, whole)}.${digits.slice(whole, whole + places)}` : digits.slice(0, whole);
  return (v < 0 && /[1-9]/.test(r) ? "-" : "") + r;
}

/** The general format: up to `places` decimals, no trailing zeros. */
export function general(v: number, places = 10): string {
  if (!Number.isFinite(v)) return fixed(v, 0);
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e15 || a < 1e-9) {
    const [m, x] = v.toExponential(5).split("e") as [string, string];
    return `${m.replace(/\.?0+$/, "")}E${x[0]}${x.slice(1).padStart(2, "0")}`;
  }
  const s = fixed(v, places);
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

const grouped = (s: string, separator: string): string => s.replace(/\B(?=(\d{3})+(?!\d))/g, separator.replace(/\$/g, "$$$$"));

const point = (s: string, l: Locale): string => s.replace(".", l.decimal);

export class NumberFormat {
  readonly parts: Part[] = [];
  private readonly maps: [string, string][] = [];
  private readonly language: string;
  private readonly country: string;
  private readonly truncates: boolean;

  private constructor(readonly kind: FormatKind, n: Node) {
    this.language = n.get("number:language") ?? "";
    this.country = n.get("number:country") ?? "";
    this.truncates = n.get("number:truncate-on-overflow") !== "false";
    const i = (e: Node, a: string, otherwise: number) => between(int(e.get(a)) ?? otherwise, 0, 30);
    for (const e of n.children) {
      if (this.parts.length > 200) break;
      switch (e.name) {
        case "style:map": {
          const c = e.get("style:condition"), s = e.get("style:apply-style-name");
          if (c !== undefined && s !== undefined) this.maps.push([c, s]);
          break;
        }
        case "number:text": case "number:currency-symbol": case "loext:text":
          this.parts.push({ type: "text", text: e.words });
          break;
        case "number:number": {
          const places = int(e.get("number:decimal-places"));
          const replacement = e.get("number:decimal-replacement");
          const least = int(e.get("number:min-decimal-places") ?? e.get("loext:min-decimal-places")) ?? (replacement === "" ? 0 : places ?? 0);
          const inside: [number, string][] = [];
          for (const t of e.all("number:embedded-text")) {
            const at = int(t.get("number:position"));
            if (at !== null) inside.push([at, t.words]);
          }
          this.parts.push({
            type: "number", decimals: between(places ?? 0, 0, 30), least: between(least, 0, 30), digits: i(e, "number:min-integer-digits", 0),
            group: e.get("number:grouping") === "true", factor: decimal(e.get("number:display-factor")) || 1, replacement, general: places === null, inside,
          });
          break;
        }
        case "number:scientific-number":
          this.parts.push({ type: "scientific", decimals: i(e, "number:decimal-places", 0), exponent: i(e, "number:min-exponent-digits", 2) });
          break;
        case "number:fraction":
          this.parts.push({
            type: "fraction", digits: i(e, "number:min-integer-digits", 0), numerator: i(e, "number:min-numerator-digits", 1),
            denominator: i(e, "number:min-denominator-digits", 1), fixed: int(e.get("number:denominator-value")) ?? 0,
          });
          break;
        case "number:text-content": this.parts.push({ type: "content" }); break;
        case "number:boolean": this.parts.push({ type: "boolean" }); break;
        default: {
          const name = e.name.slice(7);
          if (e.name.startsWith("number:") && FIELDS.has(name)) {
            this.parts.push({ type: "field", name: name as Field, long: e.get("number:style") === "long", textual: e.get("number:textual") === "true", decimals: i(e, "number:decimal-places", 0) });
          }
        }
      }
    }
  }

  static from(n: Node): NumberFormat | null {
    const kind = KINDS[n.name];
    return kind ? new NumberFormat(kind, n) : null;
  }

  /** `other` finds the style a condition points to. */
  text(v: number, locale: Locale, other: (name: string) => NumberFormat | null, depth = 0): string {
    if (depth < 3) {
      for (const [c, name] of this.maps) {
        const m = /^value\(\)\s*(>=|<=|<>|!=|<|>|=)\s*(.+)$/.exec(c);
        const f = m && other(name);
        const x = m && decimal(m[2]);
        if (!m || !f || x === null) continue;
        const op = m[1]!;
        const hit = op === ">=" ? v >= x : op === ">" ? v > x : op === "<=" ? v <= x : op === "<" ? v < x : op === "=" ? v === x : v !== x;
        // The style for negative numbers brings its own minus sign, or none on purpose.
        if (hit) return f.text((x === 0 && op.startsWith("<")) || (v < 0 && f.kind !== "date" && f.kind !== "time") ? Math.abs(v) : v, locale, other, depth + 1);
      }
    }
    const l = this.language === "" ? locale : Locale.of(this.language, this.country);
    if (this.kind === "date" || this.kind === "time") return this.moment(v, l);
    // A style with a branch for zero and above is the one for negative numbers, and brings its own sign.
    const ownSign = this.maps.some(([c]) => c.startsWith("value()>"));
    let out = "";
    let minus = v < 0 && !ownSign;
    let shown = false;
    for (const p of this.parts) {
      switch (p.type) {
        case "text": out += p.text; break;
        case "content": out += point(general(v), l); break;
        case "boolean": out += v !== 0 ? l.yes : l.no; break;
        case "number": {
          shown = true;
          const x = (Math.abs(v) * (this.kind === "percentage" ? 100 : 1)) / p.factor;
          let s = p.general ? general(x) : fixed(x, p.decimals);
          if (s.includes("E")) {
            out += point(s, l);
            break;
          }
          if (!p.general && p.decimals > p.least && s.includes(".")) {
            const dot = s.indexOf(".");
            let end = s.length;
            while (end - dot - 1 > p.least && s[end - 1] === "0") end--;
            s = s.slice(0, end === dot + 1 ? dot : end);
          }
          let [w, rest] = s.split(".") as [string, string?];
          if (p.digits === 0 && w === "0" && !p.general) w = "";
          w = w.padStart(p.digits, "0");
          if (p.replacement && rest && /^0*$/.test(rest)) rest = p.replacement;
          if (!/[1-9]/.test(s)) minus = false;
          if (p.group) w = grouped(w, l.group);
          for (const [at, t] of [...p.inside].sort((a, b) => a[0] - b[0])) if (at > 0 && at <= w.length) w = w.slice(0, w.length - at) + t + w.slice(w.length - at);
          out += w + (rest ? l.decimal + rest : "") + p.inside.filter(([at]) => at <= 0).map(([, t]) => t).join("");
          break;
        }
        case "scientific": {
          shown = true;
          const [m, x] = Math.abs(v).toExponential(p.decimals).split("e") as [string, string?];
          out += x === undefined ? m : `${point(m, l)}E${x[0]}${x.slice(1).padStart(p.exponent, "0")}`;
          break;
        }
        case "fraction": {
          shown = true;
          out += fraction(Math.abs(v), p.digits, p.numerator, p.denominator, p.fixed);
          break;
        }
      }
    }
    if (this.parts.length === 0) return this.kind === "text" ? point(general(v), l) : "";
    return minus && (shown || depth === 0) ? `-${out}` : out;
  }

  /** `value` in days since 1899-12-30, the zero of spreadsheets. */
  private moment(value: number, l: Locale): string {
    if (!(Math.abs(value) < 4_000_000)) return general(value);
    let places = 0;
    let half = false;
    let hasSeconds = false;
    for (const p of this.parts) {
      if (p.type !== "field") continue;
      if (p.name === "seconds") {
        places = p.decimals;
        hasSeconds = true;
      }
      if (p.name === "am-pm") half = true;
    }
    const unit = 10 ** Math.min(6, places);
    const exact = value * 86400;
    // Round to what is shown, but never up to the next minute when only minutes are shown.
    const total = hasSeconds ? Math.round(exact * unit) / unit : Math.floor(exact + 1e-6) + (exact % 1 > 0.9995 ? 1 : 0);
    const negative = this.kind === "time" && total < 0;
    const t = negative ? -total : total;
    const day = Math.floor(t / 86400);
    const seconds = t - day * 86400;
    const [y, m, d] = civilDate(day - 25569);
    const week = ((((day % 7) + 7) % 7) + 6) % 7; // 0 = Sunday: 1899-12-30 was a Saturday
    const h = Math.floor(seconds / 3600);
    const mi = Math.floor(seconds / 60) % 60;
    const s = seconds - (h * 3600 + mi * 60);
    const hours = this.truncates ? h : h + day * 24;
    const two = (v: number, long: boolean) => (long && v < 10 ? `0${v}` : `${v}`);
    let out = negative ? "-" : "";
    let first = true;
    for (const p of this.parts) {
      if (p.type === "text") out += p.text;
      if (p.type !== "field") continue;
      switch (p.name) {
        case "year": out += p.long ? (y < 0 ? "-" : "") + String(Math.abs(y)).padStart(4, "0") : String(((y % 100) + 100) % 100).padStart(2, "0"); break;
        case "month": out += p.textual ? (p.long ? l.months : l.shortMonths)[m - 1] : two(m, p.long); break;
        case "day": out += two(d, p.long); break;
        case "day-of-week": out += (p.long ? l.days : l.shortDays)[week]; break;
        case "quarter": { const q = Math.floor((m + 2) / 3); out += p.long ? l.quarter(q) : `Q${q}`; break; }
        case "week-of-year": out += isoWeek(day - 25569); break;
        case "hours": out += two(half ? hours % 12 || 12 : hours, p.long); break;
        case "minutes": out += two(!this.truncates && first ? hours * 60 + mi : mi, p.long); break;
        case "seconds": {
          const x = !this.truncates && first ? s + h * 3600 + mi * 60 : s;
          const n = Math.floor(x + 1e-7);
          out += two(n, p.long);
          if (p.decimals > 0) out += l.decimal + fixed(Math.max(0, x - n), p.decimals).slice(-p.decimals);
          break;
        }
        case "am-pm": out += h < 12 ? l.am : l.pm; break;
      }
      if (p.name === "hours" || p.name === "minutes" || p.name === "seconds") first = false;
    }
    return out;
  }
}

function fraction(a: number, digits: number, numerator: number, denominator: number, fixedTo: number): string {
  const n = Math.floor(a);
  const f = a - n;
  let p = 0, q = 1;
  if (fixedTo > 0) {
    p = Math.round(f * fixedTo);
    q = fixedTo;
  } else {
    let e = Infinity;
    for (let i = 1; i < 10 ** between(denominator, 1, 3); i++) {
      const k = Math.round(f * i), x = Math.abs(f - k / i);
      if (x < e - 1e-12) [e, p, q] = [x, k, i];
    }
  }
  if (p === q) return fixed(n + 1, 0);
  const w = n > 0 || digits > 0 ? fixed(n, 0) : "";
  if (p === 0) return w || "0";
  return `${w && `${w} `}${String(p).padStart(numerator)}/${q}`;
}

// The calendar, in days since 1970-01-01

export function civilDate(days: number): [number, number, number] {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const m = mp < 10 ? mp + 3 : mp - 9;
  return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, doy - Math.floor((153 * mp + 2) / 5) + 1];
}

export function civilDays(year: number, m: number, d: number): number {
  const y = m <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + Math.floor((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5) + d - 1 - 719468;
}

export function isoWeek(day: number): number {
  const thursday = day - ((((day + 3) % 7) + 7) % 7) + 3;
  return Math.floor((thursday - civilDays(civilDate(thursday)[0], 1, 1)) / 7) + 1;
}

/** "2024-03-01" or "2024-03-01T12:30:00.5" to spreadsheet days. */
export function serialOf(s: string): number | null {
  const m = /^(-?)(\d{1,5})-(\d{1,2})-(\d{1,2})(?:T(\d{1,2})(?::(\d{1,2})(?::(\d{1,2}(?:[.,]\d*)?))?)?.*)?$/.exec(s.trim());
  if (!m) return null;
  const month = Number(m[3]), day = Number(m[4]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let v = civilDays(m[1] ? -Number(m[2]) : Number(m[2]), month, day) + 25569;
  v += (Number(m[5] ?? 0) * 3600) / 86400 + (Number(m[6] ?? 0) * 60) / 86400 + Number((m[7] ?? "0").replace(",", ".")) / 86400;
  return v;
}

/** "PT13H05M00S" to days. */
export function durationOf(s: string): number | null {
  const m = /^\s*(-?)P(?:(\d+(?:[.,]\d*)?)Y)?(?:(\d+(?:[.,]\d*)?)M)?(?:(\d+(?:[.,]\d*)?)D)?(?:T(?:(\d+(?:[.,]\d*)?)H)?(?:(\d+(?:[.,]\d*)?)M)?(?:(\d+(?:[.,]\d*)?)S)?)?\s*$/.exec(s);
  if (!m) return null;
  const n = (i: number) => Number((m[i] ?? "0").replace(",", "."));
  const v = n(2) * 31_536_000 + n(3) * 2_592_000 + n(4) * 86400 + n(5) * 3600 + n(6) * 60 + n(7);
  return (m[1] ? -v : v) / 86400;
}

const YES_NO: Record<string, [string, string]> = {
  de: ["WAHR", "FALSCH"], fr: ["VRAI", "FAUX"], it: ["VERO", "FALSO"], es: ["VERDADERO", "FALSO"], nl: ["WAAR", "ONWAAR"], pt: ["VERDADEIRO", "FALSO"],
};

/** Separators and names of one language. The browser knows them. */
export class Locale {
  private static readonly known = new Map<string, Locale>();

  static of(language: string, country = ""): Locale {
    let id = country === "" || country === "none" ? language : `${language}-${country}`;
    if (language === "none" || language === "zxx" || language === "") id = "en-US";
    let l = Locale.known.get(id);
    if (!l) {
      if (Locale.known.size > 200) Locale.known.clear(); // names from a damaged file
      l = new Locale(id);
      Locale.known.set(id, l);
    }
    return l;
  }

  readonly decimal: string;
  readonly group: string;
  readonly yes: string;
  readonly no: string;
  readonly am: string;
  readonly pm: string;
  private readonly tag: string;
  private names: { months: string[]; shortMonths: string[]; days: string[]; shortDays: string[] } | null = null;

  private constructor(id: string) {
    let tag = "en-US";
    try {
      tag = Intl.getCanonicalLocales(id)[0] ?? tag;
    } catch {
      // not the name of a language
    }
    this.tag = tag;
    const parts = new Intl.NumberFormat(tag, { numberingSystem: "latn", useGrouping: true }).formatToParts(-1234567.8);
    const of = (type: string, otherwise: string) => parts.find((p) => p.type === type)?.value ?? otherwise;
    this.decimal = of("decimal", ".");
    this.group = of("group", ",").replace(/ /g, " ");
    [this.yes, this.no] = YES_NO[tag.slice(0, 2)] ?? ["TRUE", "FALSE"];
    const half = (h: number) => new Intl.DateTimeFormat(tag, { hour: "numeric", hour12: true, timeZone: "UTC" }).formatToParts(Date.UTC(2024, 0, 1, h)).find((p) => p.type === "dayPeriod")?.value;
    this.am = half(3) ?? "AM";
    this.pm = half(15) ?? "PM";
  }

  private get words() {
    if (this.names) return this.names;
    const list = (n: number, options: Intl.DateTimeFormatOptions, date: (i: number) => number) => {
      const f = new Intl.DateTimeFormat(this.tag, { ...options, timeZone: "UTC", calendar: "gregory" });
      return Array.from({ length: n }, (_, i) => f.format(date(i)));
    };
    const month = (i: number) => Date.UTC(2024, i, 15), day = (i: number) => Date.UTC(2024, 8, 1 + i); // a Sunday
    return (this.names = {
      months: list(12, { month: "long" }, month), shortMonths: list(12, { month: "short" }, month),
      days: list(7, { weekday: "long" }, day), shortDays: list(7, { weekday: "short" }, day),
    });
  }

  get months(): string[] { return this.words.months; }
  get shortMonths(): string[] { return this.words.shortMonths; }
  get days(): string[] { return this.words.days; }
  get shortDays(): string[] { return this.words.shortDays; }

  quarter(q: number): string {
    if (this.tag.startsWith("de")) return `${q}. Quartal`;
    if (this.tag.startsWith("fr")) return `${q}${q === 1 ? "er" : "e"} trimestre`;
    return `${["1st", "2nd", "3rd", "4th"][q - 1]} quarter`;
  }
}
