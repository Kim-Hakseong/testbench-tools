/*
 * Reader for Publisher files from version 2002 on. A port to TypeScript of MSPUBParser.cpp of libmspub.
 * Copyright the libmspub contributors, https://git.libreoffice.org/libmspub
 * Changed: linked frames (0x28), text wrap (0x47), the sub-records of lists, cropped pictures, table rules and WordArt are read; bold and italic
 * can be switched off; a damaged part does not stop the rest; the work a file may cause is limited.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  arrange, colorRef, plainStyle, type Cell, type CharStyle, type Collector, type ColorRef, type Corners, type Fill, type Line, type ParaStyle, type RawParagraph, type RawSpan, type Shape,
} from "./pubcollect";
import type { ShapeTable } from "./pubtables";
import { EndOfData, inflate, type ByteStream } from "./pubstream";
import { addPubNote, type PubImageType, type PubRun } from "./pubtypes";

const EMU = 914400;
const MAX_DEPTH = 100;
/** Unpacked WMF and EMF of one file. */
const MAX_UNPACKED = 256 << 20;

export interface Streams { contents: ByteStream | null; quill: ByteStream | null; escher: ByteStream | null; delay: ByteStream | null }

interface Block { id: number; type: number; at: number; length: number; end: number; data: number; text: Uint8Array | null }
interface Chunk { type: number; at: number; id: number; parent: number }
interface Container { initial: number; type: number; at: number; length: number; end: number }
interface Properties { value: Map<number, number>; data: Map<number, Uint8Array> }

const CONTAINER = 0x88, TEXT = 0xc0, DUMMY = 0x78;
/** Bytes of data by type of block; -1: the length comes first. */
const LENGTHS: Record<number, number> = {
  0x78: 0, 0x05: 0, 0x08: 0, 0x0a: 0, 0x10: 2, 0x12: 2, 0x18: 2, 0x1a: 2, 0x07: 2, 0x20: 4, 0x22: 4, 0x58: 4, 0x68: 4, 0x70: 4, 0xb8: 4,
  0x28: 8, 0x38: 16, 0x48: 24, 0xc0: -1, 0x80: -1, 0x82: -1, 0x88: -1, 0x8a: -1, 0x90: -1, 0x98: -1, 0xa0: -1,
};

export function readBlock(s: ByteStream, skip = false): Block {
  s.budget.spend(4);
  const id = s.u8(), type = s.u8(), at = s.at;
  let length = LENGTHS[type] ?? 0, data = 0;
  let text: Uint8Array | null = null;
  if (length < 0) {
    length = s.u32();
    if (type === TEXT) text = s.bytes(length - 4);
    else if (skip) s.seek(at + length);
  } else if (length === 2) data = s.u16();
  else if (length === 4) data = s.u32();
  else s.skip(length);
  return { id, type, at, length, end: at + length, data, text };
}

/** The blocks inside a block. */
function* inside(s: ByteStream, b: Block, skip = true): Generator<Block> {
  s.seek(b.at + 4);
  while (s.before(b.end)) yield readBlock(s, skip);
}

function container(s: ByteStream): Container {
  s.budget.spend(4);
  const initial = s.u16(), type = s.u16(), length = s.u32();
  return { initial, type, at: s.at, length, end: s.at + length };
}
const tail = (type: number): number => (type === 0xf000 || type === 0xf002 ? 4 : 0);
function find(s: ByteStream, end: number, ...types: number[]): Container | null {
  while (s.before(end)) {
    const c = container(s);
    if (types.includes(c.type)) return c;
    s.seek(c.end + tail(c.type));
  }
  return null;
}

const signed = (v: number): number => v | 0;
const fixed = (v: number): number => (v | 0) / 65536;
const modulo = (x: number, y: number): number => ((x % y) + y) % y;

const UNDERLINES: Record<number, PubRun["underline"]> = {
  0: "none", 2: "words", 3: "double", 4: "dotted", 6: "thick", 7: "dash", 9: "dash", 10: "dash", 11: "wave", 16: "wave", 17: "dotted", 18: "dash", 19: "dash", 20: "dash", 21: "dash", 22: "dash", 23: "wave",
};

/** The pictures of Office drawings: what they are, and how many bytes stand before the data (16 more with a second checksum). */
const BLIPS: Record<number, [PubImageType, number, number[]]> = {
  0xf01a: ["emf", 0x32, [0x3d4]], 0xf01b: ["wmf", 0x32, [0x216]], 0xf01c: ["pict", 0x32, [0x542]], 0xf01d: ["jpeg", 0x11, [0x46a, 0x6e2]], 0xf01e: ["png", 0x11, [0x6e0]], 0xf01f: ["bmp", 0x11, [0x7a8]],
  0xf029: ["tiff", 0x11, [0x6e4]], 0xf02a: ["jpeg", 0x11, [0x46b, 0x6e3]],
};

/** A bitmap without the 14 bytes that a .bmp file starts with. */
function bmp(dib: Uint8Array): Uint8Array | null {
  if (dib.length < 50) return null;
  const v = new DataView(dib.buffer, dib.byteOffset, dib.byteLength);
  const head = v.getUint32(0, true), bits = v.getUint16(14, true);
  if (head < 40 || head > 200) return null;
  const colors = v.getUint32(32, true) || (bits <= 8 ? 2 ** bits : 0);
  const masks = head === 40 && v.getUint32(16, true) === 3 ? 12 : 0;
  const out = new Uint8Array(dib.length + 14);
  const o = new DataView(out.buffer);
  out.set([0x42, 0x4d]);
  o.setUint32(2, out.length, true);
  o.setUint32(10, 14 + head + masks + 4 * Math.min(colors, 256), true);
  out.set(dib, 14);
  return out;
}

export class PubReader {
  protected chunks: Chunk[] = [];
  protected documentChunk: Chunk | null = null;
  /** Number of a picture in the file, by its number in the drawing. 0: only linked. */
  private readonly delay: number[] = [];
  private unpacked = 0;

  constructor(protected readonly streams: Streams, protected readonly out: Collector) {}

  read(): void {
    const { contents, quill, escher, delay } = this.streams;
    if (quill) this.attempt(() => this.quill(quill));
    if (contents) this.attempt(() => this.contents(contents));
    if (delay) this.attempt(() => this.pictures(delay));
    if (escher) this.attempt(() => this.escher(escher));
  }

  /** Runs one step. Damage there costs only what is left of it. */
  protected attempt(step: () => void): void {
    try {
      step();
    } catch (e) {
      if (!(e instanceof EndOfData)) throw e;
      addPubNote(this.out.notes, "damaged");
    }
  }

  /** The number of a text colour, for an entry in the text. */
  protected colorIndex(entry: number): number {
    return signed(entry);
  }

  // ---- text ----------------------------------------------------------------

  protected quill(s: ByteStream): void {
    const list: { name: string; id: number; at: number }[] = [];
    const seen = new Set<number>();
    this.attempt(() => {
      for (let next = 0x18; next !== 0xffffffff && !seen.has(next);) {
        seen.add(next);
        s.seek(next + 2);
        const count = s.u16();
        next = s.u32();
        for (let i = 0; i < count; i++) {
          s.skip(2);
          const name = String.fromCharCode(...s.bytes(4));
          const id = s.u16();
          s.skip(8);
          const at = s.u32();
          s.skip(4);
          list.push({ name, id, at });
        }
      }
    });
    const lengths: number[] = [], ids: number[] = [];
    const spans: { last: number; style: CharStyle }[] = [], paras: { last: number; style: ParaStyle }[] = [];
    const ends = new Map<number, number[]>();
    let text = -1, sheets = 0;
    for (const c of list) this.attempt(() => {
      s.seek(c.at);
      switch (c.name) {
        case "TEXT": text = c.at; break;
        case "STRS": {
          const n = s.u32();
          s.seek(4 + c.at + s.u32());
          for (let i = 0; i < n && s.before(s.length); i++) lengths.push(s.u32());
          break;
        }
        case "SYID": {
          s.skip(4);
          const n = s.u32();
          for (let i = 0; i < n && s.before(s.length); i++) ids.push(s.u32());
          break;
        }
        case "PL  ": {
          const n = s.u32();
          s.skip(8);
          for (let i = 0; i < n && s.before(s.length); i++) {
            const at = s.at, length = s.u32();
            while (s.before(at + length)) {
              const b = readBlock(s, true);
              if (b.id === 1) this.out.textColors.push(colorRef(b.data));
            }
          }
          break;
        }
        case "FDPC": spans.push(...this.styles(s, c.at, () => this.charStyle(s))); break;
        case "FDPP": paras.push(...this.styles(s, c.at, () => this.paraStyle(s))); break;
        case "STSH": if (sheets++ === 1) this.styleSheet(s, c.at); break;
        case "FONT": {
          s.skip(4);
          const n = s.u32();
          s.skip(12 + 4 * n);
          for (let i = 0; i < n && s.before(s.length); i++) {
            const name = s.bytes(s.u16() * 2);
            if (name.length) this.out.fonts.push(this.out.decode(name));
            s.skip(4);
          }
          break;
        }
        case "TCD ": {
          const n = s.u32() + 1;
          s.seek(c.at + 12);
          const e: number[] = [];
          for (let i = 0; i < n && s.before(s.length); i++) e.push(s.u32() + (i === n - 1 ? 0 : 2));
          ends.set(c.id, e);
          break;
        }
        default:
      }
    });
    if (text < 0) return;
    s.seek(text);
    let done = 0, span = 0, para = 0;
    for (let j = 0; j < ids.length && j < lengths.length; j++) {
      const story: RawParagraph[] = [];
      let spansHere: RawSpan[] = [];
      let from = s.at;
      const cut = (to: number, style: CharStyle | undefined) => {
        if (to > from) spansHere.push({ bytes: s.data.subarray(from, to), style: style ?? plainStyle() });
        from = to;
      };
      const stop = Math.min(s.at + lengths[j]! * 2, s.length & ~1);
      // In steps from one end of a span or paragraph to the next.
      while (s.at < stop) {
        s.budget.spend(8);
        const spanEnd = span < spans.length ? spans[span]!.last - text : Infinity, paraEnd = para < paras.length ? paras[para]!.last - text : Infinity;
        const step = Math.max(2, Math.min(stop - s.at, 2 * Math.ceil((Math.min(spanEnd, paraEnd) - done) / 2)));
        s.skip(step);
        done += step;
        if (done >= spanEnd) cut(s.at, spans[span++]!.style);
        if (done >= paraEnd) {
          cut(s.at, spans[span]?.style ?? spans[spans.length - 1]?.style);
          if (spansHere.length) story.push({ spans: spansHere, style: paras[para]!.style });
          spansHere = [];
          para++;
        }
      }
      cut(s.at, (spans[span] ?? spans[spans.length - 1])?.style);
      if (spansHere.length) story.push({ spans: spansHere, style: paras[para]?.style ?? { tabs: [] } });
      this.out.texts.set(ids[j]!, story);
      const e = ends.get(j);
      if (e) this.out.cellEnds.set(ids[j]!, e);
    }
  }

  /** A page of styles: where each one ends in the text, and where it is described. */
  private styles<T>(s: ByteStream, at: number, read: () => T): { last: number; style: T }[] {
    const n = s.u16();
    s.skip(6);
    const last: number[] = [], where: number[] = [];
    for (let i = 0; i < n; i++) last.push(s.u32());
    for (let i = 0; i < n; i++) where.push(s.u16());
    return last.map((l, i) => {
      s.seek(at + where[i]!);
      return { last: l, style: read() };
    });
  }

  private styleSheet(s: ByteStream, at: number): void {
    s.skip(4);
    const n = s.u32();
    s.skip(12);
    const where: number[] = [];
    for (let i = 0; i < n && s.before(s.length); i++) where.push(s.u32());
    where.forEach((w, i) => {
      s.seek(at + 20 + w);
      s.skip(2);
      if (i % 2 === 0) this.out.charStyles.push(this.charStyle(s));
      else this.out.paraStyles.push(this.paraStyle(s));
    });
  }

  private paraStyle(s: ByteStream): ParaStyle {
    const r: ParaStyle = { tabs: [] };
    let bullet = 0, kind = 0, isList = false, font: number | undefined;
    let restart: number | null = null;
    const at = s.at, length = s.u32();
    while (s.before(at + length)) {
      const b = readBlock(s, true);
      switch (b.id) {
        case 0x04: r.align = ({ 1: "right", 2: "center", 6: "justify" } as const)[b.data & 0xff] ?? "left"; break;
        case 0x19: r.charStyle = b.data; break;
        case 0x34: // odd: eighths of an EMU; else a factor for letters of 96 points
          if (b.data & 1) r.spacing = { value: (((b.data - 1) / 8) * 72) / EMU, exact: true };
          else if (b.data & 2) r.spacing = { value: (((b.data - 2) / EMU) * 72) / 96, exact: false };
          break;
        case 0x12: r.before = b.data; break;
        case 0x13: r.after = b.data; break;
        case 0x0c: r.first = signed(b.data); break;
        case 0x0d: r.left = signed(b.data); break;
        case 0x0e: r.right = signed(b.data); break;
        case 0x32:
          for (const list of inside(s, b)) if (list.id === 0x28) {
            for (const entry of inside(s, list)) if (entry.type === CONTAINER) {
              s.seek(entry.at + 4);
              const tab = readBlock(s, true);
              if (tab.id === 0 && r.tabs.length < 200) r.tabs.push(tab.data);
              s.seek(entry.end);
            }
            s.seek(list.end);
          }
          s.seek(b.end);
          break;
        case 0x57:
          isList = true;
          for (const l of inside(s, b)) {
            if (l.id === 0) kind = l.data;
            else if (l.id === 1) bullet = l.data;
            else if (l.id === 2 && l.type === CONTAINER) {
              font = this.firstValue(s, l);
              s.seek(l.end);
            }
          }
          s.seek(b.end);
          break;
        case 0x15: restart = b.data; break;
        case 0x08: r.dropLines = b.data; break;
        case 0x2d: r.dropLetters = b.data; break;
        default:
      }
    }
    if (isList && (bullet || kind !== 0xff)) r.list = bullet ? { bullet, ...(font === undefined ? {} : { font }) } : { kind, restart };
    return r;
  }

  private charStyle(s: ByteStream): CharStyle {
    const r = plainStyle();
    let color = -1;
    const at = s.at, length = s.u32();
    while (s.before(at + length)) {
      const b = readBlock(s, true);
      const on = b.type !== 0x08;
      switch (b.id) {
        case 0x02: r.bold = b.type === 0x0a; break;
        case 0x03: r.italic = b.type === 0x0a; break;
        case 0x1e: r.underline = UNDERLINES[b.data & 0xff] ?? "single"; break;
        case 0x0c: r.size = (b.data * 72) / EMU; break;
        case 0x2e: color = b.data; break;
        case 0x44:
          for (const c of inside(s, b)) if (c.id === 0) { color = c.data; break; }
          s.seek(b.end);
          break;
        case 0x24: r.font = this.firstValue(s, b); s.seek(b.end); break;
        case 0x0f: r.shift = b.data === 1 ? 1 : b.data === 2 ? -1 : 0; break;
        case 0x04: r.outline = on; break;
        case 0x05: r.shadow = on; break;
        case 0x13: r.smallCaps = on; break;
        case 0x14: r.caps = on; break;
        case 0x20: if (b.data) r.stretch = b.data / 1000; break;
        default:
      }
    }
    if (color !== -1) r.color = this.colorIndex(color);
    return r;
  }

  /** The number inside the first block of a block: a font is written so. */
  private firstValue(s: ByteStream, b: Block): number {
    for (const c of inside(s, b)) if (c.type === CONTAINER) {
      s.seek(c.at + 4);
      return s.before(c.end) ? readBlock(s, true).data : 0;
    }
    return 0;
  }

  // ---- objects -------------------------------------------------------------

  protected contents(s: ByteStream): void {
    s.seek(0x1a);
    s.seek(s.u32());
    s.skip(4);
    let id = -1;
    for (let i = 0; i < 3; i++) {
      const part = readBlock(s);
      if (part.type !== 0x90) continue;
      this.attempt(() => {
        while (s.before(part.end)) {
          const b = readBlock(s);
          id++;
          if (b.type === CONTAINER) {
            let type = -1, at = -1, parent = 0;
            while (s.before(b.end)) {
              const c = readBlock(s, true);
              if (c.id === 2) type = c.data;
              else if (c.id === 4) at = c.data;
              else if (c.id === 5) parent = c.data;
            }
            if (type >= 0 && at >= 0) this.chunks.push({ type, at, id, parent });
          } else s.seek(b.end);
        }
      });
      const each = (types: number[], read: (c: Chunk) => void) => {
        for (const c of this.chunks) if (types.includes(c.type)) this.attempt(() => {
          s.seek(c.at);
          read(c);
        });
      };
      each([0x5c], (c) => this.paletteChunk(s, c));
      each([0x46], (c) => this.borderArtChunk(s, c));
      each([0x01, 0x20, 0x30, 0x31, 0x10], (c) => (c.type === 0x10 ? this.tableChunk(s, c) : this.shapeChunk(s, c)));
      each([0x44], (c) => this.documentPart(s, c));
      each([0x43], (c) => this.pageChunk(s, c));
      return;
    }
  }

  private documentPart(s: ByteStream, c: Chunk): void {
    const end = c.at + s.u32();
    while (s.before(end)) {
      const b = readBlock(s);
      if (b.id === 0x12) {
        while (s.before(b.end)) {
          const v = readBlock(s, true);
          if (v.id === 1) this.out.width = v.data / EMU;
          else if (v.id === 2) this.out.height = v.data / EMU;
        }
      } else if (b.id === 0x02) {
        for (const p of inside(s, b)) if (p.id === 0) this.out.pageOrder.push(p.data);
      } else s.seek(b.end);
    }
  }

  private pageChunk(s: ByteStream, c: Chunk): void {
    const end = c.at + s.u32();
    if (![0x10d, 0x110, 0x113, 0x117].includes(c.id)) this.out.addPage(c.id);
    while (s.before(end)) {
      const b = readBlock(s);
      if (b.id === 0x0a) this.out.backgrounds.set(c.id, b.data);
      else if (b.id === 0x02) {
        while (s.before(b.end)) {
          const p = readBlock(s, true);
          if (p.type === 0x70) this.out.pageOf.set(p.data, c.id);
        }
      } else if (b.id === 0x0e) {
        if (b.text?.some((v) => v !== 0)) this.out.masters.add(c.id);
      } else if (b.id === 0x0d) this.out.masterOf.set(c.id, b.data);
      else s.seek(b.end);
    }
  }

  private paletteChunk(s: ByteStream, c: Chunk): void {
    const end = c.at + s.u32();
    while (s.before(end)) {
      const b = readBlock(s);
      if (b.type === 0xa0) while (s.before(b.end)) {
        const entry = readBlock(s);
        if (entry.type === CONTAINER) {
          while (s.before(entry.end)) {
            const v = readBlock(s, true);
            if (v.id === 1) this.out.palette.push([v.data & 0xff, (v.data >> 8) & 0xff, (v.data >> 16) & 0xff]);
          }
        } else if (entry.type === DUMMY) this.out.palette.push([0, 0, 0]);
        s.seek(entry.end);
      }
      s.seek(b.end);
    }
  }

  private borderArtChunk(s: ByteStream, c: Chunk): void {
    const end = c.at + s.u32();
    while (s.before(end)) {
      const b = readBlock(s, true);
      if (b.id !== 2) continue;
      s.seek(b.at + 4);
      while (s.before(b.end)) {
        const entry = readBlock(s);
        const art = { images: [] as number[], offsets: [] as number[] };
        this.out.borderArts.push(art);
        while (s.before(entry.end)) {
          const part = readBlock(s, true);
          if (part.id === 0x0a) {
            s.seek(part.at + 4);
            while (s.before(part.end)) {
              const holder = readBlock(s);
              if (holder.id !== 0) continue;
              const image = readBlock(s);
              if (image.id !== 1) continue;
              art.images.push(this.out.borderImages.length);
              this.out.borderImages.push({ type: "wmf", data: s.upTo(Math.max(0, image.length - 4)) });
              s.seek(image.end);
            }
          } else if (part.id === 0x08) {
            for (const o of inside(s, part)) if (o.id === 0) art.offsets.push(o.data);
          }
        }
        s.seek(entry.end);
      }
      s.seek(b.end);
    }
  }

  private shapeChunk(s: ByteStream, c: Chunk): void {
    const shape = this.out.shape(c.id);
    const end = s.at + s.u32();
    shape.stretchArt = true;
    while (s.before(end)) {
      const b = readBlock(s, true);
      switch (b.id) {
        case 0x09: shape.borderArt = b.data; break;
        case 0x07: shape.stretchArt = false; break;
        case 0x27: if (c.type !== 0x30 && c.type !== 0x31) shape.text = b.data; break;
        case 0x28: shape.chain = b.data; break;
        case 0x35: shape.valign = b.data === 1 ? "middle" : b.data === 2 ? "bottom" : "top"; break;
        case 0xb7: if (b.data) shape.cropType = b.data; break;
        case 0x47:
          for (const o of inside(s, b)) if (shape.wraps.length < 1000) shape.wraps.push(o.data);
          s.seek(b.end);
          break;
        default:
      }
    }
  }

  private tableChunk(s: ByteStream, c: Chunk): void {
    const end = s.at + s.u32();
    let cells = -1, rows = 0, columns = 0;
    let sizes: Block | null = null;
    let text: number | undefined;
    while (s.before(end)) {
      const b = readBlock(s, true);
      if (b.id === 0x6b) cells = b.data;
      else if (b.id === 0x66) rows = b.data;
      else if (b.id === 0x67) columns = b.data;
      else if (b.id === 0x6d) sizes = b;
      else if (b.id === 0x27) text = b.data;
    }
    if (!sizes || rows * columns > 1 << 20) return;
    const width: number[] = [], height: number[] = [];
    for (const b of inside(s, sizes)) if (b.id === 0) {
      for (const v of inside(s, b)) if (v.id === 2) {
        if (width.length < columns) width.push(v.data);
        else if (height.length < rows) height.push(v.data);
      }
      s.seek(b.end);
    }
    const list: Cell[] = [];
    const chunk = this.chunks.find((x) => x.type === 0x63 && x.id === cells);
    if (height.length === rows && width.length === columns && chunk) {
      s.seek(chunk.at);
      const last = chunk.at + s.u32();
      while (s.before(last)) {
        const b = readBlock(s, true);
        if (b.id !== 2) continue;
        for (const item of inside(s, b)) if (item.id === 0) {
          const cell: Cell = { row: 0, toRow: 0, column: 0, toColumn: 0 };
          for (const v of inside(s, item)) {
            if (v.id === 1) cell.row = v.data;
            else if (v.id === 2) cell.toRow = v.data;
            else if (v.id === 3) cell.column = v.data;
            else if (v.id === 4) cell.toColumn = v.data;
          }
          s.seek(item.end);
          list.push(cell);
        }
        s.seek(b.end);
      }
    }
    const shape = this.out.shape(c.id);
    shape.table = { rows: height, columns: width, cells: list };
    if (text !== undefined) shape.text = text;
  }

  // ---- pictures and drawings -----------------------------------------------

  private pictures(s: ByteStream): void {
    while (s.before(Infinity)) {
      const c = container(s);
      const blip = BLIPS[c.type];
      let type: PubImageType = "unknown";
      let data: Uint8Array = new Uint8Array(0);
      if (blip) {
        const [kind, head, single] = blip;
        type = kind;
        const second = single.includes(c.initial >> 4) ? 0 : 16;
        const at = c.at + head + second;
        data = s.data.subarray(Math.min(at, s.length), Math.min(c.end, s.length));
        if (head === 0x32) {
          // 34 bytes about size and packing; 0 at the 33rd means packed
          if (s.data[at - 2] !== 0xfe) data = inflate(data, Math.min(64 << 20, MAX_UNPACKED - this.unpacked));
          this.unpacked += data.length;
        } else if (type === "bmp") data = bmp(data) ?? data;
      }
      this.out.images.push({ type, data });
      s.seek(c.end);
    }
  }

  private escher(s: ByteStream): void {
    const all = find(s, Infinity, 0xf000);
    if (all) {
      const store = find(s, Infinity, 0xf001);
      if (store) this.attempt(() => {
        let next = 1;
        while (s.before(store.end)) {
          const at = s.at;
          s.skip(10);
          const checksum = s.bytes(16);
          this.delay.push(checksum.some((v) => v !== 0) ? next++ : 0);
          s.seek(at + 44);
        }
      });
      s.seek(all.end + tail(0xf000));
    }
    for (let page = find(s, Infinity, 0xf002); page; page = find(s, Infinity, 0xf002)) {
      const end = page.end;
      this.attempt(() => {
        for (let group = find(s, end, 0xf003); group; group = find(s, end, 0xf003)) this.group(s, group, { system: [0, 0, 0, 0], box: [0, 0, 0, 0] }, 0);
      });
      s.seek(Math.max(s.at, Math.min(end, s.length)) + tail(0xf002));
    }
  }

  private group(s: ByteStream, g: Container, parent: Frame, depth: number): void {
    if (depth > MAX_DEPTH) return;
    const mine: Frame = { ...parent };
    for (let c = find(s, g.end, 0xf003, 0xf004); c; c = find(s, g.end, 0xf003, 0xf004)) {
      const at = c;
      if (at.type === 0xf003) {
        this.out.beginGroup();
        try {
          this.group(s, at, mine, depth + 1);
        } finally {
          this.out.endGroup();
        }
        s.seek(Math.max(at.end, s.at));
      } else {
        this.drawing(s, at, mine);
        s.seek(at.end);
      }
    }
  }

  private drawing(s: ByteStream, sp: Container, parent: Frame): void {
    const part = (...types: number[]): Container | null => {
      s.seek(sp.at);
      return find(s, sp.end, ...types);
    };
    const system = parent.system;
    let leader = false;
    const own = part(0xf009);
    if (own) {
      s.seek(own.at);
      parent.system = arrange(s.s32(), s.s32(), s.s32(), s.s32());
    }
    let type = 1, flags = 0;
    const fsp = part(0xf00a);
    if (fsp) {
      type = fsp.initial >> 4;
      s.seek(fsp.at + 4);
      flags = s.u32();
      leader = (flags & 1) !== 0;
    }
    const client = part(0xf011);
    const id = client ? this.numbers(s, client).get(0x6801) : undefined;
    const main = part(0xf00b);
    if (id === undefined) {
      this.tableRule(s, sp, main);
      return;
    }
    const shape = this.out.shape(id);
    shape.type = type;
    shape.mirror = [(flags & 0x40) !== 0, (flags & 0x80) !== 0];
    if (leader) this.out.nameGroup(id);
    else this.out.place(id);
    const anchor = part(0xf010, 0xf00f);
    if (!anchor && !leader) return;
    if (type === 202 || type === 75) shape.type = 1;
    let sideways = false;
    const third = part(0xf122);
    const more = third ? this.numbers(s, third) : new Map<number, number>();
    if (main) {
      const p = this.properties(s, main);
      this.look(shape, p, more);
      const turned = modulo(shape.rotation, 360);
      sideways = (turned >= 45 && turned < 135) || (turned >= 225 && turned < 315);
    }
    if (anchor) {
      let box: Corners;
      if (anchor.type === 0xf010) {
        const a = this.numbers(s, anchor);
        const v = (k: number): number => signed(a.get(k) ?? 0);
        box = arrange(v(0x2001), v(0x2002), v(0x2003), v(0x2004));
      } else {
        s.seek(anchor.at);
        const x = (parent.box[2] - parent.box[0]) / (system[2] - system[0] || 1), y = (parent.box[3] - parent.box[1]) / (system[3] - system[1] || 1);
        const X = (): number => (s.s32() - system[0]) * x + parent.box[0], Y = (): number => (s.s32() - system[1]) * y + parent.box[1];
        box = arrange(X(), Y(), X(), Y());
      }
      if (sideways) {
        // The file gives the box of a shape that lies on its side as it stands on the page.
        const [w, h] = [box[2] - box[0], box[3] - box[1]], cx = box[0] + w / 2, cy = box[1] + h / 2;
        box = [cx - h / 2, cy - w / 2, cx + h / 2, cy + w / 2];
      }
      shape.corners = box;
      if (own) parent.box = box;
    }
  }

  /** The look of a shape from its properties. */
  private look(shape: Shape, p: Properties, more: Map<number, number>): void {
    const v = (k: number): number | undefined => p.value.get(k);
    const recolor = more.get(0x011a);
    if (recolor !== undefined) shape.recolor = colorRef(recolor);
    const picture = v(0x4104);
    if (picture !== undefined) {
      if (picture > 0) shape.image = this.delay[picture - 1] || 0x7fffffff;
      shape.brightness = Math.min(1, Math.max(-1, signed(v(0x0109) ?? 0) / 32768));
      shape.clear = v(0x0107) === 0xffffff;
      const c = signed(v(0x0108) ?? 0x10000) / 65536;
      shape.contrast = c === 1 ? 0 : c;
    }
    const back = v(0x01c2);
    if (back !== undefined && back !== 0xffffffff) shape.back = colorRef(back);
    for (let i = 0; i < 4; i++) {
      shape.crop[i] = signed(v(0x0100 + i) ?? 0);
      shape.wrapDistance[i] = v(0x0384 + i) ?? shape.wrapDistance[i]!;
    }
    const lineFlags = v(0x01ff), geometry = v(0x017f), color = v(0x01c0);
    let width = 0;
    shape.lines = [];
    if (lineOn(lineFlags, geometry)) {
      if (color !== undefined) {
        width = v(0x01cb) ?? 9525;
        shape.lines.push({ color: colorRef(color), width, exists: true });
      } else if (lineOn(more.get(0x01ff))) {
        // Top, right, bottom and left have colours of their own.
        for (const at of [0x0580, 0x05c0, 0x0600, 0x0540]) {
          const c = more.get(at);
          const line: Line = c !== undefined && lineOn(more.get(at + 0x3f)) ? { color: colorRef(c), width: more.get(at + 0x0b) ?? 9525, exists: true } : { color: colorRef(0), width: 0, exists: false };
          shape.lines.push(line);
        }
        width = more.get(0x058b) ?? 0;
        const left = more.get(0x057f) ?? 0;
        shape.inside = (left & (1 << 22)) !== 0 && (!(left & (1 << 21)) || (left & (1 << 5)) !== 0) && (left & (1 << 6)) !== 0;
      }
    }
    shape.fill = this.fill(p, shape);
    for (let i = 0; i < 8; i++) {
      const a = v(0x0147 + i);
      if (a !== undefined) shape.adjust.set(i, signed(a));
    }
    const rotation = v(0x0004);
    shape.rotation = rotation === undefined ? 0 : modulo(fixed(rotation), 360);
    shape.margins = [v(0x0081) ?? 36576, v(0x0082) ?? 36576, v(0x0083) ?? 36576, v(0x0084) ?? 36576].map((m) => Math.max(0, signed(m))) as Corners;
    const flow = v(0x0088) ?? 0;
    shape.flow = flow === 2 ? 2 : flow === 1 || flow === 3 || flow === 5 ? 1 : 0;
    const dash = v(0x01ce);
    if (dash) shape.dash = dashes(dash, width / EMU, v(0x01d7) === 0);
    shape.columns = more.get(0x008c) || 1;
    shape.gap = more.get(0x008d) ?? 0;
    shape.begin = v(0x01d0) ?? 0;
    shape.end = v(0x01d1) ?? 0;
    const shadow = v(0x023f);
    if (shadow !== undefined && shadow & (1 << 17) && shadow & 2) {
      shape.shadow = { type: v(0x0200) ?? 0, x: signed(v(0x0205) ?? 0x6338), y: signed(v(0x0206) ?? 0x6338), opacity: fixed(v(0x0204) ?? 0x10000), color: colorRef(v(0x0201) ?? 0x808080) };
    }
    if ((v(0x02bf) ?? 0) & 8) addPubNote(this.out.notes, "effect-3d");
    const points = p.data.get(0x0145);
    if (points) {
      const list = numbersOf(points);
      const table: ShapeTable = { v: list, e: null, c: [], a: [], w: v(0x0142) ?? 21600, h: v(0x0143) ?? 21600, m: 0 };
      const steps = p.data.get(0x0146);
      if (steps && steps.length >= 6) {
        table.e = [];
        for (let i = 6; i + 1 < steps.length; i += 2) table.e.push(steps[i]! | (steps[i + 1]! << 8));
      }
      if (list.length >= 4) shape.custom = table;
    }
    const letters = p.data.get(0x00c0), textFlags = v(0x00ff) ?? 0;
    if (letters && letters.length > 2) {
      const text = (b: Uint8Array | undefined): string => (b ? this.utf16(b).replace(/\0.*$/s, "") : "");
      shape.wordart = {
        text: text(letters).replace(/\r\n?/g, "\n"), font: text(p.data.get(0x00c5)) || "Arial", size: fixed(v(0x00c3) ?? 36 << 16), bold: (textFlags & 0x20) !== 0, italic: (textFlags & 0x10) !== 0,
        vertical: (textFlags & 0x2000) !== 0, align: v(0x00c2) ?? 1,
      };
      if (!shape.wordart.text.trim()) delete shape.wordart;
    }
  }

  private utf16(b: Uint8Array): string {
    let s = "";
    for (let i = 0; i + 1 < b.length && i < 20_000; i += 2) s += String.fromCharCode(b[i]! | (b[i + 1]! << 8));
    return s;
  }

  private fill(p: Properties, shape: Shape): Fill | undefined {
    const v = (k: number): number | undefined => p.value.get(k);
    const type = v(0x0180) ?? 0;
    const color = v(0x0181), back = v(0x0183);
    const flags = v(0x01bf);
    const opacity = (k: number): number => Math.min(1, (v(k) ?? 0x10000) / 0xffff);
    if (type === 0) {
      if (flags !== undefined && (flags & 0xf0) === 0) return undefined;
      if (color === undefined) return shape.wordart || p.data.has(0x00c0) ? { kind: "solid", color: colorRef(0xffffff), opacity: 1 } : undefined;
      return { kind: "solid", color: colorRef(color), opacity: opacity(0x0182) };
    }
    if (type === 1 || type === 2 || type === 3) {
      const image = this.delay[(v(0x4186) ?? 0) - 1];
      if (!image) return undefined;
      return type === 1 ? { kind: "picture", image, tile: true, fg: colorRef(color ?? 0xffffff), bg: colorRef(back ?? 0xffffff) } : { kind: "picture", image, tile: type === 2 };
    }
    if (type < 4 || type > 7) return undefined;
    const main = color ?? 0xffffff;
    const first: ColorRef = colorRef(main), second: ColorRef = colorRef(back ?? 0xffffff, main);
    const o1 = opacity(0x0182), o2 = opacity(0x0184);
    const focus = ((v(0x018c) ?? 0) << 16) >> 16;
    let angle = signed(v(0x018b) ?? 0) >> 16;
    if (angle === -135) angle = -45;
    else if (angle === -45) angle = 225;
    const stops: { color: ColorRef; at: number; opacity: number }[] = [];
    const list = p.data.get(0x0197);
    if (list && list.length > 6) {
      const n = Math.min(list[0]! | (list[1]! << 8), Math.floor((list.length - 6) / 8), 200);
      const view = new DataView(list.buffer, list.byteOffset, list.byteLength);
      for (let i = 0; i < n; i++) {
        const c = colorRef(view.getUint32(6 + i * 8, true));
        const at = Math.trunc(fixed(view.getUint32(10 + i * 8, true)) * 100);
        if (focus === 0) stops.push({ color: c, at, opacity: o1 });
        else if (focus === 100) stops.unshift({ color: c, at: 100 - at, opacity: o1 });
        else if (focus > 0) stops.push({ color: c, at: at / 2, opacity: o1 });
        else stops.unshift({ color: c, at: (100 - at) / 2, opacity: o1 });
      }
      if (focus && focus !== 100) for (const x of [...stops].reverse()) if (x.at !== 50) stops.push({ ...x, at: 100 - x.at });
    } else if (focus === 0) stops.push({ color: first, at: 0, opacity: o1 }, { color: second, at: 100, opacity: o2 });
    else if (focus === 100) stops.push({ color: second, at: 0, opacity: o2 }, { color: first, at: 100, opacity: o1 });
    else if (focus > 0) stops.push({ color: second, at: 0, opacity: o2 }, { color: first, at: focus, opacity: o1 }, { color: second, at: 100, opacity: o2 });
    else stops.push({ color: first, at: 0, opacity: o1 }, { color: second, at: 100 + focus, opacity: o2 }, { color: first, at: 100, opacity: o1 });
    return { kind: "gradient", type, angle, to: [0x018d, 0x018e, 0x018f, 0x0190].map((k) => fixed(v(k) ?? 0)) as Corners, stops };
  }

  /** Lines and fills of a table are shapes that name the table and the grid lines, or the number of the cell. */
  private tableRule(s: ByteStream, sp: Container, main: Container | null): void {
    if (!main) return;
    s.seek(sp.at);
    let grid: Map<number, number> | null = null;
    for (let c = find(s, sp.end, 0xf010, 0xf00f, 0xf011); c; c = find(s, sp.end, 0xf010, 0xf00f, 0xf011)) {
      const values = new Map<number, number>();
      let named = false;
      s.seek(c.at + 4);
      while (s.at + 1 < c.end && s.before(c.end)) {
        const id = s.u8(), type = s.u8();
        const size = [0x08, 0x0a, 0x00].includes(type) ? 0 : [0x10, 0x18, 0x12].includes(type) ? 2 : 4;
        if (type === 0x68) named = true;
        if (!values.has(id)) values.set(id, size === 0 ? 0 : size === 2 ? s.u16() : s.u32());
        else s.skip(size);
      }
      if (named) grid = values;
      s.seek(c.end);
    }
    if (!grid) return;
    const g = (k: number): number => grid!.get(k) ?? 0;
    const p = this.properties(s, main);
    const v = (k: number): number => p.value.get(k) ?? 0;
    const type = g(1);
    const list = this.out.rules.get(g(2)) ?? [];
    this.out.rules.set(g(2), list);
    if (list.length > 20_000 || type > 2) return;
    // A line is a thin box that is filled, so its colour stands with the fill as well.
    const color = v(0x01bf) & 0x10 && v(0x01bf) & 0x100000 ? p.value.get(0x0181) : type !== 0 && v(0x01ff) & 0x80000 && v(0x01ff) & 8 ? p.value.get(0x01c0) : undefined;
    if (color !== undefined) list.push({ type, cell: g(3), row: g(4), column: g(5), toRow: g(6), toColumn: g(7), color: colorRef(color), width: p.value.get(0x01cb) ?? 9525 });
  }

  /** Pairs of a key (2 bytes) and a number (4 bytes). */
  private numbers(s: ByteStream, c: Container): Map<number, number> {
    const out = new Map<number, number>();
    s.seek(c.at + (c.type === 0xf010 || c.type === 0xf011 ? 4 : 0));
    try {
      while (s.before(c.end)) {
        const k = s.u16();
        out.set(k, s.u32());
      }
    } catch (e) {
      if (!(e instanceof EndOfData)) throw e;
    }
    return out;
  }

  /** The properties of a shape: numbers first, then the longer data in the same order. */
  private properties(s: ByteStream, c: Container): Properties {
    const out: Properties = { value: new Map(), data: new Map() };
    s.seek(c.at);
    const long: [number, number][] = [];
    for (let i = c.initial >> 4; i > 0 && s.before(c.end); i--) {
      const k = s.u16(), value = s.u32();
      out.value.set(k & 0x8000 ? k & 0x3fff : k, value);
      if (k & 0x8000) long.push([k & 0x3fff, value]);
    }
    for (const [k, length] of long) {
      if (!length || !s.before(c.end)) continue;
      let n = length;
      if (ARRAYS.has(k) && s.at + 6 <= c.end) {
        // Some files count the 6 bytes in front of a list, others do not.
        const count = s.data[s.at]! | (s.data[s.at + 1]! << 8);
        const each = s.data[s.at + 4]! | (s.data[s.at + 5]! << 8);
        n = count * (each === 0xfff0 ? 4 : each) + 6;
      }
      if (s.at + n > c.end) break;
      out.data.set(k, s.bytes(n));
    }
    return out;
  }
}

interface Frame { system: Corners; box: Corners }

const ARRAYS = new Set([0x0145, 0x0146, 0x0151, 0x0155, 0x0156, 0x0157, 0x0158, 0x0197, 0x01cf, 0x0383]);

const lineOn = (flags: number | undefined, geometry?: number): boolean =>
  flags !== undefined && !(flags & (1 << 19) && !(flags & (1 << 3))) && (geometry === undefined || !(geometry & (1 << 12)) || (geometry & (1 << 28)) !== 0);

/** Points of a drawing: x and y in turn. */
function numbersOf(b: Uint8Array): number[] {
  if (b.length < 6) return [];
  const count = b[0]! | (b[1]! << 8);
  let size = b[4]! | (b[5]! << 8);
  if (size === 0xfff0) size = 4;
  if (size !== 2 && size !== 4 && size !== 8) return [];
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: number[] = [];
  for (let i = 0, at = 6; i < count && at + size <= b.length; i++, at += size) {
    if (size === 2) out.push(b[at]!, b[at + 1]!);
    else if (size === 4) out.push(v.getInt16(at, true), v.getInt16(at + 2, true));
    else out.push(v.getInt32(at, true), v.getInt32(at + 4, true));
  }
  return out;
}

/** Office draws its dashes in widths of the line. */
function dashes(kind: number, width: number, round: boolean): Shape["dash"] {
  const make = (gap: number, ...dots: [number, number][]): Shape["dash"] => ({ gap: gap * width, round, dots: dots.map(([length, count]) => ({ length: length * width, count })) });
  switch (kind) {
    case 1: return make(1, [3, 1]);
    case 2: return make(1, [1, 1]);
    case 3: return make(1, [3, 1], [1, 1]);
    case 4: return make(1, [3, 1], [1, 2]);
    case 5: return make(3, [1, 1]);
    case 6: return make(3, [4, 1]);
    case 7: return make(3, [8, 1]);
    case 8: return make(3, [4, 1], [1, 1]);
    case 9: return make(3, [8, 1], [1, 1]);
    case 10: return make(3, [8, 1], [1, 2]);
    default: return undefined;
  }
}
