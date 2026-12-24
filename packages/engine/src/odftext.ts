// Text documents, slides and drawings (.odt, .odp, .odg) as one web page without
// scripts, and as plain text. Pure TS, no DOM.
//
// The page is written anew: tags and attributes come from this file, texts are
// escaped, styles pass through odfstyles.ts, and nothing in it points to the
// internet but links that a person has to click.

import { chartSvg } from "./odfchart";
import { decimal, durationOf, general, serialOf } from "./odfnumber";
import type { OdfPackage } from "./odfpackage";
import { cellCss, color, CONTENT, css, isDark, NO_LEVEL, NO_VALUES, paragraphCss, points, SHARED, Styles, symbols, textAlign, type ListLevel, type ListStyle, type Scope, type TabStop, type Values } from "./odfstyles";
import { sharedStyles } from "./odfsheet";
import { addNote, LIMITS, OdfError } from "./odftypes";
import { escapeHtml, Node, parseXml } from "./odfxml";

export interface RenderOptions {
  /** "page": as wide as the paper. "phone": as wide as the screen. */
  layout: "page" | "phone";
  /** How tracked changes appear: marked, or as if all were accepted. */
  changes: "marked" | "accepted";
}

export interface OdfPicture {
  type: string;
  bytes: Uint8Array;
}

export interface Rendered {
  /** A whole document. Its pictures have the address odf-picture:<number in `pictures`>. */
  html: string;
  text: string;
  pictures: OdfPicture[];
  headings: { level: number; title: string; id: string }[];
  /** Width of the paper or slide in CSS pixels. */
  width: number;
  slides: number;
  comments: number;
  changes: number;
}

type Counter = (number | null)[];
interface Label {
  text: string | null; // null: a further paragraph of the same item
  level: ListLevel;
  depth: number;
}

const newCounter = (): Counter => new Array<number | null>(10).fill(null);
const whole = (s: string | undefined): number | null => (s !== undefined && /^-?\d{1,9}$/.test(s) ? Number(s) : null);
const times = (s: string | undefined, most: number): number => Math.min(most, Math.max(1, whole(s) ?? 1));
const f2 = (v: number): string => general(v, 2);
const between = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));

const SHAPES = new Set(["draw:frame", "draw:custom-shape", "draw:rect", "draw:line", "draw:ellipse", "draw:g", "draw:control", "draw:connector", "draw:path", "draw:polyline", "draw:polygon", "draw:a", "draw:circle", "draw:regular-polygon", "draw:caption", "draw:measure", "dr3d:scene"]);
const INDEXES = new Set(["text:table-of-content", "text:illustration-index", "text:table-index", "text:object-index", "text:user-index", "text:alphabetical-index", "text:bibliography"]);
const NOT_SHOWN = new Set(["text:tracked-changes", "office:forms", "text:sequence-decls", "text:variable-decls", "text:user-field-decls", "office:event-listeners", "text:dde-connection-decls", "table:named-expressions", "text:soft-page-break", ""]);
const MARKS = new Set([
  "text:hidden-paragraph", "text:script", "office:annotation-end", "text:soft-page-break", "text:bookmark-end", "text:reference-mark-end", "text:toc-mark", "text:toc-mark-start", "text:toc-mark-end",
  "text:alphabetical-index-mark", "text:alphabetical-index-mark-start", "text:alphabetical-index-mark-end", "text:user-index-mark", "text:label", "loext:content-control-list-item", "text:meta-field-start",
  "loext:fieldmark-separator", "loext:param", "field:param", "text:execute-macro-event", "svg:title", "svg:desc", "office:event-listeners", "draw:glue-point", "draw:enhanced-geometry",
]);
/** Parts of a master slide that stand for something, and the property of a slide that shows them. */
const PLACEHOLDERS: Record<string, string | null> = {
  title: null, outline: null, subtitle: null, notes: null, "date-time": "presentation:display-date-time", footer: "presentation:display-footer", "page-number": "presentation:display-page-number", header: null,
};

const FIXED_CSS = `*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;background:#fff}
body{margin:0 auto;background:#fff;color:#000;font-family:'Times New Roman','Liberation Serif',serif;font-size:calc(12pt*var(--z,1));line-height:1.17;overflow-wrap:break-word}
.p,h1,h2,h3,h4,h5,h6{margin:0;font-size:inherit;font-weight:inherit;white-space:pre-wrap;min-height:1.17em}
table{border-collapse:collapse;border-spacing:0}td,th{padding:0;vertical-align:top}img,svg{max-width:100%;height:auto}
a{color:#0645ad}a.q{color:inherit;text-decoration:none}.t{tab-size:4}.l{display:inline-block;text-indent:0;margin-right:.4em}.f{display:inline-block;vertical-align:top;max-width:100%;text-indent:0;white-space:normal}.fl{float:left;margin:0 .8em .4em 0}.fr{float:right;margin:0 0 .4em .8em}.fb{display:block;margin:.3em auto}
.gr{display:block;overflow:auto;text-indent:0;white-space:normal}.g{display:inline-block;vertical-align:top;text-indent:0;max-width:100%}.tw{overflow-x:auto;clear:none}.nr{width:30%;margin:2em 0 .5em}.notes{font-size:.85em;padding-left:1.6em}.nc{display:none}.notes .p{display:inline}
ins{text-decoration:underline;color:#0a7a2f}del{color:#c0262d}.cm{background:#fff3b0;color:#333;font-size:.75em;border-radius:3px;padding:0 .3em;white-space:pre-wrap}.x{border:1px dashed #999;color:#666;font:12px sans-serif;padding:.6em;display:inline-block}
header,footer{opacity:.75;overflow:hidden}header{border-bottom:1px solid #ccc;margin-bottom:1em}footer{border-top:1px solid #ccc;margin-top:1.5em}math{font-size:1.1em}
.s{position:relative;overflow:hidden;margin:0 auto 14px;outline:1px solid #ccc;background:#fff;color:#000}.o{position:absolute}.tx{display:flex;flex-direction:column;width:100%;height:100%;position:relative}.sn{margin:-6px auto 18px;padding:.5em .8em;background:#f4f4f1;font:13px/1.4 sans-serif;white-space:pre-wrap}
mark{background:#ffe066;color:#000}mark.now{background:#ff9632}
@media print{html{zoom:1!important}body{padding:0!important;width:auto!important;max-width:none!important}table{min-width:0!important}.tw,.gr{overflow:visible}.s{margin:0;outline:0;break-after:page;break-inside:avoid}.s:last-child{break-after:auto}.sn{display:none}mark,mark.now{background:none;color:inherit}}`;

export class TextDocument {
  private readonly root: Node;
  private readonly styles: Styles;

  constructor(private readonly pack: OdfPackage, private readonly reader = "en-US") {
    const b = pack.part("content.xml");
    if (!b || b.length === 0) throw new OdfError("damaged");
    const top = (n: Node | undefined) => n?.children.find((c) => c.name.startsWith("office:document"));
    const tree = parseXml(b);
    if (tree.cut) addNote(pack.notes, "too-much");
    const root = top(tree.root);
    if (!root) throw new OdfError("damaged");
    this.root = root;
    this.styles = new Styles(root, pack.isFlat ? root : top(sharedStyles(pack)), reader);
  }

  render(o: RenderOptions): Rendered {
    return new Page(this.pack, this.root, this.styles, this.reader, o).run();
  }
}

/** One drawing of a sheet as a page of its own. */
export function renderDrawing(pack: OdfPackage, styles: Styles, reader: string, drawing: Node): Rendered {
  return new Page(pack, new Node("#none"), styles, reader, { layout: "page", changes: "accepted" }).drawing(drawing);
}

export function pictureType(b: Uint8Array): string | null {
  const s = String.fromCharCode(...b.subarray(0, 12));
  if (s.startsWith("\x89PNG")) return "image/png";
  if (s.startsWith("\xff\xd8")) return "image/jpeg";
  if (s.startsWith("GIF8")) return "image/gif";
  if (s.startsWith("BM") && b.length > 26) return "image/bmp";
  if (s.startsWith("RIFF") && s.endsWith("WEBP")) return "image/webp";
  if (new TextDecoder().decode(b.subarray(0, 1000)).includes("<svg")) return "image/svg+xml";
  return null;
}

/** The name of a picture format that no browser shows. */
function pictureName(b: Uint8Array, path: string): string {
  const is = (at: number, ...x: number[]) => x.every((v, i) => b[at + i] === v);
  if (is(0, 1, 0, 0, 0) && is(40, 0x20, 0x45, 0x4d, 0x46)) return "EMF";
  if (is(0, 0xd7, 0xcd, 0xc6, 0x9a) || is(0, 1, 0, 9, 0)) return "WMF";
  if (is(0, 0x56, 0x43, 0x4c, 0x4d, 0x54, 0x46)) return "StarView";
  if (is(0, 0x49, 0x49, 0x2a, 0) || is(0, 0x4d, 0x4d, 0, 0x2a)) return "TIFF";
  return /\.([a-z0-9]{1,5})$/i.exec(path)?.[1]?.toUpperCase() ?? "?";
}

/** The address of a link that is safe to click, or null. */
function safeLink(s: string | undefined): string | null {
  if (s === undefined) return null;
  if (s.startsWith("#")) return s.endsWith("|outline") ? `#o-${letters(unescapeUri(s.slice(1, -8)))}` : `#b-${letters(unescapeUri(s.slice(1)).split("|")[0]!)}`;
  return /^(https?|mailto|tel):/i.test(s) ? s : null;
}

const letters = (s: string): string => s.replace(/[^\p{L}\p{N}]+/gu, "").slice(0, 200);

function unescapeUri(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

const cleanPath = (s: string): string => unescapeUri(s).replace(/^\.\//, "").replace(/\/+$/, "");

const MATH = new Set(["math", "mrow", "mi", "mn", "mo", "ms", "mtext", "mspace", "mfrac", "msqrt", "mroot", "mstyle", "merror", "mpadded", "mphantom", "mfenced", "menclose", "msub", "msup", "msubsup", "munder", "mover", "munderover", "mmultiscripts", "mprescripts", "none", "mtable", "mtr", "mtd", "mlabeledtr", "semantics"]);
const MATH_ATTRIBUTES = new Set(["mathvariant", "display", "stretchy", "fence", "displaystyle", "linethickness", "open", "close", "separators", "accent", "columnalign", "width"]);
const local = (s: string): string => s.slice(s.lastIndexOf(":") + 1);

function math(n: Node, depth: number): string {
  if (n.name === "") return escapeHtml(n.text.trim());
  const k = local(n.name);
  if (!MATH.has(k) || depth > 60) return ""; // StarMath source and event attributes stay out
  let a = "";
  for (let i = 0; i < n.attributes.length; i += 2) if (MATH_ATTRIBUTES.has(local(n.attributes[i]!))) a += ` ${local(n.attributes[i]!)}="${escapeHtml(n.attributes[i + 1]!)}"`;
  return `<${k}${a}>${n.children.map((c) => math(c, depth + 1)).join("")}</${k}>`;
}

/** One run over a document. */
class Page {
  private html = "";
  private text = "";
  private readonly classes = new Map<string, string>();
  private readonly pictures: OdfPicture[] = [];
  private readonly pictureNumbers = new Map<string, number | string>();
  private readonly headings: Rendered["headings"] = [];
  private readonly missing: string[] = [];
  private linked = 0;
  private hidden = 0;
  private scope: Scope = CONTENT;
  /** Text goes to the page only, not to the plain text. */
  private muted = false;
  private lastSpace = true;
  private readonly inserting: string[] = [];
  private readonly notes: { sign: string; html: string }[] = [];
  private comments = 0;
  private readonly changes = new Map<string, Node>();
  private readonly counters = new Map<string, Counter>();
  private readonly lastCounter = new Map<string, Counter>();
  private readonly outline = newCounter();
  private label: Label | null = null;
  private readonly controls = new Map<string, Node>();
  private depth = 0;
  private slide = false;
  private slides = 0;
  private outlineStyle: string | null = null;
  /** The colour behind the text of the current shape. */
  private behind: string | undefined;
  /** Header, footer and date of the current slide, by the name of the field that stands for them. */
  private readonly slideFields = new Map<string, string>();
  private readonly pagePictures = new Set<string>();
  /** Nothing of the body is written yet: a page break here would leave an empty page. */
  private first = true;
  /** Spans and links around the current text. */
  private open: [string, string][] = [];
  private stops: TabStop[] = [];
  private stop = 0;
  private textWidth = 482;

  constructor(private readonly pack: OdfPackage, private readonly root: Node, private readonly styles: Styles, private readonly reader: string, private readonly o: RenderOptions) {}

  run(): Rendered {
    const body = this.root.child("office:body");
    const text = body?.child("office:text");
    const slides = body?.child("office:presentation") ?? body?.child("office:drawing");
    if (text) return this.runText(text);
    if (slides) return this.runSlides(slides);
    throw new OdfError("no-content");
  }

  drawing(n: Node): Rendered {
    this.slide = true;
    // Its place on the sheet is the caller's business.
    const w = points(n.get("svg:width")) ?? Math.abs((points(n.get("svg:x2")) ?? 0) - (points(n.get("svg:x1")) ?? 0));
    const h = points(n.get("svg:height")) ?? Math.abs((points(n.get("svg:y2")) ?? 0) - (points(n.get("svg:y1")) ?? 0));
    if (n.name === "draw:frame") this.content(n);
    else {
      const m = new Node(n.name);
      m.attributes = n.attributes.slice();
      m.children = n.children;
      for (let i = 0; i < m.attributes.length; i += 2) if (m.attributes[i] === "svg:x" || m.attributes[i] === "svg:y" || m.attributes[i] === "draw:transform") m.attributes[i] = "#";
      if (m.name === "draw:g") this.group(m);
      else this.shape(m);
    }
    return this.finish(this.html, `${f2(w)}pt`, ["0", "0", "0", "0"], `${f2(h)}pt`);
  }

  /** The page is long enough; the rest is left out and a note says so. */
  private full(): boolean {
    if (this.html.length < LIMITS.html) return false;
    addNote(this.pack.notes, "too-much");
    return true;
  }

  private runText(t: Node): Rendered {
    for (const f of t.all("office:forms")) this.collectControls(f);
    for (const r of t.child("text:tracked-changes")?.all("text:changed-region") ?? []) {
      const id = r.get("text:id") ?? r.get("xml:id"), c = r.children.find((x) => x.name !== "");
      if (id !== undefined && c) this.changes.set(id, c);
    }
    const p = this.styles.page(this.firstMaster(t));
    this.textWidth = Math.max(100, (points(p.width) ?? 595) - (points(p.margins[1]) ?? 57) - (points(p.margins[3]) ?? 57));
    this.margin(p.node, "style:header", "header");
    this.blocks(t.children);
    if (this.notes.length > 0) {
      this.html += '<hr class="nr"><ol class="notes">';
      this.notes.forEach((n, i) => (this.html += `<li id="n${i + 1}" value="${i + 1}"><span class="nc">${escapeHtml(n.sign)}</span> ${n.html} <a href="#r${i + 1}">↩</a></li>`));
      this.html += "</ol>";
    }
    this.margin(p.node, "style:footer", "footer");
    return this.finish(this.html, p.width, p.margins, p.height);
  }

  private collectControls(f: Node): void {
    f.each((n) => {
      const id = n.get("xml:id") ?? n.get("form:id");
      if (id !== undefined) this.controls.set(id, n);
    });
  }

  /** The master page that the first paragraph or table asks for. */
  private firstMaster(t: Node): string | undefined {
    const find = (n: Node, depth: number): string | null | undefined => {
      if (depth > 5) return undefined;
      for (const c of n.children) {
        if (c.name === "text:tracked-changes" || c.name === "office:forms") continue;
        const family = c.name === "text:p" || c.name === "text:h" ? "paragraph" : c.name === "table:table" ? "table" : null;
        if (family) {
          const s = c.get(family === "table" ? "table:style-name" : "text:style-name");
          return (s !== undefined && this.styles.inherited(CONTENT, family, s, (x) => x.node.get("style:master-page-name"))) || null;
        }
        const m = find(c, depth + 1);
        if (m !== undefined) return m;
      }
      return undefined;
    };
    return find(t, 0) ?? undefined;
  }

  private margin(master: Node | undefined, name: string, tag: string): void {
    if (!master) return;
    const n = [`${name}-first`, `loext:${name.slice(6)}-first`, name].map((k) => master.child(k)).find((x) => x && x.get("style:display") !== "false" && x.children.length > 0);
    if (!n) return;
    const { scope, muted } = this;
    this.scope = SHARED;
    this.muted = true;
    this.html += `<${tag}>`;
    this.blocks(n.children);
    this.html += `</${tag}>`;
    this.scope = scope;
    this.muted = muted;
  }

  private finish(body: string, width: string, margins: string[], height: string): Rendered {
    const phone = this.o.layout === "phone" && !this.slide;
    let c = FIXED_CSS;
    if (this.slide) c += `body{width:${width}}`;
    else if (phone) c += "body{padding:14px;max-width:46em}";
    else c += `body{width:${width};padding:${margins.join(" ")}}`;
    c += `@page{size:${width} ${height};margin:${this.slide ? "0" : margins.join(" ")}}`;
    for (const [rules, name] of this.classes) c += `.${name}{${rules}}`;
    if (this.missing.length > 0) addNote(this.pack.notes, "pictures", { n: this.missing.length, kinds: [...new Set(this.missing)].slice(0, 6).join(", ") });
    if (this.hidden > 0) addNote(this.pack.notes, "hidden", { n: this.hidden });
    if (this.linked > 0) addNote(this.pack.notes, "linked", { n: this.linked });
    return {
      html: `<!DOCTYPE html><html lang="${escapeHtml(this.styles.language)}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';img-src blob: data:;style-src 'unsafe-inline';base-uri 'none';form-action 'none'"><title></title><style>${c}</style></head><body>${body}</body></html>`,
      text: this.text, pictures: this.pictures, headings: this.headings, width: Math.round(((points(width) ?? 595) * 4) / 3), slides: this.slides, comments: this.comments, changes: this.changes.size,
    };
  }

  /** A short class name for these rules. */
  private use(rules: string): string {
    if (rules === "") return "";
    let k = this.classes.get(rules);
    if (k === undefined) this.classes.set(rules, (k = `c${this.classes.size}`));
    return k;
  }

  private cls(...names: string[]): string {
    const n = names.filter((x) => x !== "").join(" ");
    return n === "" ? "" : ` class="${n}"`;
  }

  /** Counts what the author has hidden, so that nothing is missing without a word. */
  private hide(n: Node): void {
    if (!this.muted && (n.allWords.trim() !== "" || n.get("text:string-value"))) this.hidden++;
  }

  private newLine(): void {
    if (!this.muted && this.text !== "" && !this.text.endsWith("\n")) this.text += "\n";
  }

  // Blocks

  private blocks(nodes: Node[]): void {
    if (this.depth >= 60) return;
    this.depth++;
    for (const n of nodes) {
      if (this.full()) break;
      if (n.name === "text:p" || n.name === "text:h") this.paragraph(n);
      else if (n.name === "text:list") this.list(n, 0, undefined, null);
      else if (n.name === "table:table") this.table(n);
      else if (n.name === "text:section") this.section(n);
      else if (INDEXES.has(n.name)) this.blocks(n.child("text:index-body")?.children ?? []);
      else if (n.name === "text:change-start" || n.name === "text:change-end" || n.name === "text:change") this.inline(n);
      else if (NOT_SHOWN.has(n.name)) continue;
      else if (SHAPES.has(n.name)) {
        this.html += "<div>";
        this.inline(n);
        this.html += "</div>";
      } else if (n.name.startsWith("office:") || n.name.startsWith("text:")) this.blocks(n.children);
    }
    this.depth--;
  }

  private section(n: Node): void {
    if (n.get("text:display") === "none" || n.get("text:is-hidden") === "true") return this.hide(n);
    const name = n.get("text:style-name");
    const back = name === undefined ? null : color(this.styles.properties(this.scope, "section", name, false).section?.["fo:background-color"]);
    let c = back ? `background-color:${back};` : "";
    if (this.o.layout === "page" && name !== undefined) {
      const k = whole(this.styles.style(this.scope, "section", name)?.node.child("style:section-properties")?.child("style:columns")?.get("fo:column-count"));
      if (k !== null && k > 1 && k < 9) c += `column-count:${k};`;
    }
    this.html += `<div${this.cls(this.use(c))}>`;
    this.blocks(n.children);
    this.html += "</div>";
  }

  private list(n: Node, level: number, inherited: string | undefined, given: Counter | null): void {
    if (level >= 10) {
      this.blocks(n.children.flatMap((c) => c.children));
      return;
    }
    const name = n.get("text:style-name") ?? inherited ?? "";
    const counter = given ?? this.counters.get(n.get("text:continue-list") ?? "") ?? (n.get("text:continue-numbering") === "true" ? this.lastCounter.get(name) : undefined) ?? newCounter();
    if (level === 0) this.lastCounter.set(name, counter);
    const id = n.get("xml:id");
    if (id !== undefined) this.counters.set(id, counter);
    const style = this.styles.list(this.scope, name);
    for (const item of n.children) {
      if (item.name !== "text:list-item" && item.name !== "text:list-header") continue;
      const start = whole(item.get("text:start-value"));
      if (start !== null) counter[level] = start - 1;
      let first = item.name === "text:list-item";
      for (const c of item.children) {
        if (c.name === "text:list") this.list(c, level + 1, name, counter);
        else if (c.name === "text:p" || c.name === "text:h") {
          // A list style in the paragraph style only counts when the list names none.
          const s: ListStyle | undefined = style ?? this.styles.list(this.scope, this.listOf(c.get("text:style-name")) ?? "");
          const l = s?.levels[level];
          if (first && s && l) {
            if (l.number) {
              counter[level] = (counter[level] ?? l.start - 1) + 1;
              counter.fill(null, level + 1);
            }
            this.label = { text: s.label(level, counter), level: l, depth: level };
          } else if (first) this.label = { text: "", level: NO_LEVEL, depth: level };
          else this.label = l ? { text: null, level: l, depth: level } : null;
          first = false;
          this.paragraph(c);
          this.label = null;
        } else this.blocks([c]);
      }
    }
  }

  private listOf(paragraphStyle: string | undefined): string | undefined {
    return paragraphStyle === undefined ? undefined : this.styles.inherited(this.scope, "paragraph", paragraphStyle, (s) => s.node.get("style:list-style-name"));
  }

  private paragraph(n: Node): void {
    const { styles, scope } = this;
    const name = n.get("text:style-name") ?? "";
    const p = styles.properties(scope, "paragraph", name, true);
    if (n.get("text:is-hidden") === "true" || p.text?.["text:display"] === "none") return this.hide(n);
    const { label } = this;
    let c = "";
    if (this.outlineStyle !== null && label && label.depth > 0) c = styles.textCss(styles.properties(SHARED, "presentation", `${this.outlineStyle}${Math.min(9, label.depth + 1)}`, false).text ?? NO_VALUES);
    c += paragraphCss(p.paragraph ?? NO_VALUES) + styles.textCss({ ...p.text, "fo:background-color": undefined }) + this.lineSize(n);
    let prefix = "", hang = "";
    if (label) {
      // Older lists: their indent comes on top of that of the paragraph. Newer ones: the paragraph's own indent wins.
      const own = styles.style(scope, "paragraph", name)?.own.paragraph?.["fo:margin-left"];
      const { left, width } = label.level;
      const add = width !== "";
      if (own === undefined || add || (left !== "" && own === "0cm")) {
        const at = add ? `calc(${css(left) ?? "0cm"} + ${css(width) ?? "0cm"}${(points(own) ?? 0) > 0 ? ` + ${css(own)}` : ""})` : left === "" ? `${general((label.depth + 1) * 0.635)}cm` : css(left) ?? "0";
        c += `margin-left:${at};text-indent:0;`;
        hang = label.level.hang;
      }
      prefix = label.text ?? "";
    }
    const stated = whole(n.get("text:outline-level"));
    const level = between(stated ?? 1, 1, 10);
    const heading = n.name === "text:h" || stated !== null;
    if (heading && !label && scope === CONTENT && n.get("text:is-list-header") !== "true") {
      const o = styles.outline?.levels[level - 1];
      if (o?.number && o.format !== "" && this.listOf(name) !== "") {
        const start = whole(n.get("text:start-value"));
        if (start !== null) this.outline[level - 1] = start - 1;
        else if (n.get("text:restart-numbering") === "true") this.outline[level - 1] = o.start - 1;
        this.outline[level - 1] = (this.outline[level - 1] ?? o.start - 1) + 1;
        this.outline.fill(null, level);
        prefix = styles.outline!.label(level - 1, this.outline);
      }
    }
    if (scope === CONTENT) {
      if (this.first) c = c.replace("break-before:page;", "");
      this.first = false;
    }
    // Not <p>: a browser ends a <p> at the first box or table inside it.
    const tag = heading ? `h${Math.min(6, level)}` : "div";
    const id = heading && !this.muted ? `h${this.headings.length + 1}` : "";
    this.html += `<${tag}${this.cls(heading ? "" : "p", this.use(c))}${id === "" ? "" : ` id="${id}"`}>`;
    this.lastSpace = true;
    this.label = null;
    if (prefix !== "") {
      const look = (hang === "" ? "" : `margin-left:-${hang};min-width:${hang};margin-right:0;`) + (label?.level.css ?? "");
      this.html += `<span${this.cls("l", this.use(look))}>${escapeHtml(prefix)}</span>`;
      if (!this.muted) this.text += `${prefix} `;
    }
    const start = this.text.length;
    const outer = [this.open, this.stops, this.stop] as const;
    this.open = [];
    this.stops = this.tabStops(n, name);
    this.stop = 0;
    const boxed = this.stops.length > 0;
    if (boxed) this.segment(0);
    // A colour behind the text ends with the text, not at the margin.
    const behind = styles.textCss({ "fo:background-color": p.text?.["fo:background-color"] ?? this.behind });
    if (behind !== "" && behind !== "background-color:transparent;") this.wrap(`<span${this.cls(this.use(behind))}>`, "</span>", n);
    else for (const x of n.children) this.inline(x);
    if (boxed) this.html += "</span>";
    [this.open, this.stops, this.stop] = outer;
    this.label = label;
    if (id !== "") {
      const title = this.text.slice(start).trim();
      if (title !== "" && this.headings.length < 5000) this.headings.push({ level, title: (prefix === "" ? "" : `${prefix} `) + title.slice(0, 300), id });
      // Where the links of a table of contents lead.
      this.html += `<a id="o-${escapeHtml(letters(prefix + title))}"></a>`;
    }
    this.html += `</${tag}>`;
    if (!this.muted) this.text += "\n";
  }

  /** A line is as high as the largest text in it. In a browser the size of the paragraph counts too, so it follows the text. */
  private lineSize(n: Node): string {
    let most = 0;
    for (const c of n.children) {
      if (c.name === "" && c.text.trim() === "") continue;
      if (c.name !== "text:span") return "";
      const s = css(this.styles.properties(this.scope, "text", c.get("text:style-name") ?? "", false).text?.["fo:font-size"]);
      if (s === null || !s.endsWith("pt")) return "";
      most = Math.max(most, parseFloat(s));
    }
    return most > 0 ? `font-size:calc(${general(most, 2)}pt*var(--z,1));` : "";
  }

  /** The tab stops of a paragraph, when its tabs can be set with them. */
  private tabStops(n: Node, style: string): TabStop[] {
    let count = 0;
    let special = false;
    const look = (x: Node, depth: number) => {
      if (depth < 20) for (const c of x.children) {
        if (c.name === "text:tab") count++;
        else if (c.name.startsWith("draw:") || c.name === "text:line-break" || c.name === "text:note") special = true;
        else look(c, depth + 1);
      }
    };
    look(n, 0);
    if (count === 0 || count >= 40 || special) return [];
    const stops = this.styles.tabs(this.scope, "paragraph", style).filter((t) => t.at <= this.textWidth * 1.05);
    return count > stops.length ? [] : stops;
  }

  /** Text between two tab stops stands in a box as wide as the way between them. */
  private segment(to: number): void {
    const a = to === 0 ? 0 : this.stops[to - 1]!.at;
    const kind = to === 0 ? "left" : this.stops[to - 1]!.kind;
    const next = this.stops[to];
    // A right or centred stop: the text belongs in front of or around the stop, so its box begins earlier.
    let start = a;
    let end = next?.at ?? a;
    if (next && (next.kind === "right" || next.kind === "char" || next.kind === "center")) end = Math.max(a, next.at - 40);
    if (kind === "right" || kind === "char") {
      start = Math.max(0, a - 40);
      if (!next) end = a;
    } else if (kind === "center") {
      start = Math.max(0, a - 40);
      if (!next) end = a + 40;
    }
    this.html += `<span class="g" style="min-width:${f2((Math.max(0, end - start) / this.textWidth) * 100)}%${kind === "right" && !next ? ";text-align:right" : ""}">`;
  }

  // Text

  private emit(s: string): void {
    if (s === "") return;
    if (this.html.length + s.length > LIMITS.html) {
      s = s.slice(0, Math.max(0, LIMITS.html - this.html.length));
      addNote(this.pack.notes, "too-much");
    }
    if (!this.muted) this.text += s;
    const id = this.inserting[this.inserting.length - 1];
    this.html += id !== undefined && this.o.changes === "marked" ? `<ins title="${this.author(id)}">${escapeHtml(s)}</ins>` : escapeHtml(s);
  }

  private author(id: string): string {
    const i = this.changes.get(id)?.child("office:change-info");
    return escapeHtml(["dc:creator", "dc:date"].map((k) => i?.child(k)?.words ?? "").filter((s) => s !== "").join(", "));
  }

  private collapse(s: string): string {
    if (s === "") return s;
    s = s.replace(/[ \n\t\r]+/g, " ");
    if (this.lastSpace && s.startsWith(" ")) s = s.slice(1);
    if (s !== "") this.lastSpace = s.endsWith(" ");
    return symbols(s);
  }

  private wrap(before: string, after: string, n: Node): void {
    this.html += before;
    this.open.push([before, after]);
    for (const c of n.children) this.inline(c);
    this.open.pop();
    this.html += after;
  }

  private link(address: string): string {
    return `<a href="${escapeHtml(address)}"${address.startsWith("#") ? "" : ' target="_blank" rel="noopener noreferrer"'}`;
  }

  private inline(n: Node): void {
    if (this.depth >= 200 || this.full()) return;
    this.depth++;
    this.inlineNode(n);
    this.depth--;
  }

  private all(n: Node | undefined): void {
    for (const c of n?.children ?? []) this.inline(c);
  }

  private inlineNode(n: Node): void {
    const { scope, styles } = this;
    switch (n.name) {
      case "": this.emit(this.collapse(n.text)); return;
      case "text:s":
        this.emit(" ".repeat(between(whole(n.get("text:c")) ?? 1, 0, 10_000)));
        this.lastSpace = false;
        return;
      case "text:tab":
        if (this.stop < this.stops.length) {
          this.stop++;
          for (let i = this.open.length - 1; i >= 0; i--) this.html += this.open[i]![1];
          this.html += "</span>";
          this.segment(this.stop);
          for (const t of this.open) this.html += t[0];
        } else this.html += '<span class="t">\t</span>';
        if (!this.muted) this.text += "\t";
        this.lastSpace = false;
        return;
      case "text:line-break":
        this.html += "<br>";
        if (!this.muted) this.text += "\n";
        this.lastSpace = true;
        return;
      case "text:span": {
        const name = n.get("text:style-name");
        const p = name === undefined ? NO_VALUES : styles.properties(scope, "text", name, false).text ?? NO_VALUES;
        if (p["text:display"] === "none") return this.hide(n);
        const c = styles.textCss(p);
        if (c === "") this.all(n);
        else this.wrap(`<span${this.cls(this.use(c))}>`, "</span>", n);
        return;
      }
      case "text:a": {
        const l = safeLink(n.get("xlink:href"));
        if (l === null) {
          this.all(n);
          return;
        }
        // Links in a table of contents look like the text around them.
        const c = styles.textCss(styles.properties(scope, "text", n.get("text:style-name") ?? "Internet_20_link", false).text ?? NO_VALUES);
        this.wrap(`${this.link(l)}${this.cls(c.includes("color:") ? "" : "q", this.use(c))}>`, "</a>", n);
        return;
      }
      case "text:bookmark": case "text:bookmark-start": case "text:reference-mark-start": case "text:reference-mark": {
        const k = n.get("text:name");
        if (k !== undefined) this.html += `<a id="b-${escapeHtml(letters(k))}"></a>`;
        return;
      }
      case "text:note": this.note(n); return;
      case "office:annotation": this.comment(n); return;
      case "text:change-start": {
        const id = n.get("text:change-id");
        if (id !== undefined && this.changes.get(id)?.name === "text:insertion") this.inserting.push(id);
        return;
      }
      case "text:change-end": {
        const i = this.inserting.lastIndexOf(n.get("text:change-id") ?? "");
        if (i >= 0) this.inserting.splice(i, 1);
        return;
      }
      case "text:change": this.deletion(n); return;
      case "text:ruby": {
        this.html += "<ruby>";
        this.all(n.child("text:ruby-base"));
        const { muted } = this;
        this.muted = true;
        this.html += "<rt>";
        this.all(n.child("text:ruby-text"));
        this.html += "</rt></ruby>";
        this.muted = muted;
        return;
      }
      case "text:hidden-text":
        if (n.get("text:is-hidden") === "true") return this.hide(n);
        this.all(n);
        if (n.children.length === 0) this.emit(n.get("text:string-value") ?? "");
        return;
      case "draw:a": {
        const l = safeLink(n.get("xlink:href"));
        if (l !== null) this.html += `${this.link(l)}>`;
        this.all(n);
        if (l !== null) this.html += "</a>";
        return;
      }
      case "draw:frame": this.frame(n); return;
      case "draw:control": this.control(n); return;
      case "draw:g": case "dr3d:scene":
        if (this.slide) this.shape(n);
        else this.group(n);
        return;
      case "text:p": case "text:h": case "text:list": this.blocks([n]); return; // a paragraph inside a paragraph: damaged files only
      default:
        if (this.slideFields.has(n.name)) {
          this.emit(this.slideFields.get(n.name)!);
          return;
        }
        if (MARKS.has(n.name) || n.name.startsWith("table:")) return;
        if (n.name.startsWith("draw:")) this.shape(n);
        else this.all(n); // fields keep the text they had when the file was saved
    }
  }

  private comment(n: Node): void {
    this.comments++;
    let body = "";
    for (const p of n.children) {
      if (p.name !== "text:p" && p.name !== "text:list") continue;
      p.each((x) => (body += x.name === "" ? x.text : x.name === "text:line-break" ? "\n" : x.name === "text:s" ? " " : ""));
      body += "\n";
    }
    const who = n.child("dc:creator")?.words ?? "";
    this.html += `<span class="cm">${escapeHtml((who === "" ? "" : `${who}: `) + body.trim())}</span>`;
  }

  private deletion(n: Node): void {
    const id = n.get("text:change-id") ?? "";
    const d = this.changes.get(id);
    if (this.o.changes !== "marked" || d?.name !== "text:deletion") return;
    const { muted, lastSpace } = this;
    this.muted = true;
    this.html += `<del title="${this.author(id)}">`;
    d.children.filter((c) => c.name !== "" && c.name !== "office:change-info").forEach((p, i) => {
      if (i > 0) this.html += " ¶ ";
      if (p.name === "text:p" || p.name === "text:h") this.all(p);
      else p.each((x) => { if (x.name === "") this.emit(this.collapse(x.text)); });
    });
    this.html += "</del>";
    this.muted = muted;
    this.lastSpace = lastSpace;
  }

  private control(n: Node): void {
    const c = this.controls.get(n.get("draw:control") ?? "");
    if (!c || c.name === "form:hidden") return;
    const get = (k: string) => c.get(`form:current-${k}`) ?? c.get(`form:${k}`);
    if (c.name === "form:checkbox" || c.name === "form:radio") {
      const on = get("state") === "checked" || get("selected") === "true";
      this.html += `${on ? "☒" : "☐"} ${escapeHtml(c.get("form:label") ?? "")}`;
    } else this.html += `<span class="x">${escapeHtml(get("value") || c.get("form:label") || " ")}</span>`;
  }

  /** Shapes that belong together keep their places to each other. */
  private group(n: Node): void {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const add = (x: number, y: number) => {
      x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y);
    };
    const measure = (g: Node, depth: number) => {
      if (depth < 20) for (const c of g.children) {
        if (!c.name.startsWith("draw:")) continue;
        if (c.name === "draw:g") {
          measure(c, depth + 1);
          continue;
        }
        const v = (a: string) => points(c.get(a));
        const [a, b, d, e] = [v("svg:x1"), v("svg:y1"), v("svg:x2"), v("svg:y2")];
        if (a !== null && b !== null && d !== null && e !== null) {
          add(a, b);
          add(d, e);
          continue;
        }
        const t = /translate\s*\(\s*([^\s,)]+)[\s,]+([^\s,)]+)/.exec(c.get("draw:transform") ?? "");
        if (!t && c.get("svg:x") === undefined) continue;
        const x = (t ? points(t[1]) : v("svg:x")) ?? 0, y = (t ? points(t[2]) : v("svg:y")) ?? 0;
        add(x, y);
        add(x + (v("svg:width") ?? 0), y + (v("svg:height") ?? 0));
      }
    };
    measure(n, 0);
    if (!(x2 > x1 || y2 > y1) || x2 - x1 >= 5000 || y2 - y1 >= 5000) {
      this.html += '<span class="f">';
      this.all(n);
      this.html += "</span>";
      return;
    }
    // Text inside belongs to the picture; LibreOffice, too, does not let it flow.
    this.html += `<span class="gr"><span style="display:block;position:relative;width:${f2(x2 - x1)}pt;height:${f2(y2 - y1)}pt"><span style="display:block;position:absolute;left:${f2(-x1)}pt;top:${f2(-y1)}pt">`;
    const before = [this.label, this.lastSpace, this.slide, this.open, this.stops] as const;
    [this.label, this.slide, this.open, this.stops] = [null, true, [], []];
    this.newLine();
    for (const c of n.children) if (c.name.startsWith("draw:")) this.shape(c);
    [this.label, this.lastSpace, this.slide, this.open, this.stops] = before;
    this.html += "</span></span></span>";
  }

  private note(n: Node): void {
    const body = n.child("text:note-body");
    if (!body) return;
    const c = n.child("text:note-citation");
    const sign = c?.get("text:label") ?? c?.words ?? "";
    const before = [this.html, this.muted, this.lastSpace, this.label] as const;
    [this.html, this.muted, this.label] = ["", true, null];
    this.blocks(body.children);
    const { html } = this;
    [this.html, this.muted, this.lastSpace, this.label] = before;
    this.notes.push({ sign, html });
    if (!this.muted) this.text += sign;
    const k = this.notes.length;
    this.html += `<sup><a id="r${k}" href="#n${k}">${escapeHtml(sign || String(k))}</a></sup>`;
  }

  // Tables

  private table(n: Node): void {
    const { scope, styles } = this;
    if (scope === CONTENT) this.first = false;
    const own = n.get("table:style-name");
    const p: Values = own === undefined ? NO_VALUES : styles.properties(scope, "table", own, false).table ?? NO_VALUES;
    const columns: (string | undefined)[] = [];
    const rows: [Node, boolean][] = [];
    const walk = (x: Node, head: boolean, depth: number) => {
      if (depth < 20) for (const c of x.children) {
        if (c.name === "table:table-column") for (let i = times(c.get("table:number-columns-repeated"), 1000); i > 0 && columns.length < 1000; i--) columns.push(c.get("table:style-name"));
        else if (c.name === "table:table-row") for (let i = times(c.get("table:number-rows-repeated"), 1000); i > 0; i--) rows.push([c, head]);
        else if (c.name === "table:table-header-rows") walk(c, true, depth + 1);
        else if (/^table:table-(columns|header-columns|column-group|rows|row-group)$/.test(c.name)) walk(c, head, depth + 1);
      }
    };
    walk(n, false, 0);
    const widths = columns.map((s) => (s === undefined ? null : points(styles.properties(scope, "table-column", s, false)["table-column"]?.["style:column-width"])) ?? 60);
    const total = Math.max(1, widths.reduce((a, b) => a + b, 0));
    const align = p["table:align"];
    let c = `width:${(align === "margins" ? null : css(p["style:width"])) ?? "100%"};max-width:100%;table-layout:fixed;`;
    if (align === "center") c += "margin-left:auto;margin-right:auto;";
    else if (align === "right") c += "margin-left:auto;";
    const back = color(p["fo:background-color"]);
    if (back) c += `background-color:${back};`;
    for (const e of ["top", "bottom"]) {
      const m = css(p[`fo:margin-${e}`]);
      if (m !== null) c += `margin-${e}:${m};`;
    }
    // Narrow screens: rather scroll sideways than one letter per line.
    if (this.o.layout === "phone" && columns.length > 3) c += `min-width:${Math.min(900, columns.length * 85)}px;`;
    this.html += `<div class="tw"><table${this.cls(this.use(c))}><colgroup>${widths.map((w) => `<col style="width:${f2((w / total) * 100)}%">`).join("")}</colgroup>`;
    for (const [r, head] of rows) {
      if (this.full()) break;
      const name = r.get("table:style-name");
      const look = name === undefined ? undefined : styles.properties(scope, "table-row", name, false)["table-row"];
      const h = css(look?.["style:min-row-height"] ?? look?.["style:row-height"]);
      this.html += h === null ? "<tr>" : `<tr style="height:${h}">`;
      for (const d of r.children) if (d.name === "table:table-cell") for (let i = times(d.get("table:number-columns-repeated"), 200); i > 0 && !this.full(); i--) this.cell(d, r, head);
      this.html += "</tr>";
    }
    this.html += "</table></div>";
  }

  private cell(d: Node, r: Node, head: boolean): void {
    const name = d.get("table:style-name") ?? r.get("table:default-cell-style-name") ?? "";
    const values = name === "" ? NO_VALUES : this.styles.properties(this.scope, "table-cell", name, true)["table-cell"] ?? NO_VALUES;
    const look = cellCss(values) + (isDark(color(values["fo:background-color"])) ? "color:#ffffff;" : "");
    const tag = head ? "th" : "td";
    const span = (a: string, k: string) => {
      const v = times(d.get(a), 1000);
      return v > 1 ? ` ${k}="${v}"` : "";
    };
    this.html += `<${tag}${this.cls(this.use((head ? "text-align:left;font-weight:normal;vertical-align:top;" : "") + look))}${span("table:number-columns-spanned", "colspan")}${span("table:number-rows-spanned", "rowspan")}>`;
    const { label } = this;
    this.label = null;
    const t = this.cellValue(d);
    if (t !== null) {
      const s = d.child("text:p")?.get("text:style-name");
      this.html += `<div${this.cls("p", this.use(s === undefined ? "" : paragraphCss(this.styles.properties(this.scope, "paragraph", s, true).paragraph ?? NO_VALUES)))}>`;
      this.emit(t);
      this.html += "</div>";
      if (!this.muted) this.text += "\n";
    } else this.blocks(d.children);
    this.label = label;
    this.html += `</${tag}>`;
  }

  /** Text of a cell that has a value and no text of its own. */
  private cellValue(d: Node): string | null {
    const type = d.get("office:value-type");
    if (type === undefined) return null;
    let has = false;
    d.each((x) => { if ((x.name === "" && x.text.trim() !== "") || x.name.startsWith("draw:")) has = true; });
    // A stored string is the value; the paragraphs may be out of date.
    const string = type === "string" ? d.get("office:string-value") : undefined;
    if (string !== undefined && (!has || (d.children.length === 1 && d.allWords.trim() !== "" && letters(d.allWords) !== letters(string)))) return string;
    if (has || type === "string") return null;
    const l = this.styles.locale;
    if (type === "boolean") {
      const b = d.get("office:boolean-value");
      return b === undefined ? null : b === "true" ? l.yes : l.no;
    }
    const date = d.get("office:date-value"), time = d.get("office:time-value");
    const v = type === "date" ? (date === undefined ? null : serialOf(date)) : type === "time" ? (time === undefined ? null : durationOf(time)) : decimal(d.get("office:value"));
    if (v === null) return null;
    const { scope, styles } = this;
    const name = d.get("table:style-name");
    const format = name === undefined ? undefined : styles.inherited(scope, "table-cell", name, (s) => s.node.get("style:data-style-name"));
    const f = format === undefined ? null : styles.number(scope, format);
    return f ? f.text(v, l, (k) => styles.number(scope, k)) : type === "date" ? date! : general(v).replace(".", l.decimal);
  }

  // Pictures and objects

  private frame(n: Node): void {
    if (this.slide) {
      this.shape(n);
      return;
    }
    const style = n.get("draw:style-name");
    const g: Values = style === undefined ? NO_VALUES : this.styles.properties(this.scope, "graphic", style, false).graphic ?? NO_VALUES;
    const anchor = n.get("text:anchor-type") ?? "paragraph";
    const image = n.child("draw:image")?.get("xlink:href");
    // A picture behind every page is decoration; on a phone it appears once.
    if (anchor === "page" && this.o.layout === "phone" && image !== undefined) {
      if (this.pagePictures.has(image)) return;
      this.pagePictures.add(image);
    }
    const width = css(n.get("svg:width")) ?? css(n.get("style:rel-width"));
    let c = width === null ? "" : `width:${width};`;
    const box = n.child("draw:text-box");
    if (box) {
      c += cellCss(g);
      const h = css(box.get("fo:min-height"));
      if (h !== null) c += `min-height:${h};`;
    }
    let kind = "f";
    if (anchor !== "as-char" && (anchor !== "char" || g["style:wrap"] !== undefined)) {
      const wrap = g["style:wrap"] ?? "none", at = g["style:horizontal-pos"] ?? "";
      kind = wrap === "none" || anchor === "page" ? "f fb" : at.includes("right") || wrap === "left" ? "f fr" : at.includes("center") ? "f fb" : (points(n.get("svg:x")) ?? 0) > 200 ? "f fr" : "f fl";
    }
    this.html += `<span${this.cls(kind, this.use(c))}>`;
    this.content(n);
    this.html += "</span>";
  }

  /** What stands in a frame: the first form of it that can be shown. */
  private content(n: Node): void {
    const box = n.child("draw:text-box");
    if (box) {
      const { label, lastSpace } = this;
      this.label = null;
      this.newLine(); // text of a box stands on its own lines
      this.blocks(box.children);
      this.label = label;
      this.lastSpace = lastSpace;
      return;
    }
    const table = n.child("table:table");
    if (table) {
      this.table(table);
      return;
    }
    const alt = (n.child("svg:title")?.words || n.child("svg:desc")?.words || "").slice(0, 500);
    const o = n.child("draw:object") ?? n.child("draw:object-ole");
    const part = o && this.object(o);
    if (part) {
      if (local(part.name) === "math") {
        this.html += math(part, 0);
        return;
      }
      const chart = part.path("office:body", "office:chart", "chart:chart");
      if (this.picture(n, alt)) return;
      if (chart) {
        const svg = chartSvg(chart, part, this.reader);
        if (svg === null) this.missing.push("Chart");
        this.html += svg ?? `<span class="x">Chart ${escapeHtml(chart.child("chart:title")?.allWords ?? "")}</span>`;
        return;
      }
      const sheet = part.path("office:body", "office:spreadsheet", "table:table");
      if (sheet) {
        const { scope } = this;
        this.scope = SHARED;
        this.table(sheet);
        this.scope = scope;
        return;
      }
    } else if (this.picture(n, alt)) return;
    const images = n.all("draw:image");
    const href = images[0]?.get("xlink:href");
    if (href !== undefined && /^(https?|ftp|file):/i.test(href)) {
      this.linked++;
      this.html += `<span class="x">${escapeHtml(alt || href.slice(0, 200))}</span>`;
      return;
    }
    const known = href === undefined ? undefined : this.pictureNumbers.get(cleanPath(href));
    const kind = images.length > 0 ? (typeof known === "string" ? known : "?") : n.child("draw:plugin") ? "Media" : o ? "Object" : "";
    if (kind === "") return;
    this.missing.push(kind);
    this.html += `<span class="x">${escapeHtml(alt ? `${kind}: ${alt}` : kind)}</span>`;
  }

  /** The content of an embedded object: a formula, chart or sheet. */
  private object(o: Node): Node | undefined {
    const inside = o.child("math:math") ?? o.child("math") ?? o.child("office:document");
    if (inside) return inside;
    const href = o.get("xlink:href");
    if (href === undefined) return undefined;
    try {
      const b = this.pack.part(`${cleanPath(href)}/content.xml`);
      return b ? parseXml(b, 0, b.length, 500_000).root.children.find((c) => c.name !== "") : undefined;
    } catch (e) {
      if (e instanceof OdfError) return undefined;
      throw e;
    }
  }

  /** The number of a picture of the package, or the name of what stands in the way. Each is unpacked once. */
  private number(path: string): number | string {
    let k = this.pictureNumbers.get(path);
    if (k === undefined) {
      let b: Uint8Array | null = null;
      try {
        b = this.pack.part(path);
      } catch (e) {
        if (!(e instanceof OdfError)) throw e;
      }
      const type = b && pictureType(b);
      k = b && type ? this.pictures.push({ type, bytes: b }) - 1 : b ? pictureName(b, path) : "?";
      this.pictureNumbers.set(path, k);
    }
    return k;
  }

  /** True when one of the pictures of a frame could be shown. */
  private picture(n: Node, alt: string): boolean {
    for (const i of n.all("draw:image")) {
      const href = i.get("xlink:href"), inside = i.child("office:binary-data");
      let k: number | string = "?";
      if (inside) {
        const b = fromBase64(inside.words), type = pictureType(b);
        k = type ? this.pictures.push({ type, bytes: b }) - 1 : pictureName(b, "");
      } else if (href !== undefined && !/^[a-z]+:/i.test(href)) k = this.number(cleanPath(href)); // nothing is ever loaded from the net
      if (typeof k !== "number") continue;
      this.html += `<img alt="${escapeHtml(alt)}" src="odf-picture:${k}" style="width:100%">`;
      return true;
    }
    return false;
  }

  // Slides and drawings

  private runSlides(n: Node): Rendered {
    this.slide = true;
    const pages = n.all("draw:page");
    for (const p of pages) for (const f of p.all("office:forms")) this.collectControls(f);
    let width = "28cm", height = "15.75cm";
    pages.forEach((s, i) => {
      if (this.full()) return;
      const p = this.styles.page(s.get("draw:master-page-name"));
      if (i === 0) ({ width, height } = p);
      const look = (scope: Scope, name: string | undefined): Values => (name === undefined ? NO_VALUES : this.styles.properties(scope, "drawing-page", name, false)["drawing-page"] ?? NO_VALUES);
      const g = look(CONTENT, s.get("draw:style-name"));
      const back = this.fill(g["draw:fill"] === undefined || g["draw:fill"] === "none" ? look(SHARED, p.node?.get("draw:style-name")) : g);
      this.html += `<section class="s" id="s${i + 1}" style="width:${p.width};height:${p.height};${back}">`;
      if (g["presentation:background-objects-visible"] !== "false") {
        this.scope = SHARED;
        this.muted = true;
        this.slideFields.clear();
        for (const k of ["footer", "date-time"]) {
          const decl = n.children.find((d) => d.name === `presentation:${k}-decl` && d.get("presentation:name") === s.get(`presentation:use-${k}-name`));
          // The date of today stands in no file.
          this.slideFields.set(`presentation:${k}`, decl?.get("presentation:source") === "current-date" ? "" : decl?.words ?? "");
        }
        this.slideFields.set("text:page-number", String(i + 1));
        for (const c of p.node?.children ?? []) {
          const kind = c.get("presentation:class");
          const shown = kind === undefined ? undefined : Object.hasOwn(PLACEHOLDERS, kind) ? PLACEHOLDERS[kind] : undefined;
          if (!c.name.startsWith("draw:") || shown === null || (shown !== undefined && g[shown] !== "true")) continue;
          if (shown === undefined && c.get("presentation:placeholder") === "true") continue;
          this.shape(c);
        }
        this.scope = CONTENT;
        this.muted = false;
      }
      this.slideFields.clear();
      this.slideFields.set("text:page-number", String(i + 1));
      for (const c of s.children) if (c.name.startsWith("draw:") || c.name.startsWith("dr3d:")) this.shape(c);
      this.html += "</section>";
      this.slideFields.clear();
      this.speakerNotes(s, p.width);
      this.text += "\n";
      this.slides++;
    });
    return this.finish(this.html, width, ["0"], height);
  }

  private speakerNotes(s: Node, width: string): void {
    let t = "";
    for (const f of s.child("presentation:notes")?.all("draw:frame") ?? []) {
      f.child("draw:text-box")?.each((x) => {
        if (x.name === "text:p" || x.name === "text:line-break") t += "\n";
        else if (x.name === "text:s") t += " ";
        else if (x.name === "text:tab") t += "\t";
        else if (x.name === "") t += x.text;
      });
    }
    t = t.trim();
    if (t === "") return;
    this.html += `<div class="sn" style="width:${width}">${escapeHtml(t)}</div>`;
    this.newLine();
    this.text += `${t}\n`;
  }

  private fill(g: Values): string {
    const alpha = between(parseFloat(g["draw:opacity"] ?? "100") / 100 || 0, 0, 1);
    const shade = (c: string) => (alpha >= 1 || c === "transparent" ? c : c + Math.floor(alpha * 255).toString(16).padStart(2, "0"));
    const kind = g["draw:fill"] ?? (g["draw:fill-color"] !== undefined ? "solid" : "none");
    if (kind === "solid") {
      const c = color(g["draw:fill-color"]);
      return c ? `background-color:${shade(c)};` : "";
    }
    if (kind === "gradient") {
      const n = this.styles.fills.get(g["draw:fill-gradient-name"] ?? "");
      const a = color(n?.get("draw:start-color")), b = color(n?.get("draw:end-color"));
      if (!n || !a || !b) return "";
      const style = n.get("draw:style") ?? "";
      if (["radial", "ellipsoid", "square", "rectangular"].includes(style)) return `background:radial-gradient(${shade(b)},${shade(a)});`;
      const angle = n.get("draw:angle") ?? "0", v = parseFloat(angle) || 0;
      return `background:linear-gradient(${Math.round(180 - (angle.endsWith("deg") ? v : v / 10)) % 360}deg,${shade(a)},${shade(b)}${style === "axial" ? `,${shade(a)}` : ""});`;
    }
    if (kind === "bitmap") {
      const href = this.styles.fills.get(g["draw:fill-image-name"] ?? "")?.get("xlink:href");
      const k = href === undefined ? "?" : this.number(cleanPath(href));
      if (typeof k === "number") return `background-image:url(odf-picture:${k});${g["style:repeat"] === "repeat" ? "" : "background-size:100% 100%;"}`;
    }
    return "";
  }

  private shape(n: Node): void {
    if (this.depth >= 60 || this.full()) return;
    this.depth++;
    this.shapeNode(n);
    this.depth--;
  }

  private shapeNode(n: Node): void {
    const { styles, scope } = this;
    if (n.name === "draw:g" || n.name === "draw:a" || n.name === "dr3d:scene") {
      for (const c of n.children) if (c.name.startsWith("draw:")) this.shape(c);
      return;
    }
    if (n.name === "draw:control") {
      this.html += `<span class="o" style="left:${css(n.get("svg:x")) ?? "0"};top:${css(n.get("svg:y")) ?? "0"}">`;
      this.control(n);
      this.html += "</span>";
      return;
    }
    const of = n.get("presentation:style-name");
    const family = of === undefined ? "graphic" : "presentation", name = of ?? n.get("draw:style-name") ?? "";
    const p = styles.properties(scope, family, name, true), g = p.graphic ?? NO_VALUES;
    const at = (a: string) => points(n.get(a)) ?? 0;
    const line = n.name === "draw:line" || n.name === "draw:connector" || n.name === "draw:measure";
    const x1 = at("svg:x1"), y1 = at("svg:y1"), x2 = at("svg:x2"), y2 = at("svg:y2");
    const x = line ? Math.min(x1, x2) : at("svg:x"), y = line ? Math.min(y1, y2) : at("svg:y");
    const w = line ? Math.abs(x1 - x2) : at("svg:width"), h = line ? Math.abs(y1 - y2) : at("svg:height");
    const transform = n.get("draw:transform");
    const place = !this.slide ? `width:${f2(w)}pt;min-height:${f2(h)}pt;`
      : transform === undefined ? `left:${f2(x)}pt;top:${f2(y)}pt;width:${f2(w)}pt;height:${f2(h)}pt;`
        : `left:0;top:0;width:${f2(w)}pt;height:${f2(h)}pt;transform-origin:0 0;transform:${cssTransform(transform)};`;
    const kind = this.slide ? "o" : "f";
    const box = n.child("draw:text-box");
    if (n.name === "draw:frame" && !box) {
      this.html += `<div class="${kind}" style="${place}">`;
      this.content(n);
      this.html += "</div>";
      return;
    }
    const stroke = color(g["svg:stroke-color"]) ?? "#3465a4", thick = Math.max(0.75, points(g["svg:stroke-width"]) ?? 0);
    const drawn = (g["draw:stroke"] ?? (line ? "solid" : "none")) !== "none";
    const type = n.child("draw:enhanced-geometry")?.get("draw:type") ?? "", path = n.get("svg:d") ?? "", dots = n.get("draw:points") ?? "";
    this.html += `<div class="${kind}" style="${place}`;
    if (line || path !== "" || dots !== "") {
      const solid = g["draw:fill"] === "solid" || (g["draw:fill"] === undefined && g["draw:fill-color"] !== undefined) ? color(g["draw:fill-color"]) ?? "none" : "none";
      const size = `0 0 ${f2(Math.max(w, 1))} ${f2(Math.max(h, 1))}`;
      const view = line ? size : n.get("svg:viewBox")?.replace(/[^0-9.\- ]/g, "") ?? size;
      const inner = line ? `<line x1="${f2(x1 - x)}" y1="${f2(y1 - y)}" x2="${f2(x2 - x)}" y2="${f2(y2 - y)}"`
        : path !== "" ? `<path d="${path.replace(/[^A-Za-z0-9 .,+\-\n]/g, "")}"`
          : `<${n.name === "draw:polygon" ? "polygon" : "polyline"} points="${dots.replace(/[^0-9.,\- \n]/g, "")}"`;
      this.html += `"><svg class="o" style="left:0;top:0;width:${f2(Math.max(w, 1))}pt;height:${f2(Math.max(h, 1))}pt;overflow:visible;max-width:none" viewBox="${view}" preserveAspectRatio="none">${inner} fill="${line || n.name === "draw:polyline" ? "none" : solid}" stroke="${drawn ? stroke : "none"}" stroke-width="${f2(thick)}pt" vector-effect="non-scaling-stroke"/></svg>`;
    } else {
      this.html += this.fill(g) + (drawn ? `border:${f2(thick)}pt solid ${stroke};` : "");
      if (n.name === "draw:ellipse" || n.name === "draw:circle" || /^(ellipse|mso-spt3|ooxml-ellipse)$|flowchart-connector$/.test(type)) this.html += "border-radius:50%;";
      else if (/^(mso-spt2|ooxml-roundRect)$|round-rect|alternate-process/.test(type)) this.html += "border-radius:12%;";
      this.html += '">';
    }
    const inside = (box ?? n).children.filter((c) => c.name.startsWith("text:") || c.name === "table:table");
    if (inside.some((c) => c.children.length > 0)) this.shapeText(n, inside, family, name, box !== undefined);
    this.html += "</div>";
  }

  private shapeText(n: Node, inside: Node[], family: string, name: string, box: boolean): void {
    const p = this.styles.properties(this.scope, family, name, true), g = p.graphic ?? NO_VALUES;
    const v = g["draw:textarea-vertical-align"] ?? (box ? "top" : "middle");
    const pad = (e: string, otherwise: string) => css(g[`fo:padding-${e}`] ?? g["fo:padding"]) ?? otherwise;
    const scale = (n.child("draw:enhanced-geometry") ? g["loext:fit-to-size-scale"] : undefined) ?? this.styles.style(this.scope, family, name)?.own.graphic?.["loext:fit-to-size-scale"] ?? g["draw:fit-to-size-scale"];
    const dark = (g["draw:fill"] ?? (g["draw:fill-color"] === undefined ? "none" : "solid")) === "solid" && isDark(color(g["draw:fill-color"]));
    const shrink = scale === undefined ? NaN : parseFloat(scale);
    this.html += `<div class="tx" style="justify-content:${v === "middle" ? "center" : v === "bottom" ? "flex-end" : "flex-start"};padding:${pad("top", ".125cm")} ${pad("right", ".25cm")} ${pad("bottom", ".125cm")} ${pad("left", ".25cm")};${Number.isFinite(shrink) ? `--z:${f2(between(shrink, 10, 100) / 100)};` : ""}${dark ? "color:#ffffff;" : ""}${this.styles.textCss({ ...p.text, "fo:background-color": undefined })}${textAlign(p.paragraph?.["fo:text-align"])}">`;
    const { label, outlineStyle, behind } = this;
    this.label = null;
    this.behind = p.text?.["fo:background-color"];
    // The text of an outline takes its size from the style of its level: "…-outline2" and so on.
    this.outlineStyle = n.get("presentation:class") === "outline" ? this.styles.outlineOf(this.scope, name) : null;
    this.blocks(inside);
    this.label = label;
    this.outlineStyle = outlineStyle;
    this.behind = behind;
    this.html += "</div>";
  }
}

/** rotate (a) translate (x y), in the order they are written */
function cssTransform(t: string): string {
  let angle = 0, x = 0, y = 0, skew = "";
  for (const m of t.slice(0, 1000).matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/g)) {
    const v = m[2]!.trim().split(/[\s,]+/);
    if (m[1] === "rotate") angle = -(decimal(v[0]) ?? 0);
    else if (m[1] === "translate") [x, y] = [points(v[0]) ?? 0, points(v[1]) ?? 0];
    else if (m[1] === "skewX") skew = ` skewX(${f2(-(decimal(v[0]) ?? 0))}rad)`;
  }
  return `translate(${f2(x)}pt,${f2(y)}pt) rotate(${general(angle, 5)}rad)${skew}`;
}

function fromBase64(s: string): Uint8Array {
  try {
    return Uint8Array.from(atob(s.replace(/[^A-Za-z0-9+/]/g, "")), (c) => c.charCodeAt(0));
  } catch {
    return new Uint8Array(0);
  }
}
