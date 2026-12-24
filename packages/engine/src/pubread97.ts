/*
 * Reader for files of Publisher 97, 98 and 2000. A port to TypeScript of MSPUBParser2k.cpp and MSPUBParser97.cpp of libmspub.
 * Copyright the libmspub contributors, https://git.libreoffice.org/libmspub
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { arrange, colorRef, plainStyle, type CharStyle, type Collector, type Line, type RawParagraph, type Rgb } from "./pubcollect";
import { PubReader, type Streams } from "./pubread";
import type { ByteStream } from "./pubstream";

const EMU = 914400;

const COLORS = ("000000 ffffff ff0000 00ff00 0000ff ffff00 00ffff ff00ff 808080 c0c0c0 800000 008000 000080 808000 008080 800080 ff9933 330033 000099 009900 999900 cc6600 990000 cc99cc 6666ff 66ff66 ffff99 ffcc99 " +
  "ff6666 ff9900 0066ff ffcc00 990033 663300 424242 ff9966 993300 ff6600 333300 99cc00 ffff99 003300 339966 ccffcc 003366 33cccc ccffff 3366ff 00ccff 99ccff 333399 666699 993366 cc99ff 333333 969696").split(" ");

/** Shape numbers of Publisher 97 to 2000 as those of Office. */
const SHAPES: Record<number, number> = {
  0x01: 6, 0x03: 68, 0x04: 12, 0x05: 74, 0x06: 5, 0x07: 7, 0x09: 70, 0x0a: 59, 0x0b: 64, 0x0c: 4, 0x0d: 8, 0x0e: 55, 0x0f: 91, 0x10: 92, 0x12: 56, 0x13: 15, 0x15: 101, 0x16: 71,
  0x18: 9, 0x1c: 72, 0x1d: 95, 0x1e: 10, 0x1f: 11, 0x20: 16, 0x22: 73,
};

const rgbOf = (v: number): Rgb => {
  const kind = v >>> 24;
  if (kind === 0x80 || kind === 0) {
    const c = parseInt(COLORS[v & 0xff] ?? "0", 16);
    return [c >> 16, (c >> 8) & 0xff, c & 0xff];
  }
  return kind === 0x90 || kind === 0x20 ? [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff] : [0, 0, 0];
};
/** An entry of these versions as the later ones write it. */
function translate(v: number): number {
  const kind = v >>> 24;
  if (kind === 0xc0 || kind === 0xe0) return (v & 0xff) | (0x08 << 24);
  const [r, g, b] = rgbOf(v);
  return r | (g << 8) | (b << 16);
}
/** Width of a line in EMU. */
function lineWidth(v: number): number {
  const quarters = v === 0x81 ? 0 : v > 0x81 ? Math.floor((v - 0x81) / 3) * 4 + ((v - 0x81) % 3) + 1 : v * 4;
  return Math.floor((quarters * EMU) / 288);
}

interface Part { kind: "page" | "document" | "picture" | "data" | "shape" | "palette" | "group" | "other"; at: number; id: number; parent: number }
const KINDS: Record<number, Part["kind"]> = { 0x14: "page", 0x15: "document", 0x02: "picture", 0x21: "data", 0x00: "shape", 0x04: "shape", 0x05: "shape", 0x06: "shape", 0x07: "shape", 0x08: "shape", 0x47: "palette", 0x0f: "group" };

export class PubReader2000 extends PubReader {
  protected parts: Part[] = [];
  /** Read the pages too that usually hold nothing but Publisher's own things. Their numbers are known from a few files only. */
  everyPage = false;
  /** Where things stand in the description of a shape; other places in version 97. */
  protected offsets = { text: 0x58, textKind: 0x08, line: 0x2c, sides: 0x35, fill: 0x2a, color: 0x22 };
  private readonly colorNumbers = new Map<number, number>();
  private readonly expanded = new Set<number>();
  private readonly reading: number[] = [];

  constructor(streams: Streams, out: Collector) {
    super(streams, out);
  }

  override read(): void {
    const { contents, quill } = this.streams;
    if (contents) this.attempt(() => this.contents(contents));
    if (quill) this.attempt(() => this.quill(quill));
  }

  protected override colorIndex(entry: number): number {
    const color = translate(entry >>> 0);
    let n = this.colorNumbers.get(color);
    if (n === undefined) {
      this.colorNumbers.set(color, (n = this.out.textColors.length));
      this.out.textColors.push(colorRef(color >>> 0));
    }
    return n;
  }

  protected texts(_s: ByteStream): void {}
  protected size(s: ByteStream, at: number): void {
    s.seek(at + 0x14);
    this.out.width = s.u32() / EMU;
    this.out.height = s.u32() / EMU;
  }
  protected coordinate(v: number): number {
    return v;
  }

  protected override contents(s: ByteStream): void {
    this.attempt(() => this.texts(s));
    s.seek(0x16);
    s.seek(s.u32());
    const count = s.u16();
    this.attempt(() => {
      for (let i = 0; i < count; i++) {
        s.skip(2);
        const id = s.u16(), parent = s.u16(), at = s.u32();
        const next = s.at;
        s.seek(at);
        if (s.before(s.length - 1)) this.parts.push({ kind: KINDS[s.u16()] ?? "other", at, id, parent });
        s.seek(next);
      }
    });
    const each = (kind: Part["kind"], read: (p: Part) => void) => {
      for (const p of this.parts) if (p.kind === kind) this.attempt(() => read(p));
    };
    each("document", (p) => this.size(s, p.at));
    each("palette", (p) => {
      s.seek(p.at + 0xa0);
      for (let i = 0; i < 8; i++) this.out.palette.push(rgbOf(s.u32()));
    });
    each("data", (p) => {
      s.seek(p.at + 4);
      this.out.images.push({ type: "wmf", data: s.upTo(s.u32()) });
    });
    const pages = new Set(this.parts.filter((p) => p.kind === "page").map((p) => p.id));
    for (const p of this.parts) if (["shape", "picture", "group"].includes(p.kind) && pages.has(p.parent) && (this.everyPage || ![0x116, 0x108, 0x10b, 0x10d, 0x119, 0x109].includes(p.parent))) {
      this.out.addPage(p.parent);
      this.attempt(() => this.object(s, p, p.parent));
    }
  }

  private object(s: ByteStream, p: Part, page: number): void {
    if (this.reading.includes(p.id) || this.reading.length >= 100) return;
    this.reading.push(p.id);
    try {
      this.describe(s, p, page);
    } finally {
      this.reading.pop();
    }
  }

  private describe(s: ByteStream, p: Part, page: number): void {
    const { out, offsets: o } = this;
    s.budget.spend(50);
    const shape = out.shape(p.id);
    out.pageOf.set(p.id, page);
    shape.inside = true;
    s.seek(p.at);
    const kind = s.u16();
    if (kind === 0x0f) {
      // Children are turned as if there were no group, so the group itself is not.
      if (this.expanded.has(p.id)) return;
      this.expanded.add(p.id);
      this.corners(s, p);
      out.beginGroup();
      out.nameGroup(p.id);
      for (const child of this.parts) if (child.parent === p.id && ["shape", "picture", "group"].includes(child.kind)) this.attempt(() => this.object(s, child, page));
      out.endGroup();
      return;
    }
    const line = kind === 0x04, rectangle = kind === 0x02 || kind === 0x05 || kind === o.textKind;
    let flags = 0;
    shape.type = 1;
    if (line) {
      shape.type = 20;
      flags = 0x41;
    } else if (kind === 0x06) {
      s.seek(p.at + 0x31);
      shape.type = SHAPES[s.u8()] ?? 1;
      flags = 0x33;
    } else if (kind === 0x07) shape.type = 3;
    if (kind === o.textKind) {
      s.seek(p.at + o.text);
      shape.text = s.u16();
      shape.margins = [36576, 36576, 36576, 36576];
    }
    s.seek(p.at + 4);
    const tenths = s.u16();
    if (!line) shape.rotation = (3600 - (tenths % 3600)) % 3600 / 10;
    this.corners(s, p);
    if (flags) {
      s.seek(p.at + flags);
      const f = s.u8();
      shape.mirror = [(f & 0x12) !== 0, (f & 1) !== 0];
    }
    if (kind === 0x02) {
      const i = this.parts.filter((x) => x.kind === "data").findIndex((x) => x.parent === p.id);
      if (i >= 0) shape.image = i + 1;
    } else {
      s.seek(p.at + o.fill);
      if (s.u8() === 2) {
        s.seek(p.at + o.color);
        shape.fill = { kind: "solid", color: colorRef(translate(s.u32()) >>> 0), opacity: 1 };
      }
    }
    const side = (): Line => {
      const w = s.u8();
      return { width: lineWidth(w), exists: w !== 0, color: colorRef(translate(s.u32()) >>> 0) };
    };
    s.seek(p.at + o.line);
    const left = side();
    if (rectangle) {
      s.seek(p.at + o.sides);
      for (let i = 0; i < 3; i++) {
        if (i) s.skip(1);
        shape.lines.push(side());
      }
    }
    shape.lines.push(left);
    out.place(p.id);
  }

  private corners(s: ByteStream, p: Part): void {
    s.seek(p.at + 6);
    const c = [s.s32(), s.s32(), s.s32(), s.s32()].map((v) => this.coordinate(v)) as [number, number, number, number];
    this.out.shape(p.id).corners = arrange(...c);
  }
}

export class PubReader97 extends PubReader2000 {
  private banner = false;
  protected override offsets = { text: 0x46, textKind: 0x00, line: 0x22, sides: 0x2d, fill: 0x20, color: 0x18 };

  protected override size(s: ByteStream, at: number): void {
    s.seek(at + 0x12);
    this.banner = s.u16() === 7;
    this.out.width = s.u32() / EMU;
    this.out.height = s.u32() / EMU;
  }
  protected override coordinate(v: number): number {
    return v - (this.banner ? 120 : 25) * EMU;
  }

  /** One text for all frames: a form feed ends a frame. */
  protected override texts(s: ByteStream): void {
    s.seek(0x12);
    s.seek(s.u32());
    s.skip(14);
    const start = s.u32(), end = s.u32(), first = s.u16(), second = s.u16();
    const spans = this.spans(s, first, second);
    s.seek(start);
    const chars = s.upTo(end - start);
    this.out.decode = decoderFor(chars);
    let story: RawParagraph[] = [], runs: RawParagraph["spans"] = [];
    let from = 0, span = 0, number = 0;
    const cut = (to: number) => {
      const bytes = chars.subarray(from, to).filter((c) => c !== 0x0c && c !== 0x0d && c !== 0x0a);
      if (bytes.length || !runs.length) runs.push({ bytes, style: spans[span]?.style ?? plainStyle() });
      from = to;
    };
    for (let i = 1; i <= chars.length; i++) {
      while (span < spans.length && spans[span]!.end < i) span++;
      const c = chars[i - 1]!;
      const paragraph = c === 0x0a && chars[i - 2] === 0x0d, frame = c === 0x0c;
      if (spans[span]?.end === i || paragraph || frame || i === chars.length) cut(i);
      if (paragraph || frame || i === chars.length) {
        if (runs.some((r) => r.bytes.length) || !frame) story.push({ spans: runs, style: { tabs: [] } });
        runs = [];
      }
      if (frame || i === chars.length) {
        this.out.texts.set(number++, story);
        story = [];
      }
    }
  }

  private spans(s: ByteStream, first: number, second: number): { end: number; style: CharStyle }[] {
    const out: { end: number; style: CharStyle }[] = [];
    let base = 0;
    for (let page = first; page < second && page * 0x200 < s.length; page++) {
      const at = page * 0x200;
      s.seek(at + 0x1ff);
      const n = s.u8();
      s.seek(at);
      const start = s.u32();
      if (page === first) base = start;
      const ends: number[] = [];
      for (let i = 0; i < n; i++) ends.push(s.u32() - base);
      const numbers = ends.map(() => s.u8());
      while (s.before(at + 0x1ff) && s.data[s.at] === 0) s.skip(1);
      const styles = new Map<number, CharStyle>();
      while (s.before(at + 0x1ff)) {
        const length = s.u8(), next = s.at + length;
        styles.set(((s.at - 1 - at) >> 1) & 0xff, this.style(s, length));
        s.seek(next);
      }
      ends.forEach((end, i) => out.push({ end, style: styles.get(numbers[i]!) ?? plainStyle() }));
    }
    return out;
  }

  private style(s: ByteStream, length: number): CharStyle {
    const d = s.data, at = s.at;
    const r = plainStyle();
    const signed = (v: number, bits: number): number => (v << (32 - bits)) >> (32 - bits);
    r.size = 10;
    if (length >= 1) {
      r.bold = (d[at]! & 1) !== 0;
      r.italic = (d[at]! & 2) !== 0;
    }
    if (length >= 3) r.font = d[at + 2]!;
    if (length >= 9 && d[at + 8]! & 1) r.underline = "single";
    if (length >= 5) r.size = Math.max(1, 10 + (length >= 6 ? signed(d[at + 4]! | (d[at + 5]! << 8), 16) : signed(d[at + 4]!, 8)) / 2);
    if (length >= 16 && at + 16 <= d.length) {
      s.seek(at + 12);
      r.color = this.colorIndex(s.u32());
    }
    return r;
  }
}

/** These versions write text in the code page of the computer, and do not say which. */
function decoderFor(sample: Uint8Array): (b: Uint8Array) => string {
  let high = 0, upper = 0, pairs = 0;
  for (let i = 0; i < sample.length; i++) if (sample[i]! >= 0x80) {
    high++;
    if (sample[i]! >= 0xc0) upper++;
    if ((sample[i + 1] ?? 0) >= 0xc0) pairs++;
  }
  // Western text has single letters with accents, Cyrillic text has whole words of high letters.
  const label = high > 3 && upper > high * 0.8 && pairs > high * 0.5 ? "windows-1251" : "windows-1252";
  const d = new TextDecoder(label);
  return (b) => d.decode(b).replace(/\v/g, "\n");
}
