// The styles of an OpenDocument file, with inheritance worked out, and their CSS. Pure TS, no DOM.
//
// Every value that reaches the CSS is taken apart and written anew: lengths,
// colours and words from a list. Nothing of a file is copied into it as it is.

import { general, Locale, NumberFormat } from "./odfnumber";
import type { Node } from "./odfxml";

/** Automatic styles of content.xml and of styles.xml may share names, so every lookup says where it comes from. */
export type Scope = 0 | 1;
export const CONTENT: Scope = 0;
export const SHARED: Scope = 1;

export type Values = Record<string, string | undefined>;
const GROUPS = ["text", "paragraph", "table", "table-column", "table-row", "table-cell", "section", "graphic", "drawing-page", "chart"] as const;
type Group = (typeof GROUPS)[number];
export type Properties = Partial<Record<Group, Values>>;
const GROUP_OF = new Map<string, Group>(GROUPS.map((g) => [`style:${g}-properties`, g]));
/** Without a prototype: the names come from the file. */
const values = (): Values => Object.create(null) as Values;
export const NO_VALUES: Values = Object.freeze(values());

export class Style {
  readonly family: string;
  readonly parent: string | undefined;
  readonly own: Properties = {};

  constructor(readonly node: Node) {
    this.family = node.get("style:family") ?? "";
    this.parent = node.get("style:parent-style-name");
    for (const c of node.children) {
      const g = GROUP_OF.get(c.name);
      if (!g) continue;
      const v = (this.own[g] ??= values());
      for (let i = 0; i < c.attributes.length; i += 2) v[c.attributes[i]!] ??= c.attributes[i + 1]!;
    }
  }
}

const whole = (s: string | undefined): number | null => (s !== undefined && /^-?\d{1,9}$/.test(s) ? Number(s) : null);

/** Word documents come with characters of the Symbol and Wingdings fonts, which other devices do not have. */
const SYMBOLS: Record<number, string> = {
  0xa7: "▪", 0x6e: "▪", 0xd8: "➢", 0xfc: "✓", 0x6f: "☐", 0xa8: "☐", 0x71: "☐", 0x2d: "−", 0xe0: "→", 0xe8: "→", 0x76: "❖", 0x46: "☞", 0xfe: "☒", 0x78: "☒",
};
export const symbols = (s: string): string => s.replace(/[-]/g, (c) => SYMBOLS[c.charCodeAt(0) & 255] ?? "•");

export interface ListLevel {
  number: boolean;
  format: string;
  prefix: string;
  suffix: string;
  pattern: string | undefined;
  levels: number;
  start: number;
  bullet: string;
  left: string;
  width: string;
  /** How far the label stands out to the left of the text, or "". */
  hang: string;
  /** Colour and size of the label. */
  css: string;
  sync: boolean;
}

export const NO_LEVEL: ListLevel = { number: false, format: "", prefix: "", suffix: "", pattern: undefined, levels: 1, start: 1, bullet: "•", left: "", width: "", hang: "", css: "", sync: false };

export class ListStyle {
  readonly levels: (ListLevel | undefined)[] = new Array<ListLevel | undefined>(10).fill(undefined);

  constructor(n: Node) {
    for (const e of n.children) {
      const l = whole(e.get("text:level"));
      if (l === null || l < 1 || l > 10) continue;
      const p = e.child("style:list-level-properties");
      const a = p?.child("style:list-level-label-alignment");
      const t = e.child("style:text-properties");
      const paint = t?.get("style:use-window-font-color") === "true" ? null : color(t?.get("fo:color")), size = lengthOf(t?.get("fo:font-size"));
      const width = (a ? "" : p?.get("text:min-label-width")) ?? "", indent = a?.get("fo:text-indent") ?? "";
      this.levels[l - 1] = {
        number: e.name === "text:list-level-style-number" || e.name === "text:outline-level-style",
        format: e.get("style:num-format") ?? "", prefix: e.get("style:num-prefix") ?? "", suffix: e.get("style:num-suffix") ?? "",
        pattern: e.get("loext:num-list-format") ?? e.get("style:num-list-format"),
        levels: Math.max(1, whole(e.get("text:display-levels")) ?? 1), start: whole(e.get("text:start-value")) ?? 1,
        bullet: (e.name === "text:list-level-style-bullet" && e.get("text:bullet-char")) || "•",
        left: (a ? a.get("fo:margin-left") : p?.get("text:space-before")) ?? "", width, hang: a ? (indent.startsWith("-") ? css(indent.slice(1)) ?? "" : "") : css(width) ?? "",
        css: (paint && paint !== "transparent" ? `color:${paint};` : "") + (size?.[1] === "%" && size[0] >= 10 && size[0] <= 400 ? `font-size:${general(size[0], 1)}%;` : ""),
        sync: e.get("style:num-letter-sync") === "true",
      };
    }
  }

  /** The label of a paragraph at `level` (0 = outermost). */
  label(level: number, counters: readonly (number | null)[]): string {
    const l = this.levels[level];
    if (!l) return "";
    if (!l.number) return symbols(l.bullet).slice(0, 20);
    const value = (i: number) => {
      const s = this.levels[i];
      return s?.number ? listNumber(counters[i] ?? s.start, s.format, s.sync) : "";
    };
    if (l.pattern !== undefined) {
      if (l.format === "" && !l.pattern.includes("%")) return l.pattern;
      return l.pattern.slice(0, 200).replace(/%(\d{1,2})%/g, (all, k: string) => {
        const i = Number(k) - 1;
        return i < 0 || i > level ? all : i === level && l.format === "" ? "" : value(i);
      });
    }
    if (l.format === "") return l.prefix + l.suffix;
    const n: string[] = [];
    for (let i = Math.max(0, level - l.levels + 1); i <= level; i++) n.push(value(i));
    return l.prefix + n.filter((s) => s !== "").join(".") + l.suffix;
  }
}

const ROMAN: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];

export function listNumber(n: number, format: string, sync: boolean): string {
  if (format === "") return "";
  if (n <= 0 || n >= 100_000) return `${n}`;
  const letters = (base: number) => {
    if (sync) return String.fromCharCode(base + ((n - 1) % 26)).repeat(Math.min(200, Math.floor((n - 1) / 26) + 1));
    let s = "";
    for (let v = n; v > 0; v = Math.floor((v - 1) / 26)) s = String.fromCharCode(base + ((v - 1) % 26)) + s;
    return s;
  };
  const roman = () => {
    let v = n, s = "";
    for (const [a, t] of ROMAN) while (v >= a) [s, v] = [s + t, v - a];
    return s;
  };
  if (format === "a") return letters(97);
  if (format === "A") return letters(65);
  if (format === "i" || format === "I") return n >= 5000 ? `${n}` : format === "i" ? roman().toLowerCase() : roman();
  if (format.startsWith("0")) return `${n}`.padStart(/^\d{1,20}/.exec(format)![0].length, "0"); // "0001, 0002, 0003, ..."
  if (format.startsWith("①")) return n <= 20 ? String.fromCharCode(0x2460 + n - 1) : `${n}`;
  return `${n}`;
}

// CSS

const UNITS = new Set(["cm", "mm", "in", "pt", "pc", "px", "%", "em", "ex"]);

export function lengthOf(s: string | undefined): [number, string] | null {
  const m = s === undefined ? null : /^\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*([a-z%]*)\s*$/i.exec(s);
  if (!m) return null;
  const v = Number(m[1]);
  if (!(Math.abs(v) < 100_000)) return null;
  const u = m[2] === "inch" ? "in" : m[2]!;
  return [v, UNITS.has(u) ? u : ""];
}

export function css(s: string | undefined): string | null {
  const l = lengthOf(s);
  return l && (l[1] !== "" || l[0] === 0) ? general(l[0], 4) + l[1] : null;
}

const POINTS: Record<string, number> = { cm: 28.3465, mm: 2.83465, in: 72, pt: 1, pc: 12, px: 0.75 };

export function points(s: string | undefined): number | null {
  const l = lengthOf(s);
  const f = l && POINTS[l[1]];
  return l && f ? l[0] * f : null;
}

export function color(s: string | undefined): string | null {
  if (s === undefined) return null;
  return s === "transparent" ? s : /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : null;
}

/** Whether text in the automatic colour is white on this background. */
export function isDark(c: string | null): boolean {
  const v = c?.startsWith("#") ? parseInt(c.slice(1, 7), 16) : 0xffffff;
  return ((v >> 16) * 77 + ((v >> 8) & 255) * 151 + (v & 255) * 28) >> 8 <= 62;
}

function fontFamily(name: string, generic: string | undefined, pitch: string | undefined): string {
  const first = (name.split(",")[0] ?? "").replace(/^['"\s]+|['"\s]+$/g, "");
  const safe = first.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 60);
  const l = safe.toLowerCase();
  // Fonts of the same width that most devices have.
  const twin = /^(liberation serif|times|nimbus roman)/.test(l) ? "'Times New Roman','Liberation Serif',"
    : /^(liberation sans|arial|nimbus sans)/.test(l) || l === "helvetica" ? "Arial,'Liberation Sans',Helvetica,"
      : /^(liberation mono|courier)/.test(l) ? "'Courier New','Liberation Mono',"
        : l === "calibri" || l === "carlito" ? "Calibri,Carlito,'Helvetica Neue',"
          : l === "cambria" || l === "caladea" ? "Cambria,Caladea,Georgia," : "";
  const end = pitch === "fixed" || generic === "modern" ? "monospace"
    : generic === "roman" || (l.includes("serif") && !l.includes("sans")) || l.includes("times") || l === "cambria" || l === "georgia" || l.includes("garamond") ? "serif" : "sans-serif";
  return `${safe === "" ? "" : `'${safe}',`}${twin}${end}`;
}

const LINES = new Set(["solid", "dotted", "dashed", "double", "groove", "ridge", "inset", "outset"]);

export function border(s: string): string {
  if (s === "none" || s === "hidden") return "none";
  let width = "1px", line = "solid", paint = "#000000";
  for (const p of s.split(/\s+/).slice(0, 8)) {
    const c = color(p), w = points(p);
    if (c) paint = c;
    else if (w !== null) width = w < 1 ? "1px" : `${general(w, 2)}pt`;
    else if (LINES.has(p)) {
      line = p;
      if (p === "double") width = "3px";
    }
  }
  return `${width} ${line} ${paint}`;
}

function box(p: Values, margins: boolean): string {
  let o = "";
  for (const [k, name] of [["fo:border", "border"], ["fo:padding", "padding"], ["fo:margin", "margin"]] as const) {
    if (name === "margin" && !margins) continue;
    const value = (v: string | undefined) => (v === undefined ? null : name === "border" ? border(v) : css(v));
    const all = value(p[k]);
    if (all !== null) o += `${name}:${all};`;
    for (const e of ["left", "right", "top", "bottom"]) {
      const v = value(p[`${k}-${e}`]);
      if (v !== null) o += `${name}-${e}:${v};`;
    }
  }
  return o;
}

export function cellCss(p: Values): string {
  let o = box(p, false);
  const c = color(p["fo:background-color"]);
  if (c) o += `background-color:${c};`;
  const v = p["style:vertical-align"];
  if (v === "top" || v === "middle" || v === "bottom") o += `vertical-align:${v};`;
  return o;
}

const ALIGN = new Set(["left", "right", "center", "justify", "start", "end"]);

export const textAlign = (s: string | undefined): string => (s !== undefined && ALIGN.has(s) ? `text-align:${s};` : "");

export function paragraphCss(p: Values): string {
  let o = textAlign(p["fo:text-align"]) + box(p, true);
  const indent = css(p["fo:text-indent"]);
  if (indent !== null && p["style:auto-text-indent"] !== "true") o += `text-indent:${indent};`;
  const l = lengthOf(p["fo:line-height"]);
  if (l && l[1] === "%") {
    if (l[0] !== 100) o += `line-height:${general(l[0] * 0.0117, 3)};`;
  } else if (l && l[1] !== "") o += `line-height:${general(l[0], 3)}${l[1]};`;
  const c = color(p["fo:background-color"]);
  if (c) o += `background-color:${c};`;
  if (p["fo:break-before"] === "page") o += "break-before:page;";
  if (p["fo:break-after"] === "page") o += "break-after:page;";
  if (p["style:writing-mode"]?.startsWith("rl")) o += "direction:rtl;";
  return o;
}

export interface TabStop {
  at: number;
  kind: string;
}

export interface PageLook {
  width: string;
  height: string;
  /** top, right, bottom, left */
  margins: [string, string, string, string];
  node: Node | undefined;
}

export class Styles {
  private readonly named = new Map<string, Style>();
  private readonly automatic = [new Map<string, Style>(), new Map<string, Style>()] as const;
  private readonly defaults = new Map<string, Style>();
  private readonly lists = [new Map<string, ListStyle>(), new Map<string, ListStyle>()] as const;
  private readonly numbers = [new Map<string, NumberFormat>(), new Map<string, NumberFormat>()] as const;
  outline: ListStyle | null = null;
  /** Some text is drawn as an outline, so the other text has to say that it is not. */
  private contours = false;
  private readonly masters = new Map<string, Node>();
  private readonly layouts = new Map<string, Node>();
  readonly fills = new Map<string, Node>();
  private readonly fonts = new Map<string, string>();
  language = "";
  country = "";
  /** Of the document, or that of the reader when it names none. */
  locale: Locale;

  constructor(content: Node | undefined, shared: Node | undefined, reader: string) {
    for (const [n, scope] of [[shared, SHARED], [content, CONTENT]] as const) {
      if (!n) continue;
      for (const f of n.child("office:font-face-decls")?.children ?? []) {
        const k = f.get("style:name");
        if (k !== undefined) this.fonts.set(k, fontFamily(f.get("svg:font-family") ?? k, f.get("style:font-family-generic"), f.get("style:font-pitch")));
      }
      // A single-file document hands in the same node twice; its named styles count once.
      for (const s of n.child("office:styles")?.children ?? []) this.add(s, SHARED, true);
      for (const s of n.child("office:automatic-styles")?.children ?? []) this.add(s, scope, false);
      for (const m of n.child("office:master-styles")?.all("style:master-page") ?? []) {
        const k = m.get("style:name");
        if (k !== undefined && !this.masters.has(k)) this.masters.set(k, m);
      }
    }
    const t = this.defaults.get("paragraph")?.own.text ?? this.defaults.get("table-cell")?.own.text;
    this.language = t?.["fo:language"] ?? "";
    this.country = t?.["fo:country"] ?? "";
    if (this.language === "none" || this.language === "zxx") this.language = this.country = "";
    this.locale = this.language === "" ? Locale.of(reader) : Locale.of(this.language, this.country);
  }

  private add(n: Node, scope: Scope, named: boolean): void {
    const name = n.get("style:name");
    switch (n.name) {
      case "style:style": {
        const s = new Style(n);
        if (s.own.text?.["style:text-outline"] === "true") this.contours = true;
        (named ? this.named : this.automatic[scope]).set(`${s.family}|${name ?? ""}`, s);
        // Presentation styles carry their list style inside.
        const l = n.child("style:graphic-properties")?.child("text:list-style");
        if (l) this.lists[SHARED].set(`|${name ?? ""}`, new ListStyle(l));
        break;
      }
      case "style:default-style": {
        const s = new Style(n);
        this.defaults.set(s.family, s);
        break;
      }
      case "text:list-style": if (name !== undefined) this.lists[named ? SHARED : scope].set(name, new ListStyle(n)); break;
      case "text:outline-style": this.outline = new ListStyle(n); break;
      case "style:page-layout": if (name !== undefined) this.layouts.set(name, n); break;
      case "draw:gradient": case "draw:fill-image": case "draw:hatch": {
        const k = n.get("draw:name");
        if (k !== undefined) this.fills.set(k, n);
        break;
      }
      default: {
        const f = name === undefined ? null : NumberFormat.from(n);
        if (f) this.numbers[named ? SHARED : scope].set(name!, f);
      }
    }
  }

  style(scope: Scope, family: string, name: string): Style | undefined {
    const k = `${family}|${name}`;
    return this.automatic[scope].get(k) ?? this.named.get(k);
  }

  list(scope: Scope, name: string): ListStyle | undefined {
    return this.lists[scope].get(name) ?? this.lists[SHARED].get(name);
  }

  number(scope: Scope, name: string): NumberFormat | null {
    return this.numbers[scope].get(name) ?? this.numbers[SHARED].get(name) ?? null;
  }

  private chain(scope: Scope, family: string, name: string): Style[] {
    const out: Style[] = [];
    for (let s = this.style(scope, family, name); s && out.length < 40; s = s.parent === undefined ? undefined : this.named.get(`${family}|${s.parent}`)) out.push(s);
    return out;
  }

  /** The first value along the chain of parents. */
  inherited(scope: Scope, family: string, name: string, get: (s: Style) => string | undefined): string | undefined {
    for (const s of this.chain(scope, family, name)) {
      const v = get(s);
      if (v !== undefined) return v;
    }
    return undefined;
  }

  /** The name of the outline styles that a presentation style comes from, without its number. */
  outlineOf(scope: Scope, name: string): string | null {
    if (/outline1$/.test(name)) return name.slice(0, -1);
    const s = this.chain(scope, "presentation", name).find((x) => x.parent !== undefined && /outline1$/.test(x.parent));
    return s?.parent?.slice(0, -1) ?? null;
  }

  private readonly cache = new Map<string, Properties>();

  /** Everything that applies to a style. `base` adds the defaults of the family. */
  properties(scope: Scope, family: string, name: string, base: boolean): Properties {
    const k = `${scope}${base ? 1 : 0}${family}|${name}`;
    const known = this.cache.get(k);
    if (known) return known;
    const chain = this.chain(scope, family, name);
    const d = base ? this.defaults.get(family) : undefined;
    if (d) chain.push(d);
    const r: Properties = {};
    for (const x of chain.reverse()) for (const g of GROUPS) {
      const p = x.own[g];
      if (!p) continue;
      const to = (r[g] ??= values());
      for (const a in p) {
        const v = p[a]!;
        if (g === "text" && a === "fo:font-size" && v.endsWith("%")) {
          const old = lengthOf(to[a]), q = Number(v.slice(0, -1));
          if (old && Number.isFinite(q)) {
            to[a] = `${general(Math.round(old[0] * q) / 100)}${old[1]}`;
            continue;
          }
        }
        // A colour set closer to the text wins over "automatic" further up.
        if (g === "text" && a === "fo:color" && p["style:use-window-font-color"] === undefined) delete to["style:use-window-font-color"];
        // A new margin for all sides replaces the older ones for single sides.
        if (a === "fo:margin" || a === "fo:border" || a === "fo:padding") for (const e of ["-left", "-right", "-top", "-bottom"]) if (p[a + e] === undefined || to[a + e] !== p[a + e]) delete to[a + e];
        to[a] = v;
      }
      for (const a in p) to[a] ??= p[a];
    }
    this.cache.set(k, r);
    return r;
  }

  textCss(p: Values): string {
    let o = "";
    const c = color(p["fo:color"]);
    if (c && c !== "transparent" && p["style:use-window-font-color"] !== "true") o += `color:${c};`;
    const b = color(p["fo:background-color"]);
    if (b) o += `background-color:${b};${o === "" && isDark(b) ? "color:#ffffff;" : ""}`;
    const w = p["fo:font-weight"];
    if (w !== undefined) o += `font-weight:${w === "bold" || Number(w) >= 600 ? "bold" : "normal"};`;
    const i = p["fo:font-style"];
    if (i !== undefined) o += `font-style:${i === "normal" ? "normal" : "italic"};`;
    const s = css(p["fo:font-size"]);
    if (s !== null) o += s.endsWith("pt") ? `font-size:calc(${s}*var(--z,1));` : `font-size:${s};`;
    const f = p["style:font-name"], g = p["fo:font-family"];
    if (f !== undefined) o += `font-family:${this.fonts.get(f) ?? fontFamily(f, undefined, undefined)};`;
    else if (g !== undefined) o += `font-family:${fontFamily(g, p["style:font-family-generic"], p["style:font-pitch"])};`;
    const contour = this.contours ? p["style:text-outline"] : undefined;
    if (contour === "true") o += "-webkit-text-fill-color:#fff;-webkit-text-stroke:.02em currentcolor;";
    else if (contour !== undefined) o += "-webkit-text-fill-color:currentcolor;-webkit-text-stroke:0;";
    const lines: string[] = [];
    const drawn = (v: string | undefined) => v !== undefined && v !== "none";
    if (drawn(p["style:text-underline-style"] ?? p["style:text-underline"])) lines.push("underline");
    if (drawn(p["style:text-line-through-style"] ?? p["style:text-line-through-type"] ?? p["style:text-crossing-out"])) lines.push("line-through");
    if (drawn(p["style:text-overline-style"])) lines.push("overline");
    if (lines.length > 0) o += `text-decoration:${lines.join(" ")};`;
    const t = p["style:text-position"]?.trim().split(/\s+/);
    if (t?.[0]) {
      const n = parseFloat(t[0]) || 0;
      const at = t[0] === "super" || n > 0 ? "super" : t[0] === "sub" || n < 0 ? "sub" : "";
      if (at !== "") o += `vertical-align:${at};font-size:${css(t[1]) ?? "58%"};`;
    }
    if (p["fo:font-variant"] === "small-caps") o += "font-variant:small-caps;";
    const u = p["fo:text-transform"];
    if (u === "uppercase" || u === "lowercase" || u === "capitalize") o += `text-transform:${u};`;
    const k = css(p["fo:letter-spacing"]);
    if (k !== null) o += `letter-spacing:${k};`;
    if (p["text:display"] === "none") o += "display:none;";
    return o;
  }

  /** Tab stops of a paragraph style in points from its left edge. */
  tabs(scope: Scope, family: string, name: string): TabStop[] {
    const chain = this.chain(scope, family, name);
    const d = this.defaults.get(family);
    if (chain.length === 0 && d) chain.push(d);
    for (const s of chain) {
      const t = s.node.child("style:paragraph-properties")?.child("style:tab-stops");
      if (!t) continue;
      const out: TabStop[] = [];
      for (const e of t.all("style:tab-stop").slice(0, 100)) {
        const at = points(e.get("style:position"));
        if (at !== null && at > 0) out.push({ at, kind: e.get("style:type") ?? "left" });
      }
      return out.sort((a, b) => a.at - b.at);
    }
    return [];
  }

  /** Size, margins and content of the page that a master page describes. */
  page(master: string | undefined): PageLook {
    const m = (master === undefined ? undefined : this.masters.get(master)) ?? this.masters.get("Standard") ?? this.masters.values().next().value;
    const p = this.layouts.get(m?.get("style:page-layout-name") ?? "")?.child("style:page-layout-properties");
    const all = css(p?.get("fo:margin"));
    const side = (e: string) => css(p?.get(`fo:margin-${e}`)) ?? all ?? "2cm";
    // Between one and a hundred inches; anything else is a mistake of the program that wrote it.
    const size = (v: string | undefined, otherwise: string) => { const x = points(v) ?? 0; return x >= 72 && x <= 7200 ? css(v)! : otherwise; };
    return { width: size(p?.get("fo:page-width"), "21cm"), height: size(p?.get("fo:page-height"), "29.7cm"), margins: [side("top"), side("right"), side("bottom"), side("left")], node: m };
  }
}
