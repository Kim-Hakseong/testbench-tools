// A forgiving XML reader over bytes for the OpenDocument reader. Pure TS, no DOM.
//
// It never fails: what is not XML is skipped. No external entities, no entity
// definitions. Big sheets are read with the scanner alone; everything else
// becomes a tree, whose depth and size are limited.

import { LIMITS } from "./odftypes";

export const T_END = 0, T_OPEN = 1, T_CLOSE = 2, T_TEXT = 3, T_CDATA = 4;

const utf8 = new TextDecoder();
const encoder = new TextEncoder();

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeEntities(s: string): string {
  return s.replace(/&(?:#[xX]([0-9a-fA-F]{1,8})|#([0-9]{1,8})|(amp|lt|gt|quot|apos));/g, (all, hex?: string, dec?: string, name?: string) => {
    if (name) return NAMED[name]!;
    const v = hex ? parseInt(hex, 16) : parseInt(dec!, 10);
    if (v > 0x10ffff || (v >= 0xd800 && v < 0xe000)) return all;
    return v >= 32 || v === 9 || v === 10 || v === 13 ? String.fromCodePoint(v) : "";
  });
}

export function escapeHtml(s: string): string {
  // eslint-disable-next-line no-control-regex
  return /[&<>"\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s)
    ? s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    : s;
}

const isSpace = (c: number): boolean => c === 32 || c === 10 || c === 13 || c === 9;

export class XmlScanner {
  at: number;
  readonly stop: number;
  // The token just read
  start = 0;
  end = 0;
  nameFrom = 0;
  nameTo = 0;
  /** The attributes of a tag, or the text. */
  from = 0;
  to = 0;
  /** <a/> */
  empty = false;

  constructor(readonly b: Uint8Array, from = 0, to = b.length) {
    this.at = from;
    this.stop = Math.min(to, b.length);
  }

  private find(s: string, from: number): number {
    const { b, stop } = this;
    const first = s.charCodeAt(0);
    for (let i = from; ;) {
      i = b.indexOf(first, i);
      if (i < 0 || i + s.length > stop) return -1;
      if (this.same(i, i + s.length, s)) return i;
      i++;
    }
  }

  /** Whether these bytes are this ASCII text. */
  same(from: number, to: number, s: string): boolean {
    if (to - from !== s.length || to > this.b.length) return false;
    for (let k = s.length - 1; k >= 0; k--) if (this.b[from + k] !== s.charCodeAt(k)) return false;
    return true;
  }

  next(): number {
    const { b, stop } = this;
    while (this.at < stop) {
      let i = this.at;
      this.start = i;
      if (b[i] !== 60) {
        while (i < stop && b[i] !== 60) i++;
        this.from = this.start;
        this.to = this.at = this.end = i;
        return T_TEXT;
      }
      const c = b[i + 1];
      if (i + 1 >= stop) break;
      if (c === 33) { // <!
        if (this.same(i, i + 4, "<!--")) {
          const e = this.find("-->", i + 4);
          this.at = e < 0 ? stop : e + 3;
        } else if (this.same(i, i + 9, "<![CDATA[")) {
          const e = this.find("]]>", i + 9);
          this.from = i + 9;
          this.to = e < 0 ? Math.max(stop, i + 9) : e;
          this.at = this.end = e < 0 ? stop : e + 3;
          return T_CDATA;
        } else {
          let depth = 0;
          for (; i < stop; i++) {
            if (b[i] === 91) depth++;
            else if (b[i] === 93) depth--;
            else if (b[i] === 62 && depth <= 0) break;
          }
          this.at = Math.min(stop, i + 1);
        }
      } else if (c === 63) {
        const e = this.find("?>", i + 2);
        this.at = e < 0 ? stop : e + 2;
      } else if (c === 47) {
        i += 2;
        this.nameFrom = i;
        while (i < stop && b[i] !== 62 && !isSpace(b[i]!)) i++;
        this.nameTo = i;
        while (i < stop && b[i] !== 62) i++;
        this.at = this.end = Math.min(stop, i + 1);
        return T_CLOSE;
      } else {
        i++;
        while (i < stop && b[i] !== 62 && b[i] !== 47 && !isSpace(b[i]!)) i++;
        if (i === this.at + 1) { // a stray "<"
          this.at++;
          continue;
        }
        this.nameFrom = this.at + 1;
        this.nameTo = this.from = i;
        for (let quote = 0; i < stop; i++) {
          const q = b[i]!;
          if (quote !== 0) {
            if (q === quote) quote = 0;
          } else if (q === 34 || q === 39) quote = q;
          else if (q === 62) break;
        }
        if (i >= stop) { // cut off in the middle of a tag
          this.at = stop;
          return T_END;
        }
        this.empty = b[i - 1] === 47 && i - 1 >= this.from;
        this.to = this.empty ? i - 1 : i;
        this.at = this.end = i + 1;
        return T_OPEN;
      }
    }
    return T_END;
  }

  named(s: string): boolean {
    return this.same(this.nameFrom, this.nameTo, s);
  }

  // Attributes of the current tag, one after the other: `while (s.attribute())`.
  aFrom = 0;
  aTo = 0;
  vFrom = 0;
  vTo = 0;
  private aAt = 0;

  rewind(): void {
    this.aAt = this.from;
  }

  attribute(): boolean {
    const { b, to } = this;
    let i = this.aAt;
    while (i < to) {
      while (i < to && (isSpace(b[i]!) || b[i] === 47)) i++;
      this.aFrom = i;
      while (i < to && b[i] !== 61 && !isSpace(b[i]!)) i++;
      this.aTo = i;
      while (i < to && (b[i] === 61 || isSpace(b[i]!))) i++;
      const q = b[i];
      if (i >= to || (q !== 34 && q !== 39)) {
        if (i === this.aFrom) break;
        continue;
      }
      this.vFrom = ++i;
      while (i < to && b[i] !== q) i++;
      this.vTo = i;
      this.aAt = i + 1;
      return true;
    }
    this.aAt = to;
    return false;
  }

  is(s: string): boolean {
    return this.same(this.aFrom, this.aTo, s);
  }

  valueIs(s: string): boolean {
    return this.same(this.vFrom, this.vTo, s);
  }

  value(): string {
    return this.string(this.vFrom, this.vTo);
  }

  get(name: string): string | null {
    this.rewind();
    while (this.attribute()) if (this.is(name)) return this.value();
    return null;
  }

  /** The text of these bytes. `raw` leaves entities as they are. */
  string(from: number, to: number, raw = false): string {
    const { b } = this;
    let plain = true;
    let entity = false;
    for (let i = from; i < to; i++) {
      const c = b[i]!;
      if (c > 127) plain = false;
      else if (c === 38) entity = true;
    }
    let s: string;
    if (plain && to - from <= 40) {
      s = "";
      for (let i = from; i < to; i++) s += String.fromCharCode(b[i]!);
    } else s = utf8.decode(b.subarray(from, to));
    return entity && !raw ? decodeEntities(s) : s;
  }

  /** A small whole number without making a string, or -1. */
  integer(): number {
    const { b, vFrom, vTo } = this;
    if (vTo === vFrom || vTo - vFrom > 11) return -1;
    let v = 0;
    for (let i = vFrom; i < vTo; i++) {
      const c = b[i]!;
      if (c < 48 || c > 57) return -1;
      v = v * 10 + c - 48;
    }
    return v;
  }

  /** Moves behind the element that was just opened. */
  skip(): void {
    if (this.empty) return;
    for (let depth = 1; depth > 0;) {
      const t = this.next();
      if (t === T_OPEN) { if (!this.empty) depth++; }
      else if (t === T_CLOSE) depth--;
      else if (t === T_END) return;
    }
  }
}

/** Gives the same string for the same bytes, without decoding them again. */
export class Interner {
  readonly strings: string[] = [];
  private readonly buckets = new Map<number, number[]>();

  constructor(private readonly change: (s: string) => string = (s) => s) {}

  /** The number of the string of these bytes in `strings`. */
  id(s: XmlScanner, from: number, to: number): number {
    let h = 0x811c9dc5;
    for (let i = from; i < to; i++) h = Math.imul(h ^ s.b[i]!, 0x01000193);
    const known = this.buckets.get(h);
    if (known) for (let i = 0; i < known.length; i += 3) if (sameBytes(s.b, from, to, known[i + 1]!, known[i + 2]!)) return known[i]!;
    const id = this.strings.push(this.change(s.string(from, to))) - 1;
    if (known) known.push(id, from, to);
    else this.buckets.set(h, [id, from, to]);
    return id;
  }

  get(s: XmlScanner, from: number, to: number): string {
    return this.strings[this.id(s, from, to)]!;
  }
}

function sameBytes(b: Uint8Array, a1: number, a2: number, b1: number, b2: number): boolean {
  if (a2 - a1 !== b2 - b1) return false;
  for (let i = a1, k = b1; i < a2; i++, k++) if (b[i] !== b[k]) return false;
  return true;
}

const NONE: Node[] = [];
const NO_ATTRIBUTES: string[] = [];

/** An element or, when `name` is empty, a run of text. */
export class Node {
  text = "";
  /** name, value, name, value … */
  attributes: string[] = NO_ATTRIBUTES;
  children: Node[] = NONE;

  constructor(readonly name: string) {}

  get(key: string): string | undefined {
    const a = this.attributes;
    for (let i = 0; i < a.length; i += 2) if (a[i] === key) return a[i + 1];
    return undefined;
  }

  child(name: string): Node | undefined {
    for (const c of this.children) if (c.name === name) return c;
    return undefined;
  }

  path(...names: string[]): Node | undefined {
    let n: Node | undefined = this;
    for (const x of names) n = n?.child(x);
    return n;
  }

  all(name: string): Node[] {
    return this.children.filter((c) => c.name === name);
  }

  /** Every descendant, in document order. */
  each(body: (n: Node) => void): void {
    for (const c of this.children) {
      body(c);
      c.each(body);
    }
  }

  /** The text of the direct children. */
  get words(): string {
    let s = "";
    for (const c of this.children) s += c.text;
    return s;
  }

  /** All text inside. */
  get allWords(): string {
    let s = "";
    this.each((n) => (s += n.text));
    return s;
  }
}

/** Deeper nesting than this is never real, and would exhaust the stack of whoever walks the tree. */
const DEEPEST = 200;

export interface Tree {
  root: Node;
  /** There were more elements than a page can hold. */
  cut: boolean;
}

export function parseXml(b: Uint8Array, from = 0, to = b.length, most = LIMITS.nodes): Tree {
  const root = new Node("#root");
  const stack = [root];
  let extra = 0;
  let count = 0;
  const s = new XmlScanner(b, from, to);
  // LibreOffice's name for tables inside shapes.
  const names = new Interner((n) => (n.startsWith("loext:table") || n === "loext:covered-table-cell" ? `table:${n.slice(6)}` : n));
  const add = (n: Node) => {
    const p = stack[stack.length - 1]!;
    if (p.children === NONE) p.children = [n];
    else p.children.push(n);
  };
  for (;;) {
    const t = s.next();
    if (t === T_END) return { root, cut: false };
    if (t === T_CLOSE) {
      if (extra > 0) { extra--; continue; }
      const n = names.get(s, s.nameFrom, s.nameTo);
      let i = stack.length - 1;
      while (i > 0 && stack[i]!.name !== n) i--;
      if (i > 0) stack.length = i;
      continue;
    }
    if (++count > most) return { root, cut: true };
    if (t === T_OPEN) {
      const n = new Node(names.get(s, s.nameFrom, s.nameTo));
      s.rewind();
      while (s.attribute()) {
        if (n.attributes === NO_ATTRIBUTES) n.attributes = [];
        n.attributes.push(names.get(s, s.aFrom, s.aTo), s.value());
      }
      add(n);
      if (!s.empty) {
        if (stack.length < DEEPEST) stack.push(n);
        else extra++;
      }
    } else {
      const n = new Node("");
      n.text = s.string(s.from, s.to, t === T_CDATA);
      add(n);
    }
  }
}

const SPACES = new Map<string, string>([["http://www.w3.org/1999/xlink", "xlink"], ["http://purl.org/dc/elements/1.1/", "dc"]]);
{
  const o = "urn:oasis:names:tc:opendocument:xmlns:";
  for (const n of ["office", "style", "text", "table", "chart", "form", "script", "config", "presentation", "meta", "manifest"]) SPACES.set(`${o}${n}:1.0`, n);
  for (const [n, p] of [["drawing", "draw"], ["datastyle", "number"], ["xsl-fo-compatible", "fo"], ["svg-compatible", "svg"]] as const) SPACES.set(`${o}${n}:1.0`, p);
  SPACES.set("urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0", "loext");
  SPACES.set("urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0", "calcext");
}

function toUtf8(b: Uint8Array): Uint8Array {
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return b.subarray(3);
  if (b[0] === 0xff && b[1] === 0xfe) return encoder.encode(new TextDecoder("utf-16le").decode(b));
  if (b[0] === 0xfe && b[1] === 0xff) return encoder.encode(new TextDecoder("utf-16be").decode(b));
  const head = utf8.decode(b.subarray(0, 120));
  if (/encoding=["'](iso-8859-1|windows-1252)/i.test(head)) return encoder.encode(new TextDecoder("windows-1252").decode(b));
  return b;
}

/** The same document with the usual prefixes and in UTF-8. Nearly every file already is, and comes back as it was. */
export function canonical(input: Uint8Array): Uint8Array {
  const b = toUtf8(input);
  const rename = new Map<string, string>();
  let plain: string | null = null;
  // Declarations can sit on any element; looking at the first few is enough in practice.
  const look = new XmlScanner(b);
  for (let left = 40; left > 0;) {
    const t = look.next();
    if (t === T_END) break;
    if (t !== T_OPEN) continue;
    left--;
    look.rewind();
    while (look.attribute()) {
      const name = look.string(look.aFrom, look.aTo);
      if (!name.startsWith("xmlns")) continue;
      const want = SPACES.get(look.value());
      if (!want) continue;
      if (name === "xmlns") plain = want;
      else if (name.slice(6) !== want) rename.set(name.slice(6), want);
    }
  }
  if (rename.size === 0 && plain === null) return b;

  let out = new Uint8Array(b.length + (b.length >> 3) + 64);
  let n = 0;
  let done = 0;
  const put = (x: Uint8Array) => {
    if (n + x.length > out.length) {
      const bigger = new Uint8Array((n + x.length) * 2);
      bigger.set(out.subarray(0, n));
      out = bigger;
    }
    out.set(x, n);
    n += x.length;
  };
  const prefixes = new Map([...rename].map(([a, c]) => [a, encoder.encode(c)]));
  const plainBytes = plain === null ? null : encoder.encode(`${plain}:`);
  const s = new XmlScanner(b);
  const change = (from: number, to: number, element: boolean) => {
    let colon = from;
    while (colon < to && b[colon] !== 58) colon++;
    if (colon < to) {
      const p = prefixes.get(s.string(from, colon));
      if (!p) return;
      put(b.subarray(done, from));
      put(p);
      done = colon;
    } else if (element && plainBytes) {
      put(b.subarray(done, from));
      put(plainBytes);
      done = from;
    }
  };
  for (;;) {
    const t = s.next();
    if (t === T_END) break;
    if (t !== T_OPEN && t !== T_CLOSE) continue;
    change(s.nameFrom, s.nameTo, true);
    if (t === T_CLOSE) continue;
    s.rewind();
    while (s.attribute()) change(s.aFrom, s.aTo, false);
  }
  put(b.subarray(done));
  return out.subarray(0, n);
}
