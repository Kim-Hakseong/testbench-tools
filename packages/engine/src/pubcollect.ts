/*
 * Puts the objects of a Publisher file together into pages. A port to TypeScript of parts of libmspub: MSPUBCollector.cpp, ShapeGroupElement.cpp,
 * Fill.cpp, Dash.cpp, ColorReference.cpp. Copyright the libmspub contributors, https://git.libreoffice.org/libmspub
 * Changed: gives a list of things to draw; linked frames, text wrap, lists, cropped pictures, table rules and WordArt are new.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { around, CLOUD, EMU, flip, IDENTITY, isIdentity, isRectangle, move, multiply, outline, pathBox, shapeTable, turn, type Box, type Matrix } from "./pubshape";
import type { ShapeTable } from "./pubtables";
import {
  addPubNote, type PubDocument, type PubFill, type PubImage, type PubItem, type PubNote, type PubObstacle, type PubPage, type PubParagraph, type PubRule, type PubRun, type PubStroke,
} from "./pubtypes";

export type Rgb = [number, number, number];
/** A colour as the file has it, and the colour it is a shade of. */
export interface ColorRef { base: number; color: number }
export const colorRef = (color: number, base = color): ColorRef => ({ base, color });

export interface CharStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: PubRun["underline"];
  /** Points. */
  size?: number;
  color: number;
  font?: number;
  shift: 0 | 1 | -1;
  outline?: boolean;
  shadow?: boolean;
  smallCaps?: boolean;
  caps?: boolean;
  stretch?: number;
}
export const plainStyle = (): CharStyle => ({ color: -1, shift: 0 });

export interface ParaStyle {
  align?: PubParagraph["align"];
  charStyle?: number;
  spacing?: { value: number; exact: boolean };
  before?: number;
  after?: number;
  first?: number;
  left?: number;
  right?: number;
  list?: { bullet: number; font?: number } | { kind: number; restart: number | null };
  tabs: number[];
  dropLines?: number;
  dropLetters?: number;
}
export interface RawSpan { bytes: Uint8Array; style: CharStyle }
export interface RawParagraph { spans: RawSpan[]; style: ParaStyle }

export interface Line { color: ColorRef; width: number; exists: boolean }
export type Fill =
  | { kind: "solid"; color: ColorRef; opacity: number }
  | { kind: "gradient"; type: number; angle: number; to: [number, number, number, number]; stops: { color: ColorRef; at: number; opacity: number }[] }
  | { kind: "picture"; image: number; tile: boolean; fg?: ColorRef; bg?: ColorRef };
export interface Cell { row: number; toRow: number; column: number; toColumn: number }
export interface Table { rows: number[]; columns: number[]; cells: Cell[] }
export interface RawRule { type: number; cell: number; row: number; column: number; toRow: number; toColumn: number; color: ColorRef; width: number }
export interface WordArt { text: string; font: string; size: number; bold: boolean; italic: boolean; vertical: boolean; align: number }

/** EMU from the middle of the page. */
export type Corners = [number, number, number, number];
export const arrange = (x0: number, y0: number, x1: number, y1: number): Corners => [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];

export class Shape {
  type?: number;
  cropType?: number;
  image?: number;
  borderArt?: number;
  corners?: Corners;
  lines: Line[] = [];
  text?: number;
  adjust = new Map<number, number>();
  rotation = 0;
  mirror: [boolean, boolean] = [false, false];
  margins: Corners = [0, 0, 0, 0];
  hasMargins = false;
  inside = false;
  fill?: Fill;
  custom?: ShapeTable;
  stretchArt = false;
  back?: ColorRef;
  dash?: { gap: number; dots: { length: number; count: number }[]; round: boolean };
  table?: Table;
  columns = 1;
  gap = 0;
  begin = 0;
  end = 0;
  valign: "top" | "middle" | "bottom" = "top";
  recolor?: ColorRef;
  shadow?: { type: number; x: number; y: number; opacity: number; color: ColorRef };
  brightness = 0;
  contrast = 0;
  chain = 0;
  clear = false;
  flow: 0 | 1 | 2 = 0;
  wrapDistance: Corners = [114300, 0, 114300, 0];
  crop: Corners = [0, 0, 0, 0];
  wraps: number[] = [];
  wordart?: WordArt;
  constructor(readonly id: number) {}
}

/** Speech bubbles, by the shape of their body: rectangle, rounded, ellipse, cloud. */
const CALLOUTS: Record<number, number> = { 61: 1, 62: 2, 63: 3, 106: CLOUD };
/** Shapes without a table of their own, and the ones that come close. */
const SIMILAR: Record<number, number> = { 14: 13, 18: 3, 44: 41, 45: 42, 46: 43, 47: 41, 48: 42, 49: 43, 50: 41, 51: 42, 52: 43, 107: 54, 108: 53, 178: 41, 179: 41, 180: 41, 181: 41 };

interface Group { id: number; children: Group[] | null; parent: Group | null }

const MAX_ITEMS = 30_000;
/** Border art is one small picture over and over. */
const MAX_BORDER_PICTURES = 1500;
const MAX_CELLS = 20_000;
const inches = (v: number): number => v / EMU;

export const hex = (c: Rgb): string => `#${c.map((v) => Math.max(0, Math.min(255, Math.floor(v))).toString(16).padStart(2, "0")).join("")}`;

/** The pictures at `offsets` belong to one kind of border: corner, side, corner … */
interface BorderArt { images: number[]; offsets: number[] }

export class Collector {
  readonly notes: PubNote[] = [];
  readonly images: PubImage[] = [];
  readonly borderImages: PubImage[] = [];
  readonly borderArts: BorderArt[] = [];
  readonly shapes = new Map<number, Shape>();
  readonly palette: Rgb[] = [];
  readonly textColors: ColorRef[] = [];
  readonly fonts: string[] = [];
  readonly charStyles: CharStyle[] = [];
  readonly paraStyles: ParaStyle[] = [];
  readonly texts = new Map<number, RawParagraph[]>();
  readonly cellEnds = new Map<number, number[]>();
  readonly masters = new Set<number>();
  readonly masterOf = new Map<number, number>();
  readonly backgrounds = new Map<number, number>();
  readonly pageOf = new Map<number, number>();
  readonly pageOrder: number[] = [];
  readonly rules = new Map<number, RawRule[]>();
  /** Page number in the file, and what stands on the page. */
  readonly pages = new Map<number, Group[]>();
  width = 0;
  height = 0;
  /** Reads the bytes of a text. */
  decode: (bytes: Uint8Array) => string = (b) => {
    let s = "";
    for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode(b[i]! | (b[i + 1]! << 8));
    return s;
  };

  private readonly top: Group[] = [];
  private group: Group | null = null;

  shape(id: number): Shape {
    let s = this.shapes.get(id);
    if (!s) this.shapes.set(id, (s = new Shape(id)));
    return s;
  }
  addPage(id: number): void {
    if (this.width > 0 && this.height > 0 && !this.pages.has(id)) this.pages.set(id, []);
  }
  beginGroup(): void {
    const g: Group = { id: 0, children: [], parent: this.group };
    (this.group ? this.group.children! : this.top).push(g);
    this.group = g;
  }
  endGroup(): void {
    this.group = this.group?.parent ?? null;
  }
  nameGroup(id: number): void {
    if (this.group) this.group.id = id;
  }
  place(id: number): void {
    (this.group ? this.group.children! : this.top).push({ id, children: null, parent: this.group });
  }

  // ---- colours -------------------------------------------------------------

  private plainColor(c: number): Rgb {
    if (c >>> 24 === 0x08) return this.palette[c & 0xffffff] ?? [0, 0, 0];
    return [c & 0xff, (c >>> 8) & 0xff, (c >>> 16) & 0xff];
  }
  color(ref: ColorRef): Rgb {
    if (ref.color >>> 24 !== 0x10) return this.plainColor(ref.color);
    const c = this.plainColor(ref.base);
    const share = ((ref.color >>> 16) & 0xff) / 255;
    switch ((ref.color >>> 8) & 0xff) {
      case 1: return c.map((v) => Math.floor(v * share)) as Rgb;
      case 2: return c.map((v) => Math.floor(v + (255 - v) * (1 - share))) as Rgb;
      default: return [0, 0, 0];
    }
  }

  // ---- text ----------------------------------------------------------------

  private run(text: string, style: CharStyle, base: CharStyle): PubRun {
    const color = this.textColors[style.color] ?? this.textColors[base.color];
    const font = this.fonts[style.font ?? -1] ?? this.fonts[base.font ?? -1] ?? this.fonts[0] ?? "Times New Roman";
    return {
      text, font, size: Math.min(4000, Math.max(0.5, style.size ?? base.size ?? 10)),
      bold: style.bold ?? base.bold ?? false, italic: style.italic ?? base.italic ?? false,
      color: color ? hex(this.color(color)) : "#000000",
      underline: style.underline ?? base.underline ?? "none", shift: style.shift,
      smallCaps: style.smallCaps ?? base.smallCaps ?? false, caps: style.caps ?? base.caps ?? false,
      shadow: style.shadow ?? base.shadow ?? false, outline: style.outline ?? base.outline ?? false,
      stretch: Math.min(6, Math.max(0.1, style.stretch ?? base.stretch ?? 1)),
      ...(text === "#" ? { page: true } : {}),
    };
  }

  paragraph(raw: RawParagraph): PubParagraph {
    const { style } = raw;
    // A paragraph that names no style has the first one, “Normal”.
    const base = this.paraStyles[style.charStyle ?? 0] ?? { tabs: [] };
    const chars = this.charStyles[style.charStyle ?? 0] ?? plainStyle();
    const runs: PubRun[] = [];
    for (const span of raw.spans) {
      const text = this.decode(span.bytes).replace(/[\r\0]/g, "").replace(/[\v\u2028]/g, "\n");
      const run = this.run(text, span.style, chars);
      if (text || (span === raw.spans[raw.spans.length - 1] && !runs.length)) runs.push(run);
    }
    const spacing = style.spacing ?? base.spacing ?? { value: 1, exact: false };
    const list = style.list ?? base.list;
    const length = (v: number | undefined): number => inches(v ?? 0);
    return {
      runs, align: style.align ?? base.align ?? "left", spacing: spacing.value, exact: spacing.exact,
      before: length(style.before ?? base.before), after: length(style.after ?? base.after), first: length(style.first ?? base.first),
      left: length(style.left ?? base.left), right: length(style.right ?? base.right),
      bullet: list && "bullet" in list ? { char: list.bullet, font: this.fonts[list.font ?? -1] ?? null } : null,
      number: list && "kind" in list ? list : null,
      tabs: (style.tabs.length ? style.tabs : base.tabs).map(inches),
      dropLines: style.dropLines ?? base.dropLines ?? 0, dropLetters: style.dropLetters ?? base.dropLetters ?? 0,
    };
  }

  /** The paragraphs of each cell of a table. `ends` counts characters. */
  private cellTexts(text: RawParagraph[], ends: number[]): PubParagraph[][] {
    const out: PubParagraph[][] = [];
    let cell: PubParagraph[] = [];
    let at = 1;
    for (const p of text) {
      if (out.length >= ends.length) break;
      cell.push(this.paragraph(p));
      for (const s of p.spans) at += this.decode(s.bytes).length;
      if (at >= ends[out.length]!) {
        out.push(cell);
        cell = [];
      }
    }
    if (cell.length && out.length < ends.length) out.push(cell);
    return out;
  }

  // ---- drawing -------------------------------------------------------------

  private box(c: Corners): Box {
    return { x: this.width / 2 + inches(c[0]), y: this.height / 2 + inches(c[1]), w: inches(c[2] - c[0]), h: inches(c[3] - c[1]) };
  }

  private fill(f: Fill | undefined): PubFill | null {
    if (!f) return null;
    if (f.kind === "solid") return { kind: "solid", color: hex(this.color(f.color)), opacity: f.opacity };
    if (f.kind === "picture") {
      if (!this.images[f.image - 1]) return null;
      return { kind: "picture", image: f.image - 1, tile: f.tile, pattern: f.fg && f.bg ? { fg: this.color(f.fg), bg: this.color(f.bg) } : null };
    }
    const [l, t, r, b] = f.to;
    const corner = l > 0.5 && t > 0.5 && r > 0.5 && b > 0.5 ? "bottom-right" : l < 0.5 && t < 0.5 && r < 0.5 && b < 0.5 ? "top-left"
      : l > 0.5 && t < 0.5 && r > 0.5 && b < 0.5 ? "top-right" : l < 0.5 && t > 0.5 && r < 0.5 && b > 0.5 ? "bottom-left" : null;
    return {
      kind: "gradient", shape: f.type === 5 ? "center" : f.type === 6 ? "shape" : "linear", angle: -f.angle, corner: f.type === 5 ? corner : null,
      stops: f.stops.map((s) => ({ at: Math.min(1, Math.max(0, s.at / 100)), color: hex(this.color(s.color)), opacity: s.opacity })),
    };
  }

  private stroke(s: Shape, line: Line): PubStroke {
    const width = inches(line.width);
    const dash: number[] = [];
    if (s.dash) for (const d of s.dash.dots) for (let i = 0; i < d.count; i++) dash.push(d.length || width, s.dash.gap);
    return { color: hex(this.color(line.color)), width, dash: dash.length ? dash : null, round: s.dash?.round ?? false, begin: s.begin, end: s.end };
  }

  /** What one object draws. `m` turns and mirrors it around its own middle. */
  private paint(s: Shape, m: Matrix, items: PubItem[]): void {
    const corners = s.corners ?? [0, 0, 0, 0];
    const type = s.cropType ?? s.type ?? 1;
    const callout = s.custom ? undefined : CALLOUTS[type];
    const table = s.custom ?? shapeTable(callout ?? type) ?? (type === 0 ? null : shapeTable(SIMILAR[type] ?? 1));
    const adjust = [...(table?.a ?? [])];
    if (callout === undefined) for (const [i, v] of s.adjust) adjust[i] = v; // in a speech bubble they say where the tip is
    for (let i = 0; i < adjust.length; i++) adjust[i] ??= 0;
    const id = s.id;
    const box = this.box(corners);
    const turned = (b: Box): Matrix | null => (isIdentity(m) ? null : around(m, b.x + b.w / 2, b.y + b.h / 2));
    const rgb = (c: ColorRef | undefined): Rgb | null => (c ? this.color(c) : null);
    const shadow = s.shadow && s.shadow.type <= 1
      ? { x: inches(s.shadow.x), y: inches(s.shadow.y), color: hex(this.color(s.shadow.color)), opacity: Math.min(1, Math.max(0, s.shadow.opacity)) } : null;
    if (s.shadow && !shadow) addPubNote(this.notes, "shadow");
    const lineShown = s.lines.some((l) => l.exists);

    if (s.wordart) {
      const first = s.lines.find((l) => l.exists);
      items.push({ kind: "wordart", id, x: box.x, y: box.y, w: box.w, h: box.h, matrix: turned(box), type, ...s.wordart, fill: this.fill(s.fill), stroke: first ? this.stroke(s, first) : null, shadow });
      if (s.text === undefined) return;
    }
    const art = s.borderArt !== undefined && s.lines.length > 0 ? this.borderArts[s.borderArt] ?? null : null;
    const fill = s.wordart ? null : this.fill(s.image !== undefined ? { kind: "picture", image: s.image, tile: false } : s.fill);
    if (s.image !== undefined && !fill) addPubNote(this.notes, "missing-picture", 1);
    const shape = (path: Box, look: { fill?: PubFill | null; stroke?: PubStroke | null }, closed: boolean): void => {
      const o = table && outline(table, adjust, path, m, closed);
      if (!o) return;
      items.push({
        kind: "shape", id, path: o.path, box: pathBox(o.path), fill: look.fill ?? null, stroke: look.stroke ?? null,
        crop: s.crop.some((v) => v) ? (s.crop.map((v) => v / 65536) as Corners) : null, recolor: rgb(s.recolor), brightness: s.brightness, contrast: s.contrast,
        shadow: look.fill ? shadow : null, frame: [path.x, path.y, path.w, path.h], matrix: turned(path), ...(s.clear && look.fill ? { clear: true } : {}),
      });
    };
    if (fill) {
      const inner = { ...box };
      if (art) {
        const w = inches(s.lines[0]!.width);
        if (box.h > 2 * w && box.w >= 2 * w) Object.assign(inner, { x: box.x + w, y: box.y + w, w: box.w - 2 * w, h: box.h - 2 * w });
      }
      shape(inner, { fill }, true);
    }
    if (callout !== undefined && table) this.tail(s, type, table, m, box, fill, lineShown ? this.stroke(s, s.lines[0]!) : null, items);
    if (art) this.border(s, art, box, items);
    else if (lineShown && !s.wordart) this.outlines(s, type, table, adjust, m, box, shape, items);

    if (s.text === undefined) return;
    const text = this.texts.get(s.text);
    if (!text) return;
    const angle = (s.mirror[0] !== s.mirror[1] ? -s.rotation : s.rotation) + (s.mirror[1] ? 180 : 0);
    if (s.table && s.table.rows.length * s.table.columns.length <= MAX_CELLS) {
      const texts = this.cellTexts(text, this.cellEnds.get(s.text) ?? []);
      const { rows, columns } = s.table;
      const last = new Map(s.table.cells.map((c, i) => [`${c.row},${c.column}`, i]));
      items.push({
        kind: "table", id, x: box.x, y: box.y, w: box.w, h: box.h, angle, rows: rows.map(inches), columns: columns.map(inches),
        // Cells that were joined leave their old entries behind: the last one at a place counts.
        cells: s.table.cells.flatMap((c, i) => (last.get(`${c.row},${c.column}`) === i && c.toRow < rows.length && c.toColumn < columns.length && c.row <= c.toRow && c.column <= c.toColumn
          ? [{ row: c.row, column: c.column, rows: c.toRow - c.row + 1, columns: c.toColumn - c.column + 1, text: texts[i] ?? [] }] : [])),
        rules: (this.rules.get(id) ?? []).flatMap((r): PubRule[] => {
          const look = { color: hex(this.color(r.color)), width: inches(r.width) };
          const c = r.type === 0 ? s.table!.cells[r.cell] : undefined;
          if (r.type === 0) return c && c.toRow < rows.length && c.toColumn < columns.length ? [{ kind: "fill", row: c.row, column: c.column, toRow: c.toRow + 1, toColumn: c.toColumn + 1, ...look }] : [];
          if (Math.max(r.row, r.toRow) > rows.length || Math.max(r.column, r.toColumn) > columns.length) return [];
          return [{ kind: r.type === 1 ? "row" : "column", row: r.row, column: r.column, toRow: r.toRow, toColumn: r.toColumn, ...look }];
        }),
      });
      return;
    }
    const inner = isRectangle(type) && !art ? this.fudged(corners, s, -1) : art ? this.fudged(corners, s, 0) : corners;
    const b = this.box(inner);
    const wrap: PubObstacle[] = [];
    for (const other of s.wraps.slice(0, 200)) {
      const o = this.shapes.get(other);
      if (!o?.corners) continue;
      const c = this.box(o.corners);
      wrap.push({ id: other, ...c, left: inches(o.wrapDistance[0]), top: inches(o.wrapDistance[1]), right: inches(o.wrapDistance[2]), bottom: inches(o.wrapDistance[3]) });
    }
    items.push({
      kind: "text", id, x: b.x, y: b.y, w: b.w, h: b.h, angle: ((angle % 360) + 360) % 360, padding: s.margins.map(inches) as Corners, valign: s.valign,
      columns: Math.min(63, Math.max(1, s.columns)), gap: s.columns > 1 ? inches(s.gap) || 0.08 : 0, story: s.text, chain: s.chain, wrap, flow: s.flow,
    });
  }

  /** The pointer of a speech bubble, or the small clouds of a thought. The body is drawn again without its line, so that no seam shows. */
  private tail(s: Shape, type: number, table: ShapeTable, m: Matrix, box: Box, fill: PubFill | null, stroke: PubStroke | null, items: PubItem[]): void {
    const tip = [(s.adjust.get(0) ?? 1350) / 21600, (s.adjust.get(1) ?? 25920) / 21600] as const;
    const X = (u: number): number => box.x + u * box.w, Y = (v: number): number => box.y + v * box.h;
    if (tip.some((v) => Math.abs(v) > 20)) return;
    const turned = around(m, box.x + box.w / 2, box.y + box.h / 2);
    const put = (points: [number, number][], look: { fill: PubFill | null; stroke: PubStroke | null }): void => {
      const path = [...points.flatMap(([x, y], i) => [i ? "L" : "M", turned[0] * x + turned[2] * y + turned[4], turned[1] * x + turned[3] * y + turned[5]]), "Z"];
      items.push({ kind: "shape", id: s.id, path, box: pathBox(path), ...look, crop: null, recolor: null, brightness: 0, contrast: 0, shadow: null, frame: [box.x, box.y, box.w, box.h], matrix: null });
    };
    const [dx, dy] = [tip[0] - 0.5, tip[1] - 0.5];
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= 0.5) return;
    if (type === 106) {
      for (const [t, r] of [[0.62, 0.09], [0.8, 0.06], [0.95, 0.04]] as const) {
        const reach = 0.5 / Math.max(Math.abs(dx), Math.abs(dy)), at = reach + (1 - reach) * (t - 0.5) * 2, size = r * Math.min(box.w, box.h);
        put(Array.from({ length: 24 }, (_, i) => [X(0.5 + dx * at) + size * Math.cos((i * Math.PI) / 12), Y(0.5 + dy * at) + size * 0.7 * Math.sin((i * Math.PI) / 12)]), { fill, stroke });
      }
      return;
    }
    // Two feet on the side that faces the tip
    const upright = Math.abs(dy) >= Math.abs(dx), near = type === 63 ? 0.32 : 0.499, foot = (upright ? dx : dy) < 0 ? -0.2 : 0.2;
    const edge = Math.sign(upright ? dy : dx) * near;
    const feet: [number, number][] = [foot - 0.12, foot + 0.12].map((f) => (upright ? [X(0.5 + f), Y(0.5 + edge)] : [X(0.5 + edge), Y(0.5 + f)]));
    put([feet[0]!, [X(tip[0]), Y(tip[1])], feet[1]!], { fill, stroke });
    const body = fill && outline(table, table.a, box, m, true);
    if (body) items.push({ kind: "shape", id: s.id, path: body.path, box: pathBox(body.path), fill, stroke, crop: null, recolor: null, brightness: 0, contrast: 0, shadow: null, frame: [box.x, box.y, box.w, box.h], matrix: turned });
    const inner = (p: [number, number]): [number, number] => [p[0] + (X(0.5) - p[0]) * 0.1, p[1] + (Y(0.5) - p[1]) * 0.1];
    const w = stroke ? stroke.width / 2 : 0;
    const side = upright ? [Math.min(box.w * 0.05, w + 0.003), 0] : [0, Math.min(box.h * 0.05, w + 0.003)];
    const toTip = (p: [number, number], sign: number): [number, number] => [p[0] + side[0]! * sign + (X(tip[0]) - p[0]) * 0.03, p[1] + side[1]! * sign + (Y(tip[1]) - p[1]) * 0.03];
    if (fill) put([inner(feet[0]!), toTip(feet[0]!, 1), toTip(feet[1]!, -1), inner(feet[1]!)], { fill, stroke: null });
  }

  /** The box with half of its lines added (1) or taken away (-1). */
  private fudged(c: Corners, s: Shape, sign: 1 | -1 | 0): Corners {
    if (s.inside || !s.lines.length || !sign) return c;
    const half = (i: number): number => Math.floor((s.lines[i]?.width ?? 0) / 2);
    const [t, r, b, l] = [half(0), half(1), half(2), half(3)];
    if (sign > 0) return [c[0] - l, c[1] - t, c[2] + r, c[3] + b];
    const out: Corners = [...c];
    if (out[2] - out[0] > l) out[0] += l;
    if (out[2] - out[0] > r) out[2] -= r;
    if (out[3] - out[1] > t) out[1] += t;
    if (out[3] - out[1] > b) out[3] -= b;
    return out;
  }

  private outlines(s: Shape, type: number, table: ShapeTable | null, adjust: number[], m: Matrix, box: Box, shape: (b: Box, look: { stroke: PubStroke }, closed: boolean) => void, items: PubItem[]): void {
    const rectangle = isRectangle(type);
    const same = s.lines.every((l) => l.color.color === s.lines[0]!.color.color && l.color.base === s.lines[0]!.color.base && l.width === s.lines[0]!.width && l.exists === s.lines[0]!.exists);
    const b = rectangle ? this.box(this.fudged(s.corners ?? [0, 0, 0, 0], s, 1)) : box;
    if (same || !table || table.e) {
      if (s.lines[0]!.exists) shape(b, { stroke: this.stroke(s, s.lines[0]!) }, !table?.e);
      return;
    }
    // Sides of different looks: one line each, moved inward by half its width.
    const o = outline(table, adjust, b, IDENTITY, true);
    if (!o?.corners) return;
    const turned = around(m, b.x + b.w / 2, b.y + b.h / 2);
    for (const i of rectangle ? [3, 1, 0, 2] : o.corners.map((_, k) => k)) {
      const from = o.corners[i], to = o.corners[i + 1];
      const line = s.lines[Math.min(i, s.lines.length - 1)]!;
      if (!from || !to || !line.exists) continue;
      const half = inches(line.width) / 2;
      const [dx, dy] = rectangle ? [[0, half], [-half, 0], [0, -half], [half, 0]][i]! as [number, number] : [0, 0];
      const at = (p: [number, number]): [number, number] => [turned[0] * (p[0] + dx) + turned[2] * (p[1] + dy) + turned[4], turned[1] * (p[0] + dx) + turned[3] * (p[1] + dy) + turned[5]];
      const path = ["M", ...at(from), "L", ...at(to)];
      items.push({ kind: "shape", id: s.id, path, box: pathBox(path), fill: null, stroke: this.stroke(s, line), crop: null, recolor: null, brightness: 0, contrast: 0, shadow: null, frame: [b.x, b.y, b.w, b.h], matrix: null });
    }
  }

  /** A border made of small pictures: four corners, and the sides between them. */
  private border(s: Shape, art: BorderArt, box: Box, items: PubItem[]): void {
    const size = inches(s.lines[0]!.width);
    if (!(size > 0) || !art.offsets.length) return;
    const across = Math.floor(box.w / size + 1e-9), down = Math.floor(box.h / size + 1e-9);
    if (across < 2 || down < 2 || across + down > MAX_BORDER_PICTURES) return;
    const ordered = [...art.offsets].sort((a, b) => a - b);
    const picture = (i: number): number | undefined => art.images[ordered.indexOf(art.offsets[Math.min(i, art.offsets.length - 1)]!)];
    const recolor = s.back ? this.color(s.back) : null;
    const put = (i: number, x: number, y: number, w: number, h: number): void => {
      const image = picture(i);
      if (image === undefined || x + w < 0 || x > this.width || y + h < 0 || y > this.height) return;
      items.push({ kind: "picture", id: s.id, image, x, y, w, h, recolor });
    };
    // The four sides are white below the pictures.
    for (const [x, y, w, h] of [[box.x, box.y, box.w, size], [box.x + box.w - size, box.y, size, box.h], [box.x, box.y + box.h - size, box.w, size], [box.x, box.y, size, box.h]] as [number, number, number, number][]) {
      const path = ["M", x, y, "L", x + w, y, "L", x + w, y + h, "L", x, y + h, "Z"];
      items.push({ kind: "shape", id: s.id, path, box: [x, y, x + w, y + h], fill: { kind: "solid", color: "#ffffff", opacity: 1 }, stroke: null, crop: null, recolor: null, brightness: 0, contrast: 0, shadow: null, frame: [x, y, w, h], matrix: null });
    }
    const nx = s.stretchArt ? Math.floor(0.5 + (box.w - 2 * size) / size) : across - 2, ny = s.stretchArt ? Math.floor(0.5 + (box.h - 2 * size) / size) : down - 2;
    const w = s.stretchArt ? (box.w - 2 * size) / nx : size, h = s.stretchArt ? (box.h - 2 * size) / ny : size;
    const padX = s.stretchArt ? 0 : (box.w - across * size) / (across - 1), padY = s.stretchArt ? 0 : (box.h - down * size) / (down - 1);
    const right = box.x + box.w - size, bottom = box.y + box.h - size;
    const stepX = (i: number): number => (s.stretchArt ? size + i * w : (i + 1) * (size + padX)), stepY = (i: number): number => (s.stretchArt ? size + i * h : (i + 1) * (size + padY));
    put(0, box.x, box.y, size, size);
    for (let i = 0; i < nx; i++) put(1, box.x + stepX(i), box.y, w, size);
    put(2, right, box.y, size, size);
    for (let i = 0; i < ny; i++) put(3, right, box.y + stepY(i), size, h);
    put(4, right, bottom, size, size);
    for (let i = 0; i < nx; i++) put(5, box.x + stepX(i), bottom, w, size);
    put(6, box.x, bottom, size, size);
    for (let i = 0; i < ny; i++) put(7, box.x, box.y + stepY(i), size, h);
  }

  /** `relative` is the box of the group around, `folded` how that group is turned. */
  private visit(g: Group, relative: Corners, folded: Matrix, items: PubItem[]): void {
    if (items.length > MAX_ITEMS) return addPubNote(this.notes, "too-many");
    const s = this.shapes.get(g.id);
    const c = s?.corners ?? [0, 0, 0, 0];
    const dx = inches(c[0] + c[2] - relative[0] - relative[2]) / 2, dy = inches(c[1] + c[3] - relative[1] - relative[3]) / 2;
    const turns = s ? (s.mirror[0] !== s.mirror[1] ? -s.rotation : s.rotation) : 0;
    const own = s ? multiply(turn(turns), flip(s.mirror[0], s.mirror[1])) : IDENTITY;
    const m = multiply(multiply(multiply(move(-dx, -dy), folded), move(dx, dy)), own);
    if (g.children) for (const child of g.children) this.visit(child, c, m, items);
    else if (s) this.paint(s, m, items);
  }

  private background(page: number, items: PubItem[]): void {
    const s = this.shapes.get(this.backgrounds.get(page) ?? -1);
    const fill = s && this.fill(s.image !== undefined ? { kind: "picture", image: s.image, tile: false } : s.fill);
    if (!fill) return;
    const { width: w, height: h } = this;
    items.push({
      kind: "shape", id: 0, path: ["M", 0, 0, "L", w, 0, "L", w, h, "L", 0, h, "Z"], box: [0, 0, w, h], fill, stroke: null, crop: null, recolor: null, brightness: 0, contrast: 0, shadow: null, frame: [0, 0, w, h], matrix: null,
    });
  }

  finish(format: PubDocument["format"]): PubDocument {
    if (this.palette.length < 8) this.palette.unshift([0, 0, 0]);
    for (const g of this.top) this.pages.get(this.pageOf.get(g.id) ?? -1)?.push(g);
    const order = this.pageOrder.length ? this.pageOrder : [...this.pages.keys()].sort((a, b) => a - b);
    const pages: PubPage[] = [];
    let number = 0;
    for (const id of order) {
      const groups = this.pages.get(id);
      if (!groups?.length || this.masters.has(id)) continue;
      number++;
      const items: PubItem[] = [];
      const master = this.masterOf.get(id);
      const from = master !== undefined && this.masters.has(master) ? this.pages.get(master) : undefined;
      if (from) this.background(master!, items);
      this.background(id, items);
      for (const g of [...(from ?? []), ...groups]) this.visit(g, [0, 0, 0, 0], IDENTITY, items);
      // Publisher keeps pages that nobody sees; there everything lies beside the paper.
      const seen = items.some((x) => {
        const [x0, y0, x1, y1] = x.kind === "shape" ? x.box : [x.x, x.y, x.x + x.w, x.y + x.h];
        return x0 < this.width && y0 < this.height && x1 > 0 && y1 > 0;
      });
      if (seen) pages.push({ number, items });
    }
    if (!pages.length && this.width > 0) pages.push({ number: 1, items: [] });
    const stories = new Map([...this.texts].map(([id, text]) => [id, text.map((p) => this.paragraph(p))]));
    return { format, width: this.width, height: this.height, pages, stories, images: this.images, borderImages: this.borderImages, notes: this.notes };
  }
}
