// Pages of a publication as SVG. All text and names from the file are escaped here; pictures are named "pub-image:N" and handed over apart,
// so the page that shows the SVG decides under which address they are found.

import { drawMetafile, type MetaDrawing } from "./pubmeta";
import { pathText, type Matrix } from "./pubshape";
import { tiffToBmp } from "./pubtiff";
import { obstacles, TextLayout, type LayoutBox, type Piece, type PubMeasurer } from "./publayout";
import { addPubNote, type PubDocument, type PubFill, type PubImage, type PubItem, type PubNote, type PubObstacle, type PubParagraph, type PubRun, type PubStroke } from "./pubtypes";

export type { PubMeasurer } from "./publayout";

export interface PubPicture {
  /** Name for saving. */
  name: string;
  mime: string;
  data: Uint8Array;
  /** Pixels, or 0 when unknown. */
  width: number;
  height: number;
}
export interface PubRendering {
  /** Inches. */
  width: number;
  height: number;
  pages: { number: number; svg: string; text: string }[];
  /** What "pub-image:N" stands for. */
  images: { mime: string; data: Uint8Array }[];
  /** Pictures that can be saved. */
  pictures: PubPicture[];
  text: string;
  missingFonts: string[];
  notes: PubNote[];
}

const MAX_SVG = 60_000_000;
const n = (v: number): string => (Number.isFinite(v) ? String(+v.toFixed(4)) : "0");
export const escapeXml = (s: string): string => s.replace(/[\0-\x08\x0b\x0c\x0e-\x1f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const MIME: Record<string, string> = { png: "image/png", jpeg: "image/jpeg", bmp: "image/bmp", gif: "image/gif" };

/** What the bytes are, whatever the file says about them. */
function sniff(i: PubImage): PubImage["type"] {
  const d = i.data;
  if (d.length < 8) return "unknown";
  const v = (d[0]! << 8) | d[1]!;
  if (v === 0x8950) return "png";
  if (v === 0xffd8) return "jpeg";
  if (v === 0x424d) return "bmp";
  if (v === 0x4749) return "gif"; // stored under the name of PNG
  if ((v === 0x4949 && d[2] === 42) || (v === 0x4d4d && d[3] === 42)) return "tiff";
  if (d.length > 44 && d[40] === 0x20 && d[41] === 0x45 && d[42] === 0x4d && d[43] === 0x46) return "emf";
  if ((v === 0xd7cd && d[2] === 0xc6) || (d[0] === 1 && d[1] === 0 && d[2] === 9 && d[3] === 0)) return "wmf";
  return i.type === "pict" ? "pict" : "unknown";
}

/** Width and height in pixels. */
export function pictureSize(d: Uint8Array): [number, number] {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  try {
    if (d[0] === 0x89) return [v.getUint32(16), v.getUint32(20)];
    if (d[0] === 0x47) return [v.getUint16(6, true), v.getUint16(8, true)];
    if (d[0] === 0x42) return [Math.abs(v.getInt32(18, true)), Math.abs(v.getInt32(22, true))];
    for (let i = 2; i + 9 < d.length;) {
      if (d[i] !== 0xff) { i++; continue; }
      const m = d[i + 1]!;
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [v.getUint16(i + 7), v.getUint16(i + 5)];
      i += m === 0xff ? 1 : m === 0xd8 || m === 1 || (m >= 0xd0 && m <= 0xd7) ? 2 : 2 + v.getUint16(i + 2);
    }
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
  }
  return [0, 0];
}

type Shown = { kind: "image"; href: string; w: number; h: number } | { kind: "drawing"; drawing: MetaDrawing } | null;

class Renderer {
  readonly images: { mime: string; data: Uint8Array }[] = [];
  readonly notes: PubNote[];
  readonly layout: TextLayout;
  private readonly shown = new Map<string, Shown>();
  private defs: string[] = [];
  private symbols = new Map<string, string>();
  private id = 0;
  private prefix = "";
  private drawings = 0;

  constructor(private readonly doc: PubDocument, private readonly measure: PubMeasurer) {
    this.notes = doc.notes.map((x) => ({ ...x, params: { ...x.params } }));
    this.layout = new TextLayout(measure);
  }

  private keep(mime: string, data: Uint8Array): string {
    this.images.push({ mime, data });
    return `pub-image:${this.images.length - 1}`;
  }

  /** A picture of the file, made ready once. */
  picture(where: "file" | "border", index: number): Shown {
    const key = `${where}${index}`;
    const old = this.shown.get(key);
    if (old !== undefined) return old;
    const image = (where === "file" ? this.doc.images : this.doc.borderImages)[index];
    let r: Shown = null;
    if (image) {
      const type = sniff(image);
      if (type === "wmf" || type === "emf") {
        const drawing = drawMetafile(image.data, `w${this.drawings++}`, (bmp) => this.keep("image/bmp", bmp));
        if (drawing?.partial) addPubNote(this.notes, "metafile", 1);
        r = drawing ? { kind: "drawing", drawing } : null;
      } else {
        const data = type === "tiff" ? tiffToBmp(image.data) : MIME[type] ? image.data : null;
        if (data) {
          const [w, h] = pictureSize(data);
          r = { kind: "image", href: this.keep(type === "tiff" ? "image/bmp" : MIME[type]!, data), w, h };
        }
      }
      if (!r) addPubNote(this.notes, type === "pict" ? "pict" : "picture", 1);
    }
    this.shown.set(key, r);
    return r;
  }

  private name(): string {
    return `${this.prefix}${this.id++}`;
  }

  private recolor(c: [number, number, number] | null, brightness: number, contrast: number): string {
    if (!c && !brightness && !contrast) return "";
    const key = `f${c}|${brightness}|${contrast}`;
    let id = this.symbols.get(key);
    if (!id) {
      this.symbols.set(key, (id = this.name()));
      const gray = [0.3, 0.59, 0.11];
      const k = contrast || 1;
      this.defs.push(`<filter id="${id}" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">${c ? `<feColorMatrix values="${c.map((v) => `${gray.map((g) => n((1 - v / 255) * g)).join(" ")} 0 ${n(v / 255)}`).join(" ")} 0 0 0 1 0"/>` : ""}${brightness || contrast ? `<feComponentTransfer>${["R", "G", "B"].map((x) => `<feFunc${x} type="linear" slope="${n(k)}" intercept="${n((1 - k) / 2 + (brightness * (1 + Math.min(k, 1))) / 2)}"/>`).join("")}</feComponentTransfer>` : ""}</filter>`);
    }
    return ` filter="url(#${id})"`;
  }

  /** The picture in a box, which may show only a part of it. */
  private put(s: Shown, x: number, y: number, w: number, h: number, extra: string): string {
    if (!s || !(w > 0) || !(h > 0)) return "";
    if (s.kind === "image") return `<image href="${s.href}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="none"${extra}/>`;
    const key = `d${s.drawing.viewBox.join()}${s.drawing.body.length}${s.drawing.body.slice(0, 400)}`;
    let id = this.symbols.get(key);
    if (!id) {
      this.symbols.set(key, (id = this.name()));
      // Names inside the drawing are used once on each page.
      const body = s.drawing.body.replace(/(id="|url\(#)w(\d+)/g, `$1${this.prefix}w$2`);
      this.defs.push(`<symbol id="${id}" viewBox="${s.drawing.viewBox.map((v) => +v.toFixed(2)).join(" ")}" preserveAspectRatio="none">${body}</symbol>`);
    }
    return `<use href="#${id}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${extra}/>`;
  }

  /** The value for `fill`, for everything but a picture that fills its shape. */
  private paint(f: PubFill, box: [number, number, number, number]): { fill: string; opacity: number } {
    if (f.kind === "solid") return { fill: f.color, opacity: f.opacity };
    const id = this.name();
    if (f.kind === "gradient") {
      const stops = f.stops.map((s) => `<stop offset="${n(s.at)}" stop-color="${s.color}"${s.opacity < 1 ? ` stop-opacity="${n(s.opacity)}"` : ""}/>`).join("");
      if (f.shape === "linear") {
        // Without an angle the first colour is at the bottom.
        const r = (f.angle * Math.PI) / 180, x = Math.sin(r) / 2, y = Math.cos(r) / 2;
        this.defs.push(`<linearGradient id="${id}" x1="${n(0.5 + x)}" y1="${n(0.5 + y)}" x2="${n(0.5 - x)}" y2="${n(0.5 - y)}">${stops}</linearGradient>`);
      } else {
        // From the edge to the middle or to a corner; SVG counts from the middle.
        const [cx, cy, radius] = f.corner ? [f.corner.endsWith("right") ? 1 : 0, f.corner.startsWith("bottom") ? 1 : 0, 1.2] : [0.5, 0.5, 0.68];
        const turned = [...f.stops].reverse().map((s) => `<stop offset="${n(1 - s.at)}" stop-color="${s.color}"${s.opacity < 1 ? ` stop-opacity="${n(s.opacity)}"` : ""}/>`).join("");
        this.defs.push(`<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${radius}">${turned}</radialGradient>`);
      }
      return { fill: `url(#${id})`, opacity: 1 };
    }
    let s = this.picture("file", f.image);
    if (f.pattern && s?.kind === "image") {
      const original = this.doc.images[f.image]!;
      if (sniff(original) === "bmp" && original.data.length >= 62) {
        const d = original.data.slice();
        const { fg, bg } = f.pattern;
        d.set([fg[2], fg[1], fg[0], 0, bg[2], bg[1], bg[0], 0], 54);
        s = { ...s, href: this.keep("image/bmp", d) };
      }
    }
    if (!s) return { fill: "none", opacity: 1 };
    const [w, h] = s.kind === "image" && f.tile && s.w && s.h ? [s.w / 96, s.h / 96] : [box[2] - box[0], box[3] - box[1]];
    this.defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" x="${n(box[0])}" y="${n(box[1])}" width="${n(Math.max(w, 0.01))}" height="${n(Math.max(h, 0.01))}">${this.put(s, 0, 0, w, h, "")}</pattern>`);
    return { fill: `url(#${id})`, opacity: 1 };
  }

  private stroke(s: PubStroke): string {
    const w = Math.max(s.width, 0.004);
    const arrow = (kind: number, side: "start" | "end"): string => {
      if (!kind) return "";
      const key = `a${kind}${s.color}`;
      let id = this.symbols.get(key);
      if (!id) {
        this.symbols.set(key, (id = this.name()));
        const shape = kind === 3 ? '<path d="M0 3L3 0L6 3L3 6Z"' : kind === 4 ? '<circle cx="3" cy="3" r="3"' : kind === 5 ? '<path d="M0 0.5L5 3L0 5.5" stroke-width="1.2" fill="none" stroke="' : kind === 2 ? '<path d="M0 0L6 3L0 6L2 3Z"' : '<path d="M0 0L6 3L0 6Z"';
        this.defs.push(`<marker id="${id}" viewBox="0 0 6 6" refX="${kind === 3 || kind === 4 ? 3 : 5}" refY="3" markerWidth="3.5" markerHeight="3.5" orient="auto-start-reverse">${kind === 5 ? `${shape}${s.color}"/>` : `${shape} fill="${s.color}"/>`}</marker>`);
      }
      return ` marker-${side}="url(#${id})"`;
    };
    return ` stroke="${s.color}" stroke-width="${n(w)}"${s.dash ? ` stroke-dasharray="${s.dash.slice(0, 20).map((v) => n(Math.max(v, w))).join(" ")}"` : ""}${s.round ? ' stroke-linecap="round"' : ""}${arrow(s.begin, "start")}${arrow(s.end, "end")}`;
  }

  private shape(x: Extract<PubItem, { kind: "shape" }>): string {
    const d = pathText(x.path);
    let out = "";
    const f = x.fill;
    const shadow = x.shadow ? `<path d="${d}" transform="translate(${n(x.shadow.x)} ${n(x.shadow.y)})" fill="${x.shadow.color}" fill-opacity="${n(x.shadow.opacity)}"/>` : "";
    if (f?.kind === "picture" && !f.tile) {
      const s = this.picture("file", f.image);
      if (s) {
        let [px, py, w, h] = x.frame;
        if (x.crop) {
          const [t, b, l, r] = x.crop;
          if (l + r < 0.99 && t + b < 0.99 && Math.max(...x.crop.map(Math.abs)) < 5) {
            const fw = w / (1 - l - r), fh = h / (1 - t - b);
            px -= l * fw;
            py -= t * fh;
            [w, h] = [fw, fh];
          }
        }
        // A shadow of a picture is one of its frame; a picture with clear parts would show it through them.
        if (shadow && s.kind === "image" && this.images[Number(s.href.slice(10))]?.mime === "image/jpeg") out += shadow;
        const turned = x.matrix ? ` transform="matrix(${x.matrix.map(n).join(" ")})"` : "";
        const plain = !x.crop && x.path.length <= 16 && x.path.every((v) => typeof v === "number" || v === "M" || v === "L" || v === "Z");
        const picture = this.put(s, px, py, w, h, turned + this.recolor(x.recolor, x.brightness, x.contrast) + (x.clear ? ' style="mix-blend-mode:multiply"' : ""));
        if (plain) out += picture;
        else {
          const id = this.name();
          this.defs.push(`<clipPath id="${id}"><path d="${d}"/></clipPath>`);
          out += `<g clip-path="url(#${id})">${picture}</g>`;
        }
      }
    } else if (f) {
      const p = this.paint(f, x.box);
      if (p.fill !== "none") out += `${shadow}<path d="${d}" fill="${p.fill}"${p.opacity < 1 ? ` fill-opacity="${n(p.opacity)}"` : ""}/>`;
    }
    if (x.stroke) out += `<path d="${d}" fill="none"${this.stroke(x.stroke)}/>`;
    return out;
  }

  private font(css: string): string {
    const [style, family] = css.split("|") as [string, string];
    return `font-family="${escapeXml(family)}"${style.includes("italic") ? ' font-style="italic"' : ""}${style.includes("bold") ? ' font-weight="bold"' : ""}${style.includes("small-caps") ? ' font-variant="small-caps"' : ""}`;
  }

  /** Letters are drawn in hundredths of an inch: browsers place underlines and gaps badly when a letter is smaller than one unit. */
  private pieces(list: Piece[], x: number, y: number): string {
    return list.length ? `<g transform="translate(${n(x)} ${n(y)}) scale(.01)">${list.map((p) => this.piece({ ...p, x: p.x * 100, y: p.y * 100, size: p.size * 100, wordGap: p.wordGap * 100 })).join("")}</g>` : "";
  }
  private piece(p: Piece): string {
    const r = p.run;
    const line: Record<PubRun["underline"], string> = { none: "", single: "underline", words: "underline", thick: "underline", double: "underline double", dotted: "underline dotted", dash: "underline dashed", wave: "underline wavy" };
    const deco = line[r.underline];
    const look = `${this.font(p.font)} font-size="${n(p.size)}" fill="${r.outline ? "#ffffff" : r.color}"${r.outline ? ` stroke="${r.color}" stroke-width="${n(p.size / 45)}"` : ""}${deco ? ` text-decoration="${deco}"` : ""}${p.wordGap ? ` word-spacing="${n(p.wordGap / p.stretch)}"` : ""}`;
    const at = p.stretch === 1 ? `x="${n(p.x)}" y="${n(p.y)}"` : `transform="translate(${n(p.x)} ${n(p.y)}) scale(${n(p.stretch)} 1)"`;
    const text = `<text ${at} style="white-space:pre" ${look}>${escapeXml(p.text)}</text>`;
    if (!r.shadow) return text;
    const off = p.size / 18;
    return `<g transform="translate(${n(off)} ${n(off)})" opacity=".35" aria-hidden="true">${text.replace(/fill="#[0-9a-f]{6}"/, 'fill="#000000"')}</g>${text}`;
  }

  /** WordArt: the letters fill the box from edge to edge. Bent forms place and stretch every letter on its own. */
  private wordart(x: Extract<PubItem, { kind: "wordart" }>): string {
    const lines = x.text.split("\n").filter((l) => l.trim()).slice(0, 40).map((l) => l.trimEnd().slice(0, 300));
    if (!lines.length || !(x.w > 0) || !(x.h > 0)) return "";
    const run: PubRun = { text: "", font: x.font, size: 72, bold: x.bold, italic: x.italic, color: "#000000", underline: "none", shift: 0, smallCaps: false, caps: false, shadow: false, outline: false, stretch: 1 };
    const face = this.layout.face(run);
    const paint = x.fill ? this.paint(x.fill, [0, 0, 1, 1]) : { fill: "none", opacity: 1 };
    // A gradient or picture runs over the word as a whole, so it is laid under the letters as a mask.
    const whole = x.fill !== null && x.fill.kind !== "solid";
    const out: string[] = [];
    const letter = (text: string, m: Matrix): void => { out.push(`<text transform="matrix(${m.map(n).join(" ")})">${escapeXml(text)}</text>`); };
    const rowH = x.h / lines.length;
    const inks = lines.map((l) => this.measure.ink(l, face.css));
    const widest = Math.max(...inks.map((i) => i.right + i.left), 0.01);
    lines.forEach((text, row) => {
      const ink = inks[row]!;
      const inkW = Math.max(ink.right + ink.left, 0.01);
      // Several lines share one height, so that small letters stay small.
      const up = lines.length > 1 ? Math.max(...inks.map((i) => i.ascent)) : ink.ascent, down = lines.length > 1 ? Math.max(...inks.map((i) => i.descent)) : ink.descent;
      const inkH = Math.max(up + down, 0.01);
      const top = x.y + row * rowH, pad = lines.length > 1 ? 0.06 * rowH : 0;
      const chars = Array.from(text);
      if (x.vertical) {
        const each = x.w / chars.length;
        chars.forEach((c, i) => {
          const k = this.measure.ink(c, face.css), w = Math.max(k.left + k.right, 0.05), sy = (each * 0.92) / Math.max(inkH, 0.01), wide = Math.max(...chars.map((q) => { const z = this.measure.ink(q, face.css); return z.left + z.right; }), 0.05);
          const sx = rowH / wide;
          // The box lies on its side; the letters stand upright in it.
          letter(c, [0, -sx, sy, 0, x.x + i * each + up * sy, top + rowH / 2 + ((w / 2 - k.left) * sx)]);
        });
        return;
      }
      const bend = ENVELOPES[x.type];
      const share = lines.length > 1 && x.align !== 0 ? inkW / widest : 1;
      const w = x.w * share, x0 = x.x + (x.align === 2 ? 0 : x.align === 3 ? x.w - w : (x.w - w) / 2);
      const sx = w / inkW, sy = (rowH - 2 * pad) / inkH;
      if (!bend) {
        letter(text, [sx, 0, 0, sy, x0 + ink.left * sx, top + pad + up * sy]);
        return;
      }
      let at = -ink.left;
      chars.forEach((c, i) => {
        const cw = this.measure.width(chars.slice(0, i + 1).join(""), face.css) - this.measure.width(chars.slice(0, i).join(""), face.css);
        const u = Math.min(1, Math.max(0, (at + cw / 2 + ink.left) / inkW));
        if (bend.kind === "arc") {
          // Along the upper or lower half of an ellipse, letters standing on it.
          const size = rowH * (bend.circle ? 0.3 : 0.42), a = bend.up ? Math.PI * (1 - u) : Math.PI * (1 + u);
          const inset = size * 0.9, rx = Math.max(w / 2 - (bend.circle ? inset : inset * 0.5), 0.05), ry = Math.max((bend.circle ? rowH / 2 : rowH) - inset, 0.05);
          const angle = bend.circle ? Math.PI * (1.25 - 1.9 * u) - Math.PI * 0.05 : a;
          const px = x0 + w / 2 + rx * Math.cos(angle), py = (bend.circle ? top + rowH / 2 : bend.up ? top + rowH : top) - ry * Math.sin(angle);
          const turn = bend.up || bend.circle ? Math.atan2(ry * Math.cos(angle), rx * Math.sin(angle)) : Math.atan2(-ry * Math.cos(angle), -rx * Math.sin(angle));
          const narrow = Math.min(2.4, ((Math.PI * (rx + ry)) / 2) / (inkW * size));
          const s = size, [co, si] = [Math.cos(turn), Math.sin(turn)];
          letter(c, [s * narrow * co, s * narrow * si, -s * si, s * co, px - (cw / 2) * s * narrow * co, py - (cw / 2) * s * narrow * si]);
        } else {
          const e = 0.02, f = (v: number): [number, number] => bend.edge(Math.min(1, Math.max(0, v)));
          const [t0, b0] = f(u), [t1, b1] = f(u + e), [t2, b2] = f(u - e);
          const slope = (((t1 + b1) / 2 - (t2 + b2) / 2) / (Math.min(1, u + e) - Math.max(0, u - e))) * (rowH / w);
          const s = ((b0 - t0) * rowH) / inkH;
          const px = x0 + (at + ink.left) * sx, py = top + b0 * rowH - down * s;
          letter(c, [sx, slope * sx, 0, s, px, py - (slope * sx * cw) / 2]);
        }
        at += cw;
      });
    });
    const [style, family] = face.css.split("|") as [string, string];
    const look = `font-family="${escapeXml(family)}"${style.includes("italic") ? ' font-style="italic"' : ""}${style.includes("bold") ? ' font-weight="bold"' : ""} font-size="1"`;
    const line = x.stroke ? ` stroke="${x.stroke.color}" stroke-width="${n(Math.max(x.stroke.width, 0.006))}" vector-effect="non-scaling-stroke"` : "";
    const texts = out.join("");
    let art = "";
    if (x.shadow) art += `<g ${look} fill="${x.shadow.color}" fill-opacity="${n(x.shadow.opacity)}" transform="translate(${n(x.shadow.x)} ${n(x.shadow.y)})" aria-hidden="true">${texts}</g>`;
    if (whole) {
      const id = this.name();
      this.defs.push(`<clipPath id="${id}">${texts.replace(/<text /g, `<text ${look} `)}</clipPath>`);
      const f = this.paint(x.fill!, [x.x, x.y, x.x + x.w, x.y + x.h]);
      const cover = `<rect x="${n(x.x - x.w * 0.02)}" y="${n(x.y - x.h * 0.02)}" width="${n(x.w * 1.04)}" height="${n(x.h * 1.04)}" fill="${f.fill}"${f.opacity < 1 ? ` fill-opacity="${n(f.opacity)}"` : ""}/>`;
      art += `<g clip-path="url(#${id})">${cover}</g>${line ? `<g ${look} fill="none"${strokeOf(x.stroke!)}>${texts.replace(/<text /g, '<text vector-effect="non-scaling-stroke" ')}</g>` : `<g ${look} fill="transparent">${texts}</g>` /* to select and search, once */}`;
    } else art += `<g ${look} fill="${paint.fill}"${paint.opacity < 1 ? ` fill-opacity="${n(paint.opacity)}"` : ""}${line ? strokeOf(x.stroke!) : ""}>${line ? texts.replace(/<text /g, '<text vector-effect="non-scaling-stroke" ') : texts}</g>`;
    if (BENT.has(x.type) && !ENVELOPES[x.type]) addPubNote(this.notes, "wordart");
    return x.matrix ? `<g transform="matrix(${x.matrix.map(n).join(" ")})">${art}</g>` : art;
  }

  private table(x: Extract<PubItem, { kind: "table" }>, cells: LayoutBox[]): string {
    const { left, top } = grid(x);
    let out = "";
    for (const r of [...x.rules].sort((a, b) => Number(a.kind !== "fill") - Number(b.kind !== "fill"))) {
      if (r.kind === "fill") {
        const c = Math.min(Math.max(r.toColumn, r.column + 1), left.length - 1), d = Math.min(Math.max(r.toRow, r.row + 1), top.length - 1);
        if (r.column < c && r.row < d) out += `<path d="M${n(left[r.column]!)} ${n(top[r.row]!)}H${n(left[c]!)}V${n(top[d]!)}H${n(left[r.column]!)}Z" fill="${r.color}"/>`;
      } else {
        const [x0, y0, x1, y1] = [left[r.column], top[r.row], left[r.kind === "row" ? r.toColumn : r.column], top[r.kind === "row" ? r.row : r.toRow]];
        if (x0 !== undefined && y0 !== undefined && x1 !== undefined && y1 !== undefined) out += `<path d="M${n(x0)} ${n(y0)}L${n(x1)} ${n(y1)}" stroke="${r.color}" stroke-width="${n(Math.max(r.width, 0.005))}"/>`;
      }
    }
    x.cells.forEach((c, i) => {
      const b = cells[i]!;
      out += this.pieces(b.pieces, left[c.column]! + PAD, top[c.row]! + PAD);
    });
    return x.angle ? `<g transform="rotate(${n(x.angle)} ${n(x.x + x.w / 2)} ${n(x.y + x.h / 2)})">${out}</g>` : out;
  }

  run(): PubRendering {
    const { doc } = this;
    interface Frame { box: LayoutBox; x: number; y: number; column: number; chain: number }
    interface Story { text: PubParagraph[]; frames: Frame[]; chains: Set<number>; page: number }
    const stories = new Map<string, Story>();
    const frames = new Map<PubItem, Frame[]>(), tables = new Map<PubItem, LayoutBox[]>();
    let over = 0;
    for (const page of doc.pages) {
      const order = new Map<number, number>();
      page.items.forEach((x, i) => { if (!order.has(x.id)) order.set(x.id, i); });
      page.items.forEach((x, i) => {
        if (x.kind === "table") {
          const { left, top } = grid(x);
          tables.set(x, x.cells.map((c) => {
            const w = left[c.column + c.columns]! - left[c.column]!, h = top[c.row + c.rows]! - top[c.row]!;
            const box: LayoutBox = { w: Math.max(0.05, w - 2 * PAD), h: Math.max(0.05, h - 2 * PAD), valign: "top", obstacles: [], page: page.number, pieces: [] };
            if (c.text.length) this.layout.story(c.text, [box]);
            return box;
          }));
        }
        if (x.kind !== "text") return;
        const [pl, pt, pr, pb] = x.padding;
        // Text that runs down or up the page is laid out in a frame on its side and turned afterwards.
        const [fw, fh] = !x.flow ? [x.w - pl - pr, x.h - pt - pb] : [x.h - pt - pb, x.w - pl - pr];
        const w = Math.max(0.05, (fw - x.gap * (x.columns - 1)) / x.columns), h = Math.max(0.05, fh);
        // The text of a master page comes back on every page: a frame that is there already starts a new copy.
        let key = `${x.story}`;
        for (let k = 0; stories.get(key)?.chains.has(x.chain); k++) key = `${x.story}/${k}`;
        let s = stories.get(key);
        if (!s) stories.set(key, (s = { text: doc.stories.get(x.story) ?? [], frames: [], chains: new Set(), page: page.number }));
        s.chains.add(x.chain);
        const wrap = x.wrap.length || x.angle || x.flow ? x.wrap : covers(x, page.items.slice(i + 1));
        const mine: Frame[] = [];
        for (let c = 0; c < x.columns; c++) {
          const left = pl + c * (w + x.gap);
          const front = (id: number): boolean => (order.get(id) ?? Infinity) > i;
          const box: LayoutBox = { w, h, valign: x.columns === 1 ? x.valign : "top", obstacles: x.angle || x.flow ? [] : obstacles(wrap, x.x + left, x.y + pt, w, h, front), page: page.number, pieces: [] };
          mine.push({ box, x: !x.flow ? x.x + left : c * (w + x.gap), y: !x.flow ? x.y + pt : 0, column: c, chain: x.chain });
        }
        s.frames.push(...mine);
        frames.set(x, mine);
      });
    }
    for (const s of stories.values()) {
      s.frames.sort((a, b) => a.chain - b.chain || a.column - b.column);
      if (this.layout.story(s.text, s.frames.map((f) => f.box))) over++;
    }
    if (over) addPubNote(this.notes, "text-over", over);

    let size = 0;
    const pages = doc.pages.map((page) => {
      this.defs = [];
      this.symbols = new Map();
      this.prefix = `p${page.number}-`;
      this.id = 0;
      const parts: string[] = [];
      for (const x of page.items) {
        if (size > MAX_SVG) {
          addPubNote(this.notes, "too-many");
          break;
        }
        let part = "";
        if (x.kind === "shape") part = this.shape(x);
        else if (x.kind === "picture") part = this.put(this.picture("border", x.image), x.x, x.y, x.w, x.h, this.recolor(x.recolor, 0, 0));
        else if (x.kind === "wordart") part = this.wordart(x);
        else if (x.kind === "table") part = this.table(x, tables.get(x)!);
        else {
          for (const f of frames.get(x)!) part += this.pieces(f.box.pieces, f.x, f.y);
          if (x.flow && part) part = `<g transform="${x.flow === 2 ? `translate(${n(x.x + x.padding[0])} ${n(x.y + x.h - x.padding[3])}) rotate(-90)` : `translate(${n(x.x + x.w - x.padding[2])} ${n(x.y + x.padding[1])}) rotate(90)`}">${part}</g>`;
          if (x.angle && part) part = `<g transform="rotate(${n(x.angle)} ${n(x.x + x.w / 2)} ${n(x.y + x.h / 2)})">${part}</g>`;
        }
        parts.push(part);
        size += part.length;
      }
      const defs = this.defs.length ? `<defs>${this.defs.join("")}</defs>` : "";
      size += defs.length;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(doc.width)} ${n(doc.height)}" text-rendering="geometricPrecision" xml:space="preserve">${defs}${parts.join("")}</svg>`;
      return { number: page.number, svg, text: "" };
    });

    // The text to copy: each story once, where it begins, from the top of the page down.
    const told = new Set<number>();
    const read = (p: PubParagraph[], page: number): string => p.map((q) => q.runs.map((r) => (r.page ? String(page) : r.text)).join("")).join("\n").trimEnd();
    doc.pages.forEach((page, i) => {
      const parts: { y: number; x: number; text: string }[] = [];
      for (const x of page.items) {
        if (x.kind === "text" && !told.has(x.story)) {
          told.add(x.story);
          parts.push({ y: x.y, x: x.x, text: read(doc.stories.get(x.story) ?? [], page.number) });
        } else if (x.kind === "table") {
          const rows = new Map<number, string[]>();
          for (const c of x.cells) rows.set(c.row, [...(rows.get(c.row) ?? []), read(c.text, page.number).replace(/\s*\n\s*/g, " ")]);
          parts.push({ y: x.y, x: x.x, text: [...rows].sort((a, b) => a[0] - b[0]).map(([, c]) => c.join("\t")).join("\n") });
        } else if (x.kind === "wordart") parts.push({ y: x.y, x: x.x, text: x.text.trim() });
      }
      parts.sort((a, b) => (Math.abs(a.y - b.y) > 0.3 ? a.y - b.y : a.x - b.x));
      pages[i]!.text = parts.map((p) => p.text).filter((t) => t.trim()).join("\n\n");
    });

    const pictures: PubPicture[] = [];
    const used = new Set<number>();
    for (const page of doc.pages) for (const x of page.items) if (x.kind === "shape" && x.fill?.kind === "picture" && !x.fill.tile) used.add(x.fill.image);
    for (const i of [...used].sort((a, b) => a - b)) {
      const s = this.picture("file", i), original = doc.images[i]!;
      if (!s) continue;
      const number = pictures.length + 1;
      if (s.kind === "drawing") {
        const [x, y, w, h] = s.drawing.viewBox;
        if (!s.drawing.body) continue;
        const k = 600 / Math.max(w, h);
        const body = s.drawing.body.replace(/pub-image:(\d+)/g, (_, j: string) => `data:image/bmp;base64,${base64(this.images[Number(j)]!.data)}`);
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(x)} ${n(y)} ${n(w)} ${n(h)}" width="${Math.round(w * k)}" height="${Math.round(h * k)}">${body}</svg>`;
        pictures.push({ name: `picture-${number}.svg`, mime: "image/svg+xml", data: new TextEncoder().encode(svg), width: 0, height: 0 });
      } else {
        const type = sniff(original);
        const mime = type === "tiff" ? "image/tiff" : MIME[type]!;
        pictures.push({ name: `picture-${number}.${type === "jpeg" ? "jpg" : type === "tiff" ? "tif" : type}`, mime, data: original.data, width: s.w, height: s.h });
      }
    }
    const missing = [...this.layout.missing].sort((a, b) => a.localeCompare(b));
    let text = pages.map((p) => p.text).filter(Boolean).join("\n\n\n");
    const shows = doc.pages.some((p) => p.items.some((x) => x.kind !== "text" || (doc.stories.get(x.story) ?? []).some((q) => q.runs.some((r) => r.text.trim()))));
    if (!shows) {
      addPubNote(this.notes, "blank");
      // Then at least the words can be copied.
      if (!text) text = [...doc.stories.values()].map((t) => read(t, 1)).filter((t) => t.trim()).join("\n\n");
    }
    return { width: doc.width, height: doc.height, pages, images: this.images, pictures, text, missingFonts: missing, notes: this.notes };
  }
}

/**
 * What lies on a text that has no list of things to flow around. Templates of Publisher that nobody has changed come without the list;
 * something opaque that covers a part of the text cannot be meant.
 */
function covers(x: Extract<PubItem, { kind: "text" }>, above: PubItem[]): PubObstacle[] {
  const out: PubObstacle[] = [];
  for (const y of above) {
    if (y.kind !== "shape" || !y.fill || y.id === x.id || (y.fill.kind === "solid" && y.fill.opacity < 1) || out.length >= 50) continue;
    const [x0, y0, x1, y1] = y.box;
    const w = Math.min(x1, x.x + x.w) - Math.max(x0, x.x), h = Math.min(y1, x.y + x.h) - Math.max(y0, x.y);
    const share = (w * h) / (x.w * x.h);
    if (w > 0.5 && h > 0.4 && share > 0.03 && share < 0.5) out.push({ id: y.id, x: x0, y: y0, w: x1 - x0, h: y1 - y0, left: 0.04, top: 0, right: 0.04, bottom: 0 });
  }
  return out;
}

const PAD = 0.04;
const strokeOf = (s: PubStroke): string => ` stroke="${s.color}" stroke-width="${n(Math.max(s.width, 0.006))}"`;

/** Grid lines of a table, stretched to the size it has on the page. */
function grid(x: Extract<PubItem, { kind: "table" }>): { left: number[]; top: number[] } {
  const line = (sizes: number[], from: number, length: number): number[] => {
    const sum = sizes.reduce((a, b) => a + b, 0) || 1;
    const out = [from];
    for (const s of sizes) out.push(out[out.length - 1]! + (s * (length || sum)) / sum);
    return out;
  };
  return { left: line(x.columns, x.x, x.w), top: line(x.rows, x.y, x.h) };
}

export function base64(d: Uint8Array): string {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const out: string[] = [];
  let part = "";
  for (let i = 0; i < d.length; i += 3) {
    const v = (d[i]! << 16) | ((d[i + 1] ?? 0) << 8) | (d[i + 2] ?? 0);
    part += A[v >> 18]! + A[(v >> 12) & 63]! + (i + 1 < d.length ? A[(v >> 6) & 63]! : "=") + (i + 2 < d.length ? A[v & 63]! : "=");
    if (part.length > 8000) { out.push(part); part = ""; }
  }
  return out.join("") + part;
}

/** Upper and lower edge of bent WordArt, from 0 (top of the box) to 1, over the length of the word. */
type Edge = (u: number) => [number, number];
type Envelope = { kind: "edge"; edge: Edge } | { kind: "arc"; up: boolean; circle: boolean };
const edge = (f: Edge): Envelope => ({ kind: "edge", edge: f });
const hump = (u: number): number => 4 * u * (1 - u);
const wave = (u: number): number => Math.sin(u * 2 * Math.PI);
const tent = (u: number): number => 1 - Math.abs(2 * u - 1);
const ENVELOPES: Record<number, Envelope> = {
  138: edge((u) => [0.5 * (1 - tent(u)), 1]), 139: edge((u) => [0, 1 - 0.5 * (1 - tent(u))]),
  140: edge((u) => [0.25 * (1 - tent(u)), 1 - 0.25 * tent(u)]), 141: edge((u) => [0.25 * tent(u), 1 - 0.25 * (1 - tent(u))]),
  144: { kind: "arc", up: true, circle: false }, 145: { kind: "arc", up: false, circle: false }, 146: { kind: "arc", up: true, circle: true }, 147: { kind: "arc", up: true, circle: true },
  148: edge((u) => [0.5 * (1 - hump(u)), 1 - 0.45 * hump(u)]), 149: edge((u) => [0.45 * hump(u), 1 - 0.5 * (1 - hump(u))]),
  152: edge((u) => [0.35 * (1 - u) + 0.1 * hump(u), 0.7 + 0.3 * (1 - u)]), 153: edge((u) => [0.35 * u, 0.65 + 0.35 * u]),
  154: edge((u) => [0.35 * (1 - u), 1 - 0.3 * u]), 155: edge((u) => [0.3 * u, 0.7 + 0.3 * u]),
  156: edge((u) => [0.13 - 0.13 * wave(u), 0.87 - 0.13 * wave(u)]), 157: edge((u) => [0.13 + 0.13 * wave(u), 0.87 + 0.13 * wave(u)]),
  158: edge((u) => [0.1 - 0.1 * Math.sin(u * 4 * Math.PI), 0.9 - 0.1 * Math.sin(u * 4 * Math.PI)]), 159: edge((u) => [0.1 + 0.1 * Math.sin(u * 4 * Math.PI), 0.9 + 0.1 * Math.sin(u * 4 * Math.PI)]),
  160: edge((u) => [0.18 * (1 - hump(u)), 1 - 0.18 * (1 - hump(u))]), 161: edge((u) => [0.18 * hump(u), 1 - 0.18 * hump(u)]),
  162: edge((u) => [0, 1 - 0.3 * (1 - hump(u))]), 163: edge((u) => [0, 1 - 0.3 * hump(u)]),
  164: edge((u) => [0.3 * (1 - hump(u)), 1]), 165: edge((u) => [0.3 * hump(u), 1]),
  168: edge((u) => [0.3 * u, 1 - 0.3 * u]), 169: edge((u) => [0.3 * (1 - u), 1 - 0.3 * (1 - u)]),
  172: edge((u) => [0.45 * (1 - u), 1 - 0.45 * u]), 173: edge((u) => [0.45 * u, 1 - 0.45 * (1 - u)]),
  174: edge((u) => [0.25 * (1 - hump(u)), 1 - 0.25 * hump(u)]), 175: edge((u) => [0.25 * hump(u), 1 - 0.25 * (1 - hump(u))]),
};
/** Forms that change the letters; 136 and 137 only stretch them. */
const BENT = new Set(Array.from({ length: 38 }, (_, i) => 138 + i));

/** Pages as SVG, texts and pictures. */
export function renderPub(doc: PubDocument, measure: PubMeasurer): PubRendering {
  return new Renderer(doc, measure).run();
}


