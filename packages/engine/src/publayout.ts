// Breaks the texts of a publication into lines: through linked frames and columns, around pictures, with lists, tabs and justified lines.
//
// Publisher does not store its lines, so they are made anew. The widths come from the fonts of the device, through `PubMeasurer`.

import { chooseFont, symbolOf, type FontChoice } from "./pubfonts";
import type { PubObstacle, PubParagraph, PubRun } from "./pubtypes";

export interface Ink { left: number; right: number; ascent: number; descent: number }
/** Measures text with the fonts at hand. `font` is a CSS font without its size; every result is for a size of 1. */
export interface PubMeasurer {
  width(text: string, font: string): number;
  /** Above and below the base line, for the font as a whole. */
  height(font: string): { ascent: number; descent: number };
  ink(text: string, font: string): Ink;
  has(family: string): boolean;
}

/** A piece of a line. Inches from the corner of its box, on the base line. */
export interface Piece {
  x: number;
  y: number;
  text: string;
  /** CSS font without the size. */
  font: string;
  size: number;
  run: PubRun;
  stretch: number;
  wordGap: number;
  width: number;
}
/** One column of a frame, or a cell. */
export interface LayoutBox {
  w: number;
  h: number;
  valign: "top" | "middle" | "bottom";
  obstacles: [number, number, number, number][];
  page: number;
  pieces: Piece[];
}

interface Token { kind: "word" | "space" | "tab" | "break"; text: string; run: PubRun; font: Face; width: number; joined: boolean }
interface Face { css: string; stretch: number; line: number; top: number; symbol: boolean }
interface Line { from: number; to: number; used: number }

/** Beside a picture there has to be this much room for a line, in inches. */
const GAP = 0.8;
/** Text this far below its last frame is off every page, in inches. */
const BEYOND = 60;
/** Measured texts that are kept. */
const MAX_KNOWN = 60_000;

const ROMAN: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
function roman(n: number): string {
  let s = "";
  for (const [v, t] of ROMAN) while (n >= v && s.length < 40) { s += t; n -= v; }
  return s;
}
const letters = (n: number): string => { let s = ""; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(97 + ((n - 1) % 26)) + s; return s; };
export function listNumber(n: number, kind: number): string {
  switch (kind) {
    case 1: return `${roman(n).toUpperCase()}.`;
    case 2: return `${roman(n)}.`;
    case 3: return `${letters(n).toUpperCase()}.`;
    case 4: return `${letters(n)}.`;
    case 0x16: return `${String(n).padStart(2, "0")}.`;
    default: return `${n}.`;
  }
}

/** A line may end after these signs of Chinese, Japanese and Korean; not before the ones in CLOSING. */
const WIDE = /[\u1100-\u11ff\u2e80-\u9fff\ua960-\ua97f\uac00-\ud7ff\uf900-\ufaff\uff00-\uffef]/;
const CLOSING = /[\u3001\u3002\uff0c\uff0e\uff1a\uff1b\uff1f\uff01\u300d\u300f\u3011\u3015\u3009\u300b\uff09\u30fc)\]}.,;:!?%]/;

export class TextLayout {
  /** Fonts of the file that are not on this device. */
  readonly missing = new Set<string>();
  private readonly fonts = new Map<string, FontChoice>();
  private readonly faces = new Map<string, Face>();
  private readonly known = new Map<string, number>();

  constructor(private readonly measure: PubMeasurer) {}

  choose(name: string): FontChoice {
    let f = this.fonts.get(name);
    if (!f) {
      this.fonts.set(name, (f = chooseFont(name, (n) => this.measure.has(n))));
      if (f.missing) this.missing.add(name.replace(/^@/, ""));
    }
    return f;
  }
  face(r: PubRun): Face {
    const key = `${r.font}|${r.bold}|${r.italic}|${r.smallCaps}|${r.stretch}`;
    let f = this.faces.get(key);
    if (!f) {
      const c = this.choose(r.font);
      const css = `${r.italic ? "italic " : ""}${r.smallCaps ? "small-caps " : ""}${r.bold || c.heavy ? "bold " : ""}|${c.css}`;
      const h = this.measure.height(css);
      const line = c.line ?? Math.max(0.9, Math.min(2, h.ascent + h.descent));
      this.faces.set(key, (f = { css, stretch: r.stretch * c.stretch, line, top: c.top ?? h.ascent + (line - h.ascent - h.descent) / 2, symbol: c.symbol }));
    }
    return f;
  }
  /** Width for a size of 1. */
  width(text: string, font: Face): number {
    const key = `${font.css}|${text}`;
    let w = this.known.get(key);
    if (w === undefined) {
      w = this.measure.width(text, font.css);
      if (this.known.size > MAX_KNOWN) this.known.clear();
      if (text.length < 60) this.known.set(key, w);
    }
    return w * font.stretch;
  }

  private tokens(p: PubParagraph, page: number): Token[] {
    const out: Token[] = [];
    let after = false; // a line may end here
    for (const run of p.runs) {
      const font = this.face(run);
      const size = this.size(run);
      let text = run.page ? String(page) : run.text;
      if (/[\uf000-\uf0ff]/.test(text) || font.symbol) text = Array.from(text, (c) => symbolOf(c.codePointAt(0)!, run.font) ?? c).join("");
      if (run.caps) text = text.toUpperCase();
      text = text.replace(/[\x01-\x08\x0e-\x1f\ufffe\uffff]/g, "");
      for (const part of text.match(/\n|\t| +|[^\n\t ]+/g) ?? []) {
        if (part === "\n" || part === "\t") {
          out.push({ kind: part === "\n" ? "break" : "tab", text: part, run, font, width: 0, joined: false });
          after = true;
        } else if (part[0] === " ") {
          out.push({ kind: "space", text: part, run, font, width: this.width(" ", font) * part.length * size, joined: false });
          after = true;
        } else for (const word of this.words(part)) {
          const shown = word.replace(/\u00ad/g, "");
          out.push({ kind: "word", text: shown, run, font, width: this.width(shown, font) * size, joined: !after });
          after = part.length > 400 || /[-\u2010\u2013\u2014\u200b/]$/.test(word) || WIDE.test(word[word.length - 1]!);
        }
      }
    }
    return out;
  }
  /** Pieces between which a line may end. */
  private words(text: string): string[] {
    if (text.length > 400) return text.match(/[^]{1,399}[^\ud800-\udbff]?/g) ?? []; // no word, whatever it is
    if (!/[-\u2010\u2013\u2014\u200b]/.test(text) && !WIDE.test(text)) return [text];
    const out: string[] = [];
    let word = "";
    const chars = Array.from(text);
    chars.forEach((c, i) => {
      word += c;
      const next = chars[i + 1];
      if (next === undefined) return;
      const dash = /[-\u2010\u2013\u2014]/.test(c) && word.length > 1 && !/[\d-]/.test(next);
      if (dash || c === "\u200b" || ((WIDE.test(c) || WIDE.test(next)) && !CLOSING.test(next) && !/[(\[{\u300c\u300e\uff08\u3010\u300a\u3008]/.test(c))) {
        out.push(word);
        word = "";
      }
    });
    if (word) out.push(word);
    return out;
  }
  private size(r: PubRun): number {
    return ((r.shift ? 0.66 : 1) * r.size) / 72;
  }

  /**
   * Puts paragraphs into boxes, one after the other. Gives how far the text runs past the last box, in inches, and the height that the text takes in it.
   */
  flow(paragraphs: PubParagraph[], boxes: LayoutBox[], scale: number): { over: number; height: number; lines: number } {
    let lines = 0;
    let b = 0, y = 0, bottom = 0;
    for (const x of boxes) x.pieces = [];
    const counters = new Map<number, number>();
    const next = (): boolean => {
      if (b + 1 >= boxes.length) return false;
      b++;
      y = 0;
      return true;
    };
    for (const [n, p] of paragraphs.entries()) {
      const box = (): LayoutBox => boxes[b]!;
      const tokens = this.tokens(p, box().page);
      const base = p.runs[p.runs.length - 1];
      if (!base) continue;
      if (y > 0 || n === 0) y += p.before * scale;
      let i = 0, first = true;
      const visible = tokens.some((t) => t.kind !== "break");
      let mark = "";
      if (p.number && visible) {
        const c = p.number.restart ?? (counters.get(p.number.kind) ?? 0) + 1;
        counters.set(p.number.kind, c);
        mark = listNumber(c, p.number.kind);
      } else if (visible && !p.number) counters.clear();
      if (p.bullet && visible) mark = symbolOf(p.bullet.char, p.bullet.font ?? (p.bullet.char < 0x100 && p.bullet.char > 0x7f ? "Symbol" : "")) ?? String.fromCodePoint(Math.min(p.bullet.char || 0x2022, 0x10ffff));

      // The mark stands where the first line begins, the text where the others do. A mark that needs more room pushes the text.
      const markRun: PubRun = { ...p.runs[0]!, ...(p.bullet?.font ? { font: p.bullet.font } : {}), italic: !p.bullet && p.runs[0]!.italic, underline: "none" };
      const markFont = this.face(markRun);
      const markWidth = mark ? this.width(mark, markFont) * (markRun.size / 72) * scale + 0.05 : 0;
      const markRoom = mark ? (p.align === "center" || p.align === "right" ? markWidth : Math.max(-p.first, markWidth)) : 0;

      // Big first letters
      let drop: { width: number; bottom: number } | null = null;
      const head = tokens[0];
      if (p.dropLines > 1 && head?.kind === "word") {
        const count = Math.min(Array.from(head.text).length, Math.max(1, p.dropLetters));
        const text = Array.from(head.text).slice(0, count).join(""), rest = Array.from(head.text).slice(count).join("");
        const small = this.size(head.run) * scale;
        const pitch = small * head.font.line * (p.exact ? 1 : p.spacing), size = ((p.dropLines - 1) * pitch) / 0.7 + small;
        const width = this.width(text, head.font) * size;
        if (y + p.dropLines * pitch > box().h + 0.02 && next()) y = 0;
        box().pieces.push({ x: p.left, y: y + head.font.top * small + (p.dropLines - 1) * pitch, text, font: head.font.css, size, run: head.run, stretch: head.font.stretch, wordGap: 0, width });
        tokens[0] = { ...head, text: rest, width: this.width(rest, head.font) * this.size(head.run) };
        drop = { width: width + 0.04, bottom: y + p.dropLines * pitch - 0.01 };
      }

      do {
        // The height of the line depends on what is in it: take what comes first, and look again when something larger follows.
        const measure = (from: number, to: number): { height: number; top: number; solid: number } => {
          let height = 0, top = 0, solid = 0;
          const add = (r: PubRun, f: Face) => {
            const s = (r.size / 72) * scale;
            const h = p.exact ? (p.spacing / 72) * scale : s * f.line * p.spacing;
            // Publisher adds the extra space of a line below its letters.
            const t = p.exact ? f.top * s + (h - f.line * s) / 2 : f.top * s;
            top = Math.max(top, t);
            height = Math.max(height, h);
            solid = Math.max(solid, Math.min(h, s * f.line)); // without the extra space, which may stick out of the frame
          };
          for (let k = from; k < to; k++) add(tokens[k]!.run, tokens[k]!.font);
          if (!height) add(base, this.face(base));
          return { height, top, solid };
        };
        let size = measure(i, Math.min(i + 1, tokens.length));
        let segments: { x: number; w: number; line: Line }[] = [];
        for (let tries = 0; ; tries++) {
          if (y + size.solid > box().h + 0.03 && (y > 0.001 || boxes[b + 1] !== undefined) && next()) {
            drop = null;
            continue;
          }
          const left = p.left + (first ? p.first : 0), right = p.right;
          const free = this.free(box(), y, y + size.height, left + (drop && y < drop.bottom ? drop.width : 0), right);
          segments = [];
          let at = i;
          for (const [x0, x1] of free) {
            const indent = first && !segments.length ? markRoom : 0;
            const line = this.fill(tokens, at, x1 - x0 - indent, scale, free.length > 1 || box().obstacles.length > 0, x0 + indent, p);
            if (!line) continue;
            segments.push({ x: x0 + indent, w: x1 - x0 - indent, line });
            at = line.to;
            if (at >= tokens.length || tokens[at - 1]?.kind === "break") break;
          }
          if (!segments.length && tokens.length > i) {
            // Nothing fits beside the pictures: go on below them.
            const edge = this.below(box(), y, y + size.height);
            if (edge !== null && tries < 200) {
              y = edge;
              continue;
            }
            const x0 = Math.min(left, box().w * 0.8), w = Math.max(0.05, box().w - x0 - Math.max(0, right));
            segments.push({ x: x0, w, line: this.fill(tokens, i, w, scale, false, x0, p)! });
            at = segments[0]!.line.to;
          }
          const real = measure(i, Math.max(at, i));
          if (real.height > size.height * 1.01 && tries < 6) {
            size = real;
            continue;
          }
          size = real.height ? real : size;
          break;
        }
        const target = box();
        const last = segments[segments.length - 1];
        const end = last ? last.line.to : i;
        const baseline = y + size.top;
        if (segments.length) lines++;
        if (first && mark) {
          const text = segments[0], loose = text && p.align !== "left" && p.align !== "justify";
          const rest = loose ? (text.w - text.line.used) * (p.align === "center" ? 0.5 : 1) : 0;
          target.pieces.push({ x: text ? text.x - markRoom + rest : p.left + p.first, y: baseline, text: mark, font: markFont.css, size: (markRun.size / 72) * scale, run: markRun, stretch: markFont.stretch, wordGap: 0, width: 0.1 });
        }
        for (const s of segments) this.place(target, tokens, s.line, s.x, s.w, baseline, p, scale, s === last && (end >= tokens.length || tokens[end - 1]?.kind === "break"));
        i = Math.max(end, tokens.length ? i + 1 : 0);
        if (end > i) i = end;
        y += size.height;
        if (b === boxes.length - 1) bottom = Math.max(bottom, y - size.height + size.solid);
        first = false;
        if (b === boxes.length - 1 && y > target.h + BEYOND) return { over: y - target.h, height: y, lines };
      } while (i < tokens.length);
      y += p.after * scale;
    }
    const target = boxes[boxes.length - 1]!;
    return { over: Math.max(0, bottom - target.h - 0.04), height: bottom, lines };
  }

  /** Free stretches of a line beside the pictures. */
  private free(box: LayoutBox, top: number, bottom: number, left: number, right: number): [number, number][] {
    let list: [number, number][] = [[Math.max(left, -0.5), box.w - Math.max(right, -0.5)]];
    for (const [x0, y0, x1, y1] of box.obstacles) {
      if (y1 <= top + 0.02 || y0 >= bottom - 0.02) continue;
      list = list.flatMap(([a, b]): [number, number][] => (x1 <= a || x0 >= b ? [[a, b]] : [[a, Math.min(b, x0)], [Math.max(a, x1), b]]));
    }
    return box.obstacles.length ? list.filter(([a, b]) => b - a > GAP) : list;
  }
  private below(box: LayoutBox, top: number, bottom: number): number | null {
    let edge: number | null = null;
    for (const [, y0, , y1] of box.obstacles) if (y1 > top + 0.02 && y0 < bottom - 0.02) edge = edge === null ? y1 : Math.min(edge, y1);
    return edge !== null && edge > top + 0.001 ? edge : null;
  }

  /** As many tokens as fit into `w`. Null: not even the first, and there is room elsewhere. */
  private fill(tokens: Token[], from: number, w: number, scale: number, elsewhere: boolean, x: number, p: PubParagraph): Line | null {
    let used = 0, solid = 0, to = from;
    let i = from;
    while (i < tokens.length) {
      const t = tokens[i]!;
      if (t.kind === "break") return { from, to: i + 1, used: solid };
      if (t.kind === "space") {
        used += t.width * scale;
        i++;
        if (used <= w) to = i;
        continue;
      }
      if (t.kind === "tab") {
        const stop = this.tab(x + used, p) - x;
        if (stop > w && i > from) break;
        used = Math.min(stop, w);
        solid = used;
        to = ++i;
        continue;
      }
      // A word goes on in the next run when nothing stands between them.
      let width = t.width, end = i + 1;
      while (tokens[end]?.kind === "word" && tokens[end]!.joined) width += tokens[end++]!.width;
      if (used + width * scale > w + 0.004) {
        if (to > from) break;
        if (elsewhere) return null;
        // A little too wide: the fonts here are to blame, not the author. The word stays whole and sticks out.
        if (width * scale < w * 1.25 && used === 0) return { from, to: this.blanks(tokens, end), used: width * scale };
        return this.cut(tokens, i, w - used, scale, from);
      }
      used += width * scale;
      solid = used;
      i = to = end;
    }
    // Blanks at the end belong to this line, so that the next one starts with a word.
    return { from, to: this.blanks(tokens, to), used: solid };
  }
  private blanks(tokens: Token[], i: number): number {
    while (tokens[i]?.kind === "space") i++;
    return i;
  }
  /** A word wider than the line is cut into two. */
  private cut(tokens: Token[], i: number, w: number, scale: number, from: number): Line {
    const t = tokens[i]!;
    const size = this.size(t.run);
    const chars = Array.from(t.text);
    let n = 0, used = 0;
    while (n < chars.length) {
      const c = this.width(chars[n]!, t.font) * size;
      if (n > 0 && (used + c) * scale > w) break;
      used += c;
      n++;
    }
    if (n < chars.length) {
      const [a, b] = [chars.slice(0, n).join(""), chars.slice(n).join("")];
      tokens.splice(i, 1, { ...t, text: a, width: used }, { ...t, text: b, width: this.width(b, t.font) * size, joined: false });
    }
    return { from, to: i + 1, used: used * scale };
  }

  /** The next tab stop, from the edge of the frame. */
  private tab(x: number, p: PubParagraph): number {
    const own = p.tabs.find((t) => t > x + 0.02);
    if (p.first < 0 && x < p.left - 0.02 && (own === undefined || own > p.left)) return p.left;
    return own ?? (Math.floor(x / 0.5 + 0.05) + 1) * 0.5;
  }

  private place(box: LayoutBox, tokens: Token[], line: Line, x: number, w: number, baseline: number, p: PubParagraph, scale: number, last: boolean): void {
    let end = line.to;
    while (end > line.from && (tokens[end - 1]!.kind === "space" || tokens[end - 1]!.kind === "break")) end--;
    const rest = w - line.used;
    let lastTab = -1, gaps = 0;
    for (let i = line.from; i < end; i++) if (tokens[i]!.kind === "tab") { lastTab = i; gaps = 0; } else if (tokens[i]!.kind === "space") gaps += tokens[i]!.text.length;
    const spread = p.align === "justify" && !last && gaps > 0 && rest > 0 && rest < w * 0.6 ? rest / gaps : 0;
    let at = x + (p.align === "center" ? rest / 2 : p.align === "right" ? rest : 0);
    let open: Piece | null = null;
    for (let i = line.from; i < end; i++) {
      const t = tokens[i]!;
      if (t.kind === "tab") {
        at = Math.max(at, this.tab(at, p));
        open = null;
        continue;
      }
      const gap = i > lastTab ? spread : 0;
      const width = t.width * scale + (t.kind === "space" ? gap * t.text.length : 0);
      if (open && open.run === t.run && open.wordGap === gap) {
        open.text += t.text;
        open.width += width;
      } else {
        const size = this.size(t.run) * scale, full = (t.run.size / 72) * scale;
        open = { x: at, y: baseline - (t.run.shift > 0 ? 0.34 * full : t.run.shift < 0 ? -0.12 * full : 0), text: t.text, font: t.font.css, size, run: t.run, stretch: t.font.stretch, wordGap: gap, width };
        box.pieces.push(open);
      }
      at += width;
    }
  }

  /**
   * Lays out one story. When it does not fit, the letters are made a little smaller, because the fonts here may be wider than those of the
   * author; then the text goes over the pictures. Gives true when it still runs past its frame.
   */
  story(paragraphs: PubParagraph[], boxes: LayoutBox[]): boolean {
    const long = paragraphs.reduce((n, p) => n + p.runs.reduce((m, r) => m + r.text.length, 0), 0) > 60_000;
    let r = this.flow(paragraphs, boxes, 1);
    const room = boxes.reduce((n, b) => n + b.h, 0);
    /** Smaller letters down to `limit`, where that can help at all. */
    const shrink = (limit: number): void => {
      if (r.lines < 2 || r.over > 1.5 * room + 0.5) return;
      for (let scale = 1; r.over > 0 && scale > limit;) {
        scale -= long ? 0.05 : 0.02;
        r = this.flow(paragraphs, boxes, scale);
      }
    };
    if (r.over > 0) {
      shrink(0.86);
      // A little too much is better than letters behind the pictures.
      const wraps = boxes.map((b) => b.obstacles);
      if (wraps.some((o) => o.length) && (r.over > 0.1 * room || r.lines === 1)) {
        for (const b of boxes) b.obstacles = [];
        r = this.flow(paragraphs, boxes, 1);
        const single = r.lines === 1;
        shrink(0.9);
        if (r.over > 0 && !single) {
          boxes.forEach((b, i) => (b.obstacles = wraps[i]!));
          r = this.flow(paragraphs, boxes, 1);
        }
      } else if (r.over > 0.1 * room) r = this.flow(paragraphs, boxes, 1);
    }
    if (boxes.length === 1 && boxes[0]!.valign !== "top") {
      const b = boxes[0]!;
      // Text that is far too long starts at the top of its frame, or its first lines would be off the page.
      const shift = Math.max((b.h - r.height) * (b.valign === "middle" ? 0.5 : 1), Math.min(0.12, b.h) * -1);
      if (!b.obstacles.length || shift < 0) for (const p of b.pieces) p.y += shift;
    }
    return r.over > 0.05;
  }
}

/** The pictures that a column of a frame has to flow around, from the corner of the column. */
export function obstacles(list: PubObstacle[], x: number, y: number, w: number, h: number, front: (id: number) => boolean): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const o of list) {
    if (!front(o.id)) continue; // only what lies on top of the text pushes it aside
    const a: [number, number, number, number] = [o.x - o.left - x, o.y - o.top - y, o.x + o.w + o.right - x, o.y + o.h + o.bottom - y];
    if (a[2] <= 0.02 || a[0] >= w - 0.02 || a[3] <= 0 || a[1] >= h) continue;
    if (a[0] <= 0.05 && a[2] >= w - 0.05 && a[1] <= 0.05 && a[3] >= h * 0.6) continue; // covers the frame: a background
    out.push(a);
  }
  return out;
}
