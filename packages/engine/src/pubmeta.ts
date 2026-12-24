// Windows metafiles (WMF, EMF) as SVG: the clip art and logos of older documents. Own code, after [MS-WMF] and [MS-EMF].
//
// Not drawn: EMF+ records (files that have them carry the same drawing as EMF too), region clipping other than boxes, and most raster operations.

export interface MetaDrawing {
  viewBox: [number, number, number, number];
  /** Elements for the inside of an <svg>. */
  body: string;
  /** A drawing command was left out. */
  partial: boolean;
}

/** Keeps a bitmap and gives the address under which the SVG may use it. */
export type KeepImage = (bmp: Uint8Array) => string;

const MAX_ELEMENTS = 40_000;
const MAX_TEXT = 12_000_000;

interface Pen { kind: "pen"; style: number; width: number; color: string }
interface Brush { kind: "brush"; style: "solid" | "none" | "pattern" | "hatch"; color: string; href?: string; hatch?: number }
interface Font { kind: "font"; height: number; angle: number; bold: boolean; italic: boolean; underline: boolean; face: string; charset: number }
type Tool = Pen | Brush | Font | { kind: "other" };
type M = [number, number, number, number, number, number];
type Point = [number, number];

interface State {
  pen: Pen; brush: Brush; font: Font; text: string; back: string; opaque: boolean; align: number; evenOdd: boolean; at: Point; world: M; rop: number;
  wx: number; wy: number; ww: number; wh: number; vx: number; vy: number; vw: number; vh: number; clip: string;
}

const hex = (v: number): string => `#${(((v & 0xff) << 16) | (v & 0xff00) | ((v >>> 16) & 0xff)).toString(16).padStart(6, "0")}`;
const esc = (s: string): string => s.replace(/[\0-\x08\x0b-\x1f\ufffe\uffff]/g, "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (v: number): string => (Number.isFinite(v) ? String(+v.toFixed(2)) : "0");
const times = (l: M, r: M): M => [l[0] * r[0] + l[2] * r[1], l[1] * r[0] + l[3] * r[1], l[0] * r[2] + l[2] * r[3], l[1] * r[2] + l[3] * r[3], l[0] * r[4] + l[2] * r[5] + l[4], l[1] * r[4] + l[3] * r[5] + l[5]];

const CODEPAGES: Record<number, string> = { 77: "macintosh", 128: "shift_jis", 129: "euc-kr", 134: "gbk", 136: "big5", 161: "windows-1253", 162: "windows-1254", 177: "windows-1255", 178: "windows-1256", 186: "windows-1257", 204: "windows-1251", 222: "windows-874", 238: "windows-1250" };

/** The bytes of a bitmap in a record as a .bmp file. */
function bitmap(d: Uint8Array, head: number, headSize: number, bits: number, bitsSize: number): Uint8Array | null {
  if (headSize < 12 || bitsSize <= 0 || head < 0 || bits < 0 || head + headSize > d.length || bits + 1 > d.length) return null;
  const size = Math.min(bitsSize, d.length - bits);
  const out = new Uint8Array(14 + headSize + size);
  const v = new DataView(out.buffer);
  out[0] = 0x42;
  out[1] = 0x4d;
  v.setUint32(2, out.length, true);
  v.setUint32(10, 14 + headSize, true);
  out.set(d.subarray(head, head + headSize), 14);
  out.set(d.subarray(bits, bits + size), 14 + headSize);
  return out;
}
/** Length of the header and the colours in front of the pixels. */
function headLength(v: DataView, at: number, rest: number): number {
  if (rest < 16) return 0;
  const size = v.getUint32(at, true);
  if (size === 12) return 12 + (v.getUint16(at + 10, true) <= 8 ? 3 * 2 ** v.getUint16(at + 10, true) : 0);
  if (size < 40 || size > 200 || rest < 40) return 0;
  const depth = v.getUint16(at + 14, true), used = v.getUint32(at + 32, true);
  const colors = used && used <= 256 ? used : depth <= 8 ? 2 ** depth : 0;
  return size + (size === 40 && v.getUint32(at + 16, true) === 3 ? 12 : 0) + colors * 4;
}

class Gdi {
  readonly tools: (Tool | undefined)[] = [];
  readonly out: string[] = [];
  readonly defs: string[] = [];
  partial = false;
  private length = 0;
  private readonly saved: State[] = [];
  private nextId = 0;
  /** Units of the drawing for one unit of the output. */
  hairline = 1;
  low: Point = [Infinity, Infinity];
  high: Point = [-Infinity, -Infinity];
  path: string[] | null = null;
  lastPath = "";
  s: State = {
    pen: { kind: "pen", style: 0, width: 0, color: "#000000" }, brush: { kind: "brush", style: "solid", color: "#ffffff" },
    font: { kind: "font", height: 12, angle: 0, bold: false, italic: false, underline: false, face: "Arial", charset: 0 },
    text: "#000000", back: "#ffffff", opaque: true, align: 0, evenOdd: true, at: [0, 0], world: [1, 0, 0, 1, 0, 0], rop: 13, wx: 0, wy: 0, ww: 1, wh: 1, vx: 0, vy: 0, vw: 1, vh: 1, clip: "",
  };

  constructor(private readonly prefix: string, readonly keep: KeepImage) {}

  get full(): boolean {
    return this.out.length > MAX_ELEMENTS || this.length > MAX_TEXT;
  }
  save(): void {
    if (this.saved.length < 500) this.saved.push({ ...this.s });
  }
  restore(n: number): void {
    const at = n < 0 ? this.saved.length + n : n - 1;
    const old = this.saved[at];
    if (!old) return;
    this.s = old;
    this.saved.length = at;
  }
  add(tool: Tool): void {
    let i = 0;
    while (this.tools[i]) i++;
    this.tools[i] = tool;
  }
  select(tool: Tool | undefined): void {
    if (tool?.kind === "pen") this.s.pen = tool;
    else if (tool?.kind === "brush") this.s.brush = tool;
    else if (tool?.kind === "font") this.s.font = tool;
  }

  p(x: number, y: number): Point {
    const { s } = this;
    const [a, b, c, d, e, f] = s.world;
    const px = ((a * x + c * y + e - s.wx) * s.vw) / (s.ww || 1) + s.vx, py = ((b * x + d * y + f - s.wy) * s.vh) / (s.wh || 1) + s.vy;
    if (Number.isFinite(px) && Number.isFinite(py)) {
      this.low = [Math.min(this.low[0], px), Math.min(this.low[1], py)];
      this.high = [Math.max(this.high[0], px), Math.max(this.high[1], py)];
    }
    return [px, py];
  }
  at(x: number, y: number): string {
    const [a, b] = this.p(x, y);
    return `${num(a)} ${num(b)}`;
  }
  private get scale(): number {
    const { s } = this;
    return Math.sqrt(Math.abs((s.world[0] * s.world[3] - s.world[1] * s.world[2]) * (s.vw / (s.ww || 1)) * (s.vh / (s.wh || 1)))) || 1;
  }

  put(element: string): void {
    if (this.full) {
      this.partial = true;
      return;
    }
    const e = this.s.clip ? `<g clip-path="url(#${this.s.clip})">${element}</g>` : element;
    this.out.push(e);
    this.length += e.length;
  }

  private fill(): string {
    const { brush } = this.s;
    if (brush.style === "none") return "none";
    if (brush.style === "solid") return brush.color;
    const id = `${this.prefix}p${this.nextId++}`;
    const u = this.hairline;
    if (brush.style === "pattern") this.defs.push(`<pattern id="${id}" width="${num(8 * u)}" height="${num(8 * u)}" patternUnits="userSpaceOnUse"><image href="${brush.href}" width="${num(8 * u)}" height="${num(8 * u)}" preserveAspectRatio="none"/></pattern>`);
    else {
      const w = num(8 * u), h = brush.hatch ?? 0;
      const lines = (h === 0 || h === 4 ? `M0 0H${w}` : "") + (h === 1 || h === 4 ? `M0 0V${w}` : "") + (h === 2 || h === 5 ? `M0 0L${w} ${w}` : "") + (h === 3 || h === 5 ? `M0 ${w}L${w} 0` : "");
      this.defs.push(`<pattern id="${id}" width="${w}" height="${w}" patternUnits="userSpaceOnUse">${this.s.opaque ? `<rect width="${w}" height="${w}" fill="${this.s.back}"/>` : ""}<path d="${lines}" stroke="${brush.color}" stroke-width="${num(u)}"/></pattern>`);
    }
    return `url(#${id})`;
  }
  private stroke(): string {
    const { pen } = this.s;
    const style = pen.style & 15;
    if (style === 5) return "";
    const w = Math.max(pen.width * this.scale, this.hairline);
    const dash = [null, [18, 6], [3, 3], [9, 6, 3, 6], [9, 3, 3, 3, 3, 3]][style];
    const cap = ["", ' stroke-linecap="square"', ' stroke-linecap="butt"'][(pen.style >> 8) & 15] ?? "";
    const join = ["", ' stroke-linejoin="bevel"', ' stroke-linejoin="miter"'][(pen.style >> 12) & 15] ?? "";
    return ` stroke="${pen.color}" stroke-width="${num(w)}"${cap || ' stroke-linecap="round"'}${join || ' stroke-linejoin="round"'}${dash ? ` stroke-dasharray="${dash.map((v) => num(v * (pen.width > 1 ? w / 3 : this.hairline))).join(" ")}"` : ""}`;
  }
  draw(d: string, fill: boolean, stroke = true): void {
    if (!d) return;
    if (this.path) {
      if (this.length < MAX_TEXT) this.path.push(d);
      this.length += d.length;
      return;
    }
    if (this.s.rop === 11) return; // draws nothing
    const f = fill ? this.fill() : "none";
    const line = stroke ? this.stroke() : "";
    if (f === "none" && !line) return;
    this.put(`<path d="${d}" fill="${f}"${fill && this.s.evenOdd ? ' fill-rule="evenodd"' : ""}${line}/>`);
  }

  poly(points: Point[], close: boolean, from?: Point): void {
    if (!points.length) return;
    const list = from ? [from, ...points] : points;
    this.draw(list.map(([x, y], i) => (i ? (i === 1 ? "L" : " ") : "M") + this.at(x, y)).join("") + (close ? "Z" : ""), close);
  }
  bezier(points: Point[]): void {
    let d = points.length ? `M${this.at(...points[0]!)}` : "";
    for (let i = 1; i + 2 < points.length; i += 3) d += `C${this.at(...points[i]!)} ${this.at(...points[i + 1]!)} ${this.at(...points[i + 2]!)}`;
    this.draw(d, false);
  }
  /** All rounded things are made of curves, so that every transformation works. */
  ellipse(l: number, t: number, r: number, b: number): void {
    this.draw(`${this.arc(l, t, r, b, 0, Math.PI * 2, true)}Z`, true);
  }
  arc(l: number, t: number, r: number, b: number, from: number, sweep: number, start: boolean): string {
    const cx = (l + r) / 2, cy = (t + b) / 2, rx = (r - l) / 2, ry = (b - t) / 2;
    const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9)), step = sweep / n, k = (4 / 3) * Math.tan(step / 4);
    const at = (a: number, off: number): string => this.at(cx + rx * (Math.cos(a) - off * Math.sin(a)), cy + ry * (Math.sin(a) + off * Math.cos(a)));
    let d = start ? `M${at(from, 0)}` : `L${at(from, 0)}`;
    for (let i = 0; i < n; i++) {
      const a = from + i * step;
      d += `C${at(a, k)} ${at(a + step, -k)} ${at(a + step, 0)}`;
    }
    return d;
  }
  /** Part of an ellipse, against the clock, between two rays. */
  pie(kind: "arc" | "pie" | "chord" | "arcTo", l: number, t: number, r: number, b: number, x1: number, y1: number, x2: number, y2: number): void {
    const cx = (l + r) / 2, cy = (t + b) / 2, rx = (r - l) / 2 || 1, ry = (b - t) / 2 || 1;
    const a = Math.atan2((y1 - cy) / ry, (x1 - cx) / rx);
    let sweep = Math.atan2((y2 - cy) / ry, (x2 - cx) / rx) - a;
    if (sweep >= 0) sweep -= Math.PI * 2;
    if (kind === "pie") this.draw(`M${this.at(cx, cy)}${this.arc(l, t, r, b, a, sweep, false)}Z`, true);
    else this.draw(this.arc(l, t, r, b, a, sweep, kind !== "arcTo") + (kind === "chord" ? "Z" : ""), kind === "chord");
  }
  round(l: number, t: number, r: number, b: number, w: number, h: number): void {
    const x = Math.min(Math.abs(w), Math.abs(r - l)), y = Math.min(Math.abs(h), Math.abs(b - t)), q = Math.PI / 2;
    this.draw(`${this.arc(l, t, l + x, t + y, -2 * q, q, true)}${this.arc(r - x, t, r, t + y, -q, q, false)}${this.arc(r - x, b - y, r, b, 0, q, false)}${this.arc(l, b - y, l + x, b, q, q, false)}Z`, true);
  }
  box(l: number, t: number, r: number, b: number): string {
    return `M${this.at(l, t)}L${this.at(r, t)} ${this.at(r, b)} ${this.at(l, b)}Z`;
  }
  clip(d: string): void {
    if (this.defs.length > 2000) return;
    const id = `${this.prefix}c${this.nextId++}`;
    this.defs.push(`<clipPath id="${id}"${this.s.clip ? ` clip-path="url(#${this.s.clip})"` : ""}><path d="${d}"/></clipPath>`);
    this.s.clip = id;
  }

  image(bmp: Uint8Array | null, x: number, y: number, w: number, h: number, rop: number): void {
    if (!bmp || this.full) {
      this.partial = true;
      return;
    }
    const [x0, y0] = this.p(x, y), [x1, y1] = this.p(x + w, y + h);
    const flip = x1 < x0 || y1 < y0;
    const blend = rop === 0x8800c6 ? "multiply" : rop === 0xee0086 || rop === 0x660046 ? "lighten" : null;
    this.put(`<image href="${this.keep(bmp)}" ${flip ? `transform="matrix(${x1 < x0 ? -1 : 1} 0 0 ${y1 < y0 ? -1 : 1} ${num(x0)} ${num(y0)})"` : `x="${num(x0)}" y="${num(y0)}"`} width="${num(Math.abs(x1 - x0))}" height="${num(Math.abs(y1 - y0))}" preserveAspectRatio="none"${blend ? ` style="mix-blend-mode:${blend}"` : ""}/>`);
  }

  write(text: string, x: number, y: number, advances: number[] | null): void {
    const { s } = this;
    const clean = text.replace(/\0+$/, "");
    if (!clean) return;
    if ((s.align & 1) !== 0) [x, y] = s.at;
    const size = Math.abs(s.font.height * s.world[3] * (s.vh / (s.wh || 1))) || 12;
    const em = s.font.height > 0 ? size * 0.87 : size; // a positive height counts the space above the letters
    const [px, py] = this.p(x, y);
    const base = (s.align & 24) === 24 ? 0 : (s.align & 8) !== 0 ? -0.21 * em : 0.9 * em;
    const anchor = (s.align & 6) === 6 ? "middle" : (s.align & 2) !== 0 ? "end" : "start";
    const sx = (s.world[0] * s.vw) / (s.ww || 1);
    let where = `x="${num(px)}" y="${num(py + base)}"`;
    if (advances && advances.length >= clean.length && anchor === "start" && clean.length < 4000) {
      let at = px;
      where = `x="${Array.from(clean, (_, i) => { const v = num(at); at += (advances[i] ?? 0) * Math.abs(sx); return v; }).join(" ")}" y="${num(py + base)}"`;
    }
    const turn = s.font.angle ? ` transform="rotate(${num(-s.font.angle / 10)} ${num(px)} ${num(py)})"` : "";
    this.put(`<text ${where}${turn} text-anchor="${anchor}" font-family="${esc(`'${s.font.face.replace(/['"\;{}]/g, "")}'`)}" font-size="${num(em)}"${s.font.bold ? ' font-weight="bold"' : ""}${s.font.italic ? ' font-style="italic"' : ""}${s.font.underline ? ' text-decoration="underline"' : ""} fill="${s.text}" xml:space="preserve">${esc(clean)}</text>`);
  }

  result(viewBox: [number, number, number, number] | null): MetaDrawing {
    const box = viewBox && viewBox[2] > 0 && viewBox[3] > 0 && viewBox.every(Number.isFinite) ? viewBox
      : this.low[0] < this.high[0] && this.low[1] < this.high[1] ? [this.low[0], this.low[1], this.high[0] - this.low[0], this.high[1] - this.low[1]] as [number, number, number, number] : [0, 0, 1, 1] as [number, number, number, number];
    return { viewBox: box, body: (this.defs.length ? `<defs>${this.defs.join("")}</defs>` : "") + this.out.join(""), partial: this.partial };
  }
}

/** Draws a metafile. `prefix` keeps the names inside the SVG apart from those of others. Null: nothing could be read. */
export function drawMetafile(data: Uint8Array, prefix: string, keep: KeepImage): MetaDrawing | null {
  try {
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (data.length >= 88 && v.getUint32(0, true) === 1 && v.getUint32(40, true) === 0x464d4520) return emf(data, v, new Gdi(prefix, keep));
    const placed = data.length > 40 && v.getUint32(0, true) === 0x9ac6cdd7;
    if (data.length >= 18 && v.getUint16(placed ? 24 : 2, true) === 9) return wmf(data, v, new Gdi(prefix, keep), placed);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
  }
  return null;
}

function wmf(d: Uint8Array, v: DataView, g: Gdi, placed: boolean): MetaDrawing | null {
  let first = null as [number, number] | null;
  let box = null as [number, number, number, number] | null;
  const s16 = (at: number): number => v.getInt16(at, true), u16 = (at: number): number => v.getUint16(at, true), u32 = (at: number): number => v.getUint32(at, true);
  let at = placed ? 40 : 18;
  const start = (w: number, h: number): void => {
    if (first || !w || !h) return;
    first = [Math.abs(w), Math.abs(h)];
    box = [0, 0, first[0], first[1]];
    g.hairline = Math.max(first[0], first[1]) / 900;
  };
  if (placed) {
    const [l, t, r, b] = [s16(6), s16(8), s16(10), s16(12)];
    g.s.wx = Math.min(l, r);
    g.s.wy = Math.min(t, b);
    g.s.ww = Math.abs(r - l) || 1;
    g.s.wh = Math.abs(b - t) || 1;
    start(r - l, b - t);
    if (first) [g.s.vw, g.s.vh] = first;
  }
  const points = (from: number, n: number, end: number): Point[] => {
    const out: Point[] = [];
    for (let i = 0; i < n && from + i * 4 + 4 <= end; i++) out.push([s16(from + i * 4), s16(from + i * 4 + 2)]);
    return out;
  };
  const font = (): string => CODEPAGES[g.s.font.charset] ?? "windows-1252";
  const dib = (from: number, end: number): Uint8Array | null => {
    const n = headLength(v, from, end - from);
    return n ? bitmap(d, from, n, from + n, end - from - n) : null;
  };
  for (let steps = 0; at + 6 <= d.length && steps < 2_000_000 && !g.full; steps++) {
    const size = u32(at) * 2, what = u16(at + 4), a = at + 6;
    if (size < 6 || what === 0) break;
    const end = Math.min(at + size, d.length);
    const s = g.s;
    try {
      switch (what) {
        case 0x20b: s.wy = s16(a); s.wx = s16(a + 2); break;
        case 0x20c: {
          const h = s16(a), w = s16(a + 2);
          if (!w || !h) break;
          start(w, h);
          s.ww = w;
          s.wh = h;
          if (first) {
            // A negative length turns the axis: the place named by the origin is still the corner of the picture.
            [s.vw, s.vh] = first;
          }
          break;
        }
        case 0x20f: s.wy += s16(a); s.wx += s16(a + 2); break;
        case 0x1e: g.save(); break;
        case 0x127: g.restore(s16(a)); break;
        case 0x2fa: g.add({ kind: "pen", style: u16(a), width: Math.abs(s16(a + 2)), color: hex(u32(a + 6)) }); break;
        case 0x2fc: {
          const style = u16(a);
          g.add({ kind: "brush", style: style === 1 ? "none" : style === 2 ? "hatch" : "solid", color: hex(u32(a + 2)), hatch: u16(a + 6) });
          break;
        }
        case 0x2fb: {
          let face = "";
          for (let i = a + 18; i < end && d[i]; i++) face += String.fromCharCode(d[i]!);
          g.add({ kind: "font", height: s16(a), angle: s16(a + 4), bold: s16(a + 8) >= 600, italic: d[a + 10] !== 0, underline: d[a + 11] !== 0, charset: d[a + 13]!, face: face || "Arial" });
          break;
        }
        case 0x142: case 0x1f9: {
          const bmp = what === 0x142 ? dib(a + 4, end) : null;
          g.add(bmp ? { kind: "brush", style: "pattern", color: "#000000", href: g.keep(bmp) } : { kind: "brush", style: "solid", color: "#808080" });
          break;
        }
        case 0xf7: case 0x6ff: g.add({ kind: "other" }); break;
        case 0x12d: g.select(g.tools[u16(a)]); break;
        case 0x1f0: g.tools[u16(a)] = undefined; break;
        case 0x106: s.evenOdd = u16(a) !== 2; break;
        case 0x104: s.rop = u16(a); break;
        case 0x102: s.opaque = u16(a) === 2; break;
        case 0x201: s.back = hex(u32(a)); break;
        case 0x209: s.text = hex(u32(a)); break;
        case 0x12e: s.align = u16(a); break;
        case 0x324: g.poly(points(a + 2, u16(a), end), true); break;
        case 0x325: g.poly(points(a + 2, u16(a), end), false); break;
        case 0x538: {
          const n = u16(a);
          let from = a + 2 + n * 2, path = "";
          for (let i = 0; i < n && a + 4 + i * 2 <= end; i++) {
            const c = u16(a + 2 + i * 2);
            path += points(from, c, end).map(([x, y], k) => (k ? (k === 1 ? "L" : " ") : "M") + g.at(x, y)).join("") + "Z";
            from += c * 4;
          }
          g.draw(path, true);
          break;
        }
        case 0x214: s.at = [s16(a + 2), s16(a)]; break;
        case 0x213: {
          const to: Point = [s16(a + 2), s16(a)];
          g.poly([to], false, s.at);
          s.at = to;
          break;
        }
        case 0x41b: g.draw(g.box(s16(a + 6), s16(a + 4), s16(a + 2), s16(a)), true); break;
        case 0x61c: g.round(s16(a + 10), s16(a + 8), s16(a + 6), s16(a + 4), s16(a + 2), s16(a)); break;
        case 0x418: g.ellipse(s16(a + 6), s16(a + 4), s16(a + 2), s16(a)); break;
        case 0x817: case 0x81a: case 0x830:
          g.pie(what === 0x817 ? "arc" : what === 0x81a ? "pie" : "chord", s16(a + 14), s16(a + 12), s16(a + 10), s16(a + 8), s16(a + 6), s16(a + 4), s16(a + 2), s16(a));
          break;
        case 0x416: g.clip(g.box(s16(a + 6), s16(a + 4), s16(a + 2), s16(a))); break;
        case 0x12c: s.clip = ""; break;
        case 0x61d: {
          const rop = u32(a), h = s16(a + 4), w = s16(a + 6), y = s16(a + 8), x = s16(a + 10);
          const old = s.brush;
          if (rop === 0x42) s.brush = { kind: "brush", style: "solid", color: "#000000" };
          else if (rop === 0xff0062) s.brush = { kind: "brush", style: "solid", color: "#ffffff" };
          else if (rop !== 0xf00021) { g.partial = true; break; }
          g.draw(g.box(x, y, x + w, y + h), true, false);
          s.brush = old;
          break;
        }
        case 0x521: {
          const n = u16(a), after = a + 2 + n + (n & 1);
          g.write(new TextDecoder(font()).decode(d.subarray(a + 2, Math.min(a + 2 + n, end))), s16(after + 2), s16(after), null);
          break;
        }
        case 0xa32: {
          const y = s16(a), x = s16(a + 2), n = u16(a + 4), flags = u16(a + 6);
          let from = a + 8;
          if (flags & 6) {
            if (flags & 2) {
              const old = s.brush;
              s.brush = { kind: "brush", style: "solid", color: s.back };
              g.draw(g.box(s16(from), s16(from + 2), s16(from + 4), s16(from + 6)), true, false);
              s.brush = old;
            }
            from += 8;
          }
          const dx: number[] = [];
          for (let i = from + n + (n & 1); dx.length < n && i + 2 <= end; i += 2) dx.push(s16(i));
          g.write(new TextDecoder(font()).decode(d.subarray(from, Math.min(from + n, end))), x, y, dx.length === n ? dx : null);
          break;
        }
        case 0xf43: g.image(dib(a + 22, end), s16(a + 20), s16(a + 18), s16(a + 16), s16(a + 14), u32(a)); break;
        case 0xb41: if (size > 26) g.image(dib(a + 20, end), s16(a + 18), s16(a + 16), s16(a + 14), s16(a + 12), u32(a)); break;
        case 0x940: if (size > 24) g.image(dib(a + 16, end), s16(a + 14), s16(a + 12), s16(a + 10), s16(a + 8), u32(a)); break;
        case 0xd33: g.image(dib(a + 18, end), s16(a + 16), s16(a + 14), s16(a + 12), s16(a + 10), 0); break;
        case 0x922: case 0xb23: case 0x548: case 0x228: case 0x12b: case 0x429: case 0x415: g.partial = true; break;
        default: // settings that change nothing here
      }
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      g.partial = true;
    }
    at += size;
  }
  return g.result(box);
}

function emf(d: Uint8Array, v: DataView, g: Gdi): MetaDrawing | null {
  const s32 = (at: number): number => v.getInt32(at, true), u32 = (at: number): number => v.getUint32(at, true), s16 = (at: number): number => v.getInt16(at, true), f32 = (at: number): number => v.getFloat32(at, true);
  // The frame is in hundredths of a millimetre; the reference device says how many pixels that is.
  const px = u32(72) / (u32(80) || 1) / 100, py = u32(76) / (u32(84) || 1) / 100;
  const frame = [s32(24) * px, s32(28) * py, s32(32) * px, s32(36) * py] as const;
  let box: [number, number, number, number] = [frame[0], frame[1], frame[2] - frame[0], frame[3] - frame[1]];
  if (!(box[2] > 0 && box[3] > 0)) box = [s32(8), s32(12), s32(16) - s32(8), s32(20) - s32(12)];
  g.hairline = Math.max(box[2], box[3]) / 900 || 1;
  const stock = (i: number): Tool | undefined => {
    if (i <= 5) return { kind: "brush", style: i === 5 ? "none" : "solid", color: ["#ffffff", "#c0c0c0", "#808080", "#404040", "#000000", "#000000"][i]! };
    if (i <= 8) return { kind: "pen", style: i === 8 ? 5 : 0, width: 0, color: i === 6 ? "#ffffff" : "#000000" };
    return i >= 10 && i <= 17 ? { kind: "font", height: -12, angle: 0, bold: false, italic: false, underline: false, face: "Arial", charset: 0 } : undefined;
  };
  const points = (from: number, n: number, end: number, small: boolean): Point[] => {
    const out: Point[] = [];
    const w = small ? 4 : 8;
    for (let i = 0; i < n && from + (i + 1) * w <= end; i++) out.push(small ? [s16(from + i * 4), s16(from + i * 4 + 2)] : [s32(from + i * 8), s32(from + i * 8 + 4)]);
    return out;
  };
  let mode = 1;
  for (let at = u32(4), steps = 0; at >= 88 && at + 8 <= d.length && steps < 2_000_000 && !g.full; steps++) {
    const what = u32(at), size = u32(at + 4), a = at + 8;
    if (size < 8 || what === 14) break;
    const end = Math.min(at + size, d.length);
    const s = g.s;
    const fixedMode = (): boolean => mode !== 7 && mode !== 8;
    try {
      switch (what) {
        case 9: if (!fixedMode()) { s.ww = s32(a) || 1; s.wh = s32(a + 4) || 1; } break;
        case 10: s.wx = s32(a); s.wy = s32(a + 4); break;
        case 11: if (!fixedMode()) { s.vw = s32(a) || 1; s.vh = s32(a + 4) || 1; } break;
        case 12: s.vx = s32(a); s.vy = s32(a + 4); break;
        case 17: {
          mode = u32(a);
          const unit = ({ 2: 10, 3: 100, 4: 25.4, 5: 2.54, 6: 1.7639 } as Record<number, number>)[mode]; // hundredths of a millimetre
          [s.ww, s.wh, s.vw, s.vh] = unit ? [1, 1, unit * px, -unit * py] : mode === 1 ? [1, 1, 1, 1] : [s.ww, s.wh, s.vw, s.vh];
          break;
        }
        case 18: s.opaque = u32(a) === 2; break;
        case 19: s.evenOdd = u32(a) !== 2; break;
        case 20: s.rop = u32(a); break;
        case 22: s.align = u32(a); break;
        case 24: s.text = hex(u32(a)); break;
        case 25: s.back = hex(u32(a)); break;
        case 27: s.at = [s32(a), s32(a + 4)]; if (g.path) g.path.push(`M${g.at(...s.at)}`); break;
        case 30: g.clip(g.box(s32(a), s32(a + 4), s32(a + 8), s32(a + 12))); break;
        case 33: g.save(); break;
        case 34: g.restore(s32(a)); break;
        case 35: s.world = [f32(a), f32(a + 4), f32(a + 8), f32(a + 12), f32(a + 16), f32(a + 20)]; break;
        case 36: {
          const m: M = [f32(a), f32(a + 4), f32(a + 8), f32(a + 12), f32(a + 16), f32(a + 20)], how = u32(a + 24);
          s.world = how === 1 ? [1, 0, 0, 1, 0, 0] : how === 2 ? times(s.world, m) : how === 3 ? times(m, s.world) : m;
          break;
        }
        case 37: { const i = u32(a); g.select(i & 0x80000000 ? stock(i & 0x7fffffff) : g.tools[i]); break; }
        case 38: if (u32(a) < 65536) g.tools[u32(a)] = { kind: "pen", style: u32(a + 4), width: Math.abs(s32(a + 8)), color: hex(u32(a + 16)) }; break;
        case 95: if (u32(a) < 65536) g.tools[u32(a)] = { kind: "pen", style: u32(a + 20), width: u32(a + 24), color: hex(u32(a + 32)) }; break;
        case 39: if (u32(a) < 65536) { const k = u32(a + 4); g.tools[u32(a)] = { kind: "brush", style: k === 1 ? "none" : k === 2 ? "hatch" : "solid", color: hex(u32(a + 8)), hatch: u32(a + 12) }; } break;
        case 93: case 94: if (u32(a) < 65536) {
          const bmp = bitmap(d, at + u32(a + 8), u32(a + 12), at + u32(a + 16), u32(a + 20));
          g.tools[u32(a)] = bmp ? { kind: "brush", style: "pattern", color: "#000000", href: g.keep(bmp) } : { kind: "brush", style: "solid", color: "#808080" };
        } break;
        case 82: if (u32(a) < 65536) {
          let face = "";
          for (let i = a + 32; i < a + 96 && i + 2 <= end && v.getUint16(i, true); i += 2) face += String.fromCharCode(v.getUint16(i, true));
          g.tools[u32(a)] = { kind: "font", height: s32(a + 4), angle: s32(a + 12), bold: s32(a + 20) >= 600, italic: d[a + 24] !== 0, underline: d[a + 25] !== 0, charset: d[a + 27]!, face: face || "Arial" };
        } break;
        case 40: g.tools[u32(a)] = undefined; break;
        case 2: case 85: { const p = points(a + 20, u32(a + 16), end, what === 85); g.bezier(p); break; }
        case 3: case 86: g.poly(points(a + 20, u32(a + 16), end, what === 86), true); break;
        case 4: case 87: g.poly(points(a + 20, u32(a + 16), end, what === 87), false); break;
        case 5: case 88: case 6: case 89: {
          const p = points(a + 20, u32(a + 16), end, what > 80);
          if (!p.length) break;
          if (g.path) g.path.push(what === 6 || what === 89 ? p.map((q) => `L${g.at(...q)}`).join("") : p.map((q, i) => (i % 3 ? " " : "C") + g.at(...q)).join(""));
          else if (what === 6 || what === 89) g.poly(p, false, s.at);
          else g.bezier([s.at, ...p]);
          s.at = p[p.length - 1]!;
          break;
        }
        case 7: case 8: case 90: case 91: {
          const n = u32(a + 16), small = what > 80, close = what === 8 || what === 91;
          let from = a + 24 + n * 4, path = "";
          for (let i = 0; i < n && a + 28 + i * 4 <= end; i++) {
            const c = u32(a + 24 + i * 4);
            path += points(from, c, end, small).map(([x, y], k) => (k ? (k === 1 ? "L" : " ") : "M") + g.at(x, y)).join("") + (close ? "Z" : "");
            from += c * (small ? 4 : 8);
          }
          g.draw(path, close);
          break;
        }
        case 42: g.ellipse(s32(a), s32(a + 4), s32(a + 8), s32(a + 12)); break;
        case 43: g.draw(g.box(s32(a), s32(a + 4), s32(a + 8), s32(a + 12)), true); break;
        case 44: g.round(s32(a), s32(a + 4), s32(a + 8), s32(a + 12), s32(a + 16), s32(a + 20)); break;
        case 45: case 46: case 47: case 55:
          g.pie(what === 45 ? "arc" : what === 46 ? "chord" : what === 47 ? "pie" : "arcTo", s32(a), s32(a + 4), s32(a + 8), s32(a + 12), s32(a + 16), s32(a + 20), s32(a + 24), s32(a + 28));
          break;
        case 54: {
          const to: Point = [s32(a), s32(a + 4)];
          if (g.path) g.path.push(`L${g.at(...to)}`);
          else g.poly([to], false, s.at);
          s.at = to;
          break;
        }
        case 59: g.path = []; break;
        case 60: case 68: g.lastPath = what === 68 ? "" : (g.path ?? []).join("").replace(/^(?=[LC])/, "M0 0"); g.path = null; break;
        case 61: g.path?.push("Z"); break;
        case 62: case 63: case 64: { const p = g.lastPath; g.lastPath = ""; g.draw(p, what !== 64, what !== 62); break; }
        case 67: if (g.lastPath) g.clip(g.lastPath); g.lastPath = ""; break;
        case 75: if (u32(a + 4) === 5 && u32(a) === 0) s.clip = ""; break;
        case 81: g.image(bitmap(d, at + u32(a + 40), u32(a + 44), at + u32(a + 48), u32(a + 52)), s32(a + 16), s32(a + 20), s32(a + 64), s32(a + 68), u32(a + 60)); break;
        case 80: g.image(bitmap(d, at + u32(a + 40), u32(a + 44), at + u32(a + 48), u32(a + 52)), s32(a + 16), s32(a + 20), s32(a + 32), s32(a + 36), 0); break;
        case 76: case 77: case 114: {
          const [x, y, w, h, rop] = [s32(a + 16), s32(a + 20), s32(a + 24), s32(a + 28), u32(a + 32)];
          if (u32(a + 80)) g.image(bitmap(d, at + u32(a + 76), u32(a + 80), at + u32(a + 84), u32(a + 88)), x, y, w, h, what === 114 ? 0 : rop);
          else if (rop === 0xf00021 || rop === 0x42 || rop === 0xff0062) {
            const old = s.brush;
            if (rop !== 0xf00021) s.brush = { kind: "brush", style: "solid", color: rop === 0x42 ? "#000000" : "#ffffff" };
            g.draw(g.box(x, y, x + w, y + h), true, false);
            s.brush = old;
          } else if (rop !== 0xaa0029) g.partial = true;
          break;
        }
        case 83: case 84: {
          const x = s32(a + 28), y = s32(a + 32), n = Math.min(u32(a + 36), 20_000), from = at + u32(a + 40), options = u32(a + 44), dx = at + u32(a + 64);
          if (options & 2) {
            const old = s.brush;
            s.brush = { kind: "brush", style: "solid", color: s.back };
            g.draw(g.box(s32(a + 48), s32(a + 52), s32(a + 56), s32(a + 60)), true, false);
            s.brush = old;
          }
          let text = "";
          for (let i = 0; i < n && from + (i + 1) * (what === 84 ? 2 : 1) <= end; i++) text += String.fromCharCode(what === 84 ? v.getUint16(from + i * 2, true) : d[from + i]!);
          const advance: number[] = [];
          if (u32(a + 64)) for (let i = 0; i < n && dx + i * 4 + 4 <= end; i++) advance.push(s32(dx + i * 4));
          if (options & 16) g.partial = true; // numbers of glyphs, not letters
          else g.write(text, x, y, advance.length === n && advance.some((q) => q) ? advance : null);
          break;
        }
        case 53: case 56: case 71: case 72: case 73: case 74: case 78: case 79: case 116: case 118: g.partial = true; break;
        default:
      }
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      g.partial = true;
    }
    at += size;
  }
  return g.result(box);
}
