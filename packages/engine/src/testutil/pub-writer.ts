// Writes small Publisher files (version 2002 and later) for tests and for the sample on the page. It covers only what they need, and
// Publisher itself has not opened its files; libmspub and LibreOffice have.

type Bytes = Uint8Array;
const EMU = 914400;

export const join = (...parts: Bytes[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
export const u8 = (...v: number[]): Bytes => Uint8Array.from(v);
export const u16 = (...v: number[]): Bytes => { const b = new Uint8Array(v.length * 2); const d = new DataView(b.buffer); v.forEach((x, i) => d.setUint16(i * 2, x & 0xffff, true)); return b; };
export const u32 = (...v: number[]): Bytes => { const b = new Uint8Array(v.length * 4); const d = new DataView(b.buffer); v.forEach((x, i) => d.setUint32(i * 4, x >>> 0, true)); return b; };
export const utf16 = (s: string): Bytes => { const b = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { b[i * 2] = s.charCodeAt(i) & 255; b[i * 2 + 1] = s.charCodeAt(i) >> 8; } return b; };
const ascii = (s: string): Bytes => Uint8Array.from(s, (c) => c.charCodeAt(0));

// ---- compound file ---------------------------------------------------------

/** A compound file with the streams `path → bytes`; storages are made as needed. */
export function compound(streams: Record<string, Bytes>): Bytes {
  interface Node { name: string; data: Bytes | null; children: Node[] }
  const root: Node = { name: "Root Entry", data: null, children: [] };
  for (const [path, data] of Object.entries(streams)) {
    let at = root;
    const names = path.split("/");
    names.forEach((name, i) => {
      let next = at.children.find((c) => c.name === name);
      if (!next) at.children.push((next = { name, data: i === names.length - 1 ? data : null, children: [] }));
      at = next;
    });
  }
  const all: Node[] = [];
  const list = (n: Node): void => { all.push(n); n.children.forEach(list); };
  list(root);
  const S = 512, END = 0xfffffffe, FREE = 0xffffffff;
  const sectors: Bytes[] = [], fat: number[] = [], miniFat: number[] = [], mini: Bytes[] = [];
  const store = (data: Bytes): number => {
    if (!data.length) return END;
    const first = sectors.length;
    for (let i = 0; i < data.length; i += S) {
      const s = new Uint8Array(S);
      s.set(data.subarray(i, i + S));
      sectors.push(s);
      fat.push(i + S < data.length ? sectors.length : END);
    }
    return first;
  };
  const starts = all.map((n) => {
    if (!n.data?.length) return 0;
    if (n.data.length >= 4096) return store(n.data);
    const first = mini.length;
    for (let i = 0; i < n.data.length; i += 64) {
      const s = new Uint8Array(64);
      s.set(n.data.subarray(i, i + 64));
      mini.push(s);
      miniFat.push(i + 64 < n.data.length ? mini.length : END);
    }
    return first;
  });
  const miniStart = store(join(...mini)), miniFatStart = store(u32(...miniFat));
  const order = (a: Node, b: Node): number => a.name.length - b.name.length || (a.name.toUpperCase() < b.name.toUpperCase() ? -1 : 1);
  const right = new Map<Node, number>(), child = new Map<Node, number>();
  for (const n of all) {
    const sorted = [...n.children].sort(order);
    if (sorted.length) child.set(n, all.indexOf(sorted[0]!));
    sorted.forEach((c, i) => { if (sorted[i + 1]) right.set(c, all.indexOf(sorted[i + 1]!)); });
  }
  const directory = join(...all.map((n, i) => {
    const e = new Uint8Array(128);
    const v = new DataView(e.buffer);
    e.set(utf16(n.name));
    v.setUint16(64, n.name.length * 2 + 2, true);
    e[66] = i === 0 ? 5 : n.data ? 2 : 1;
    e[67] = 1;
    v.setUint32(68, FREE, true);
    v.setUint32(72, right.get(n) ?? FREE, true);
    v.setUint32(76, child.get(n) ?? FREE, true);
    v.setUint32(116, i === 0 ? miniStart : starts[i]!, true);
    v.setUint32(120, i === 0 ? mini.length * 64 : n.data?.length ?? 0, true);
    return e;
  }));
  const directoryStart = store(directory);
  let count = 1;
  while (count * 128 < fat.length + count) count++;
  const fatStart = sectors.length;
  const table = new Array<number>(count * 128).fill(FREE);
  fat.forEach((v, i) => (table[i] = v));
  for (let i = 0; i < count; i++) table[fatStart + i] = 0xfffffffd;
  const head = new Uint8Array(S);
  const h = new DataView(head.buffer);
  head.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  h.setUint16(24, 0x3e, true);
  h.setUint16(26, 3, true);
  h.setUint16(28, 0xfffe, true);
  h.setUint16(30, 9, true);
  h.setUint16(32, 6, true);
  h.setUint32(44, count, true);
  h.setUint32(48, directoryStart, true);
  h.setUint32(56, 4096, true);
  h.setUint32(60, miniFat.length ? miniFatStart : END, true);
  h.setUint32(64, Math.ceil(miniFat.length / 128), true);
  h.setUint32(68, END, true);
  for (let i = 0; i < 109; i++) h.setUint32(76 + i * 4, i < count ? fatStart + i : FREE, true);
  return join(head, ...sectors, u32(...table));
}

// ---- blocks ----------------------------------------------------------------

export const long = (id: number, v: number, type = 0x20): Bytes => join(u8(id, type), u32(v));
export const short = (id: number, v: number): Bytes => join(u8(id, 0x10), u16(v));
export const flag = (id: number, on: boolean): Bytes => u8(id, on ? 0x0a : 0x08);
export const box = (id: number, parts: Bytes[], type = 0x88): Bytes => { const b = join(...parts); return join(u8(id, type), u32(b.length + 4), b); };
/** A run of blocks with their length in front. */
const sized = (...parts: Bytes[]): Bytes => { const b = join(...parts); return join(u32(b.length + 4), b); };

export interface WriteRun { text: string; font?: number; size?: number; bold?: boolean; italic?: boolean; color?: number; underline?: number }
export interface WritePara { runs: WriteRun[]; align?: number; after?: number; bullet?: number; first?: number; left?: number; spacing?: number; tabs?: number[] }
export interface WriteShape {
  /** Inches from the top left corner. */
  x: number; y: number; w: number; h: number;
  type?: number; rotation?: number; fill?: number; fillTo?: number; line?: number; lineWidth?: number;
  text?: number; chain?: number; valign?: number; wrap?: number[]; picture?: number;
  wordart?: { text: string; font: string; bold?: boolean };
  table?: { rows: number[]; columns: number[]; cells: [number, number, number, number][] };
  /** Any other property of the drawing. */
  properties?: [number, number][];
  columns?: number;
}
export interface WritePub {
  width: number; height: number;
  pages: WriteShape[][];
  fonts: string[];
  /** 0xBBGGRR */
  colors: number[];
  /** The style that all paragraphs without a style have. */
  normal?: Bytes[];
  texts: { id: number; paragraphs: WritePara[]; cellEnds?: number[] }[];
  pictures: { type: "png" | "wmf"; data: Bytes }[];
}

const FIRST_SHAPE = 20;

export function writePub(p: WritePub): Bytes {
  // --- numbers: 0 document, 1 palette, 2… pages, 20… shapes, then the cells of tables
  const shapes = p.pages.flatMap((list, page) => list.map((s) => ({ s, page })));
  const tables = shapes.map((x, i) => ({ ...x, i })).filter((x) => x.s.table);
  const cellId = (i: number): number => FIRST_SHAPE + shapes.length + tables.findIndex((t) => t.i === i);
  const pageId = (i: number): number => 2 + i;
  const emu = (v: number): number => Math.round(v * EMU);

  const chunks: { id: number; type: number; parent: number; data: Bytes }[] = [
    { id: 0, type: 0x44, parent: 0, data: sized(box(0x12, [long(1, emu(p.width)), long(2, emu(p.height))]), box(0x02, p.pages.map((_, i) => long(0, pageId(i)))) ) },
    { id: 1, type: 0x5c, parent: 0, data: sized(box(0, [0x000000, 0x804000, 0x3050c0, 0x40a040, 0xffffff, 0xc0c0c0, 0x808080, 0x404040].map((c) => box(0, [long(1, c)])), 0xa0)) },
    ...p.pages.map((list, i) => ({ id: pageId(i), type: 0x43, parent: 0, data: sized(box(0x02, shapes.flatMap((x, k) => (x.page === i ? [long(0, FIRST_SHAPE + k, 0x70)] : [])))) })),
    ...shapes.map(({ s, page }, i) => ({
      id: FIRST_SHAPE + i, type: s.table ? 0x10 : 0x01, parent: pageId(page),
      data: s.table
        ? sized(long(0x66, s.table.rows.length), long(0x67, s.table.columns.length), long(0x6b, cellId(i)), box(0x6d, [...s.table.columns, ...s.table.rows].map((v) => box(0, [long(2, emu(v))]))), long(0x27, s.text!))
        : sized(long(0xaa, emu(s.w)), long(0xab, emu(s.h)), ...(s.text === undefined ? [] : [long(0x27, s.text), long(0x28, s.chain ?? 0), long(0x35, s.valign ?? 0)]), ...(s.wrap ? [box(0x47, s.wrap.map((w) => long(0, FIRST_SHAPE + w)))] : [])),
    })),
    ...tables.map(({ s, i }) => ({ id: cellId(i), type: 0x63, parent: FIRST_SHAPE + i, data: sized(long(1, s.table!.cells.length), box(2, s.table!.cells.map(([a, b, c, d]) => box(0, [long(1, a), long(2, b), long(3, c), long(4, d)])))) })),
  ];
  let at = 0x40;
  const offsets = chunks.map((c) => { const o = at; at += c.data.length; return o; });
  const entries: Bytes[] = [];
  chunks.forEach((c, i) => {
    while (entries.length < c.id) entries.push(u8(0, 0x78));
    entries.push(box(0, [short(2, c.type), long(4, offsets[i]!), long(5, c.parent)]));
  });
  const head = new Uint8Array(0x40);
  head.set([0xe8, 0xac, 0x2c, 0]);
  head.set(u32(at), 0x1a);
  const directory = box(0, entries, 0x90);
  const contents = join(head, ...chunks.map((c) => c.data), u32(4 + 4 + directory.length), u8(0, 0x78), u8(0, 0x78), directory);

  return compound({
    "Contents": contents,
    "Quill/QuillSub/CONTENTS": quill(p),
    "Escher/EscherStm": escher(p, shapes),
    "Escher/EscherDelayStm": join(...p.pictures.map((x) => blip(x))),
  });
}

function quill(p: WritePub): Bytes {
  const style = (r: WriteRun): Bytes => sized(
    ...(r.bold ? [flag(2, true)] : []), ...(r.italic ? [flag(3, true)] : []), ...(r.underline ? [short(0x1e, r.underline)] : []),
    long(0x0c, Math.round(((r.size ?? 10) * EMU) / 72)), box(0x24, [box(0, [long(0, r.font ?? 0)])]), box(0x44, [long(0, r.color ?? 0)]));
  const paraStyle = (q: WritePara): Bytes => sized(
    ...(q.align === undefined ? [] : [short(4, q.align)]), ...(q.after === undefined ? [] : [long(0x13, Math.round(q.after * EMU))]),
    ...(q.first === undefined ? [] : [long(0x0c, Math.round(q.first * EMU))]), ...(q.left === undefined ? [] : [long(0x0d, Math.round(q.left * EMU))]),
    ...(q.spacing === undefined ? [] : [long(0x34, (Math.round((q.spacing * 96 * EMU) / 72 / 4) * 4 + 2))]), ...(q.bullet === undefined ? [] : [box(0x57, [long(0, 0), long(1, q.bullet)])]),
    ...(q.tabs ? [box(0x32, [box(0x28, q.tabs.map((t) => box(0, [long(0, Math.round(t * EMU))])))])] : []));
  const chars: { last: number; style: Bytes }[] = [], paras: { last: number; style: Bytes }[] = [];
  let text = "";
  const lengths: number[] = [];
  for (const t of p.texts) {
    const from = text.length;
    for (const q of t.paragraphs) {
      q.runs.forEach((r, i) => {
        text += r.text + (i === q.runs.length - 1 ? "\r" : "");
        chars.push({ last: text.length * 2, style: style(r) });
      });
      paras.push({ last: text.length * 2, style: paraStyle(q) });
    }
    lengths.push(text.length - from);
  }
  const styles = (list: { last: number; style: Bytes }[], textAt: number): Bytes => {
    let at = 8 + list.length * 6;
    const where = list.map((x) => { const o = at; at += x.style.length; return o; });
    return join(u16(list.length, 0, 0, 0), u32(...list.map((x) => x.last + textAt)), u16(...where), ...list.map((x) => x.style));
  };
  const plain = [style({ text: "", size: 10 }), sized(...(p.normal ?? []))];
  const sheet = join(u32(0, plain.length, 0, 0, 0), u32(8, 8 + 2 + plain[0]!.length), u16(0), plain[0]!, u16(0), plain[1]!);
  const names = p.fonts.map((f) => join(u16(f.length), utf16(f), u32(0)));
  const count = 9 + p.texts.filter((t) => t.cellEnds).length;
  const start = 0x18 + 8 + count * 24;
  // Styles name places in the text by their distance from the start of the stream, so the text comes first.
  const parts: [string, number, Bytes][] = [
    ["TEXT", 0, utf16(text)], ["STRS", 0, join(u32(lengths.length, 4), u32(...lengths))], ["SYID", 0, u32(0, p.texts.length, ...p.texts.map((t) => t.id))],
    ["PL  ", 0, join(u32(p.colors.length, 0, 0), ...p.colors.map((c) => sized(long(1, c))))], ["FDPC", 0, styles(chars, start)], ["FDPP", 0, styles(paras, start)],
    ["STSH", 0, u32(0, 0, 0, 0, 0)], ["STSH", 1, sheet], ["FONT", 0, join(u32(0, names.length, 0, 0, 0), u32(...names.map(() => 0)), ...names)],
    ...p.texts.flatMap((t, i): [string, number, Bytes][] => (t.cellEnds ? [["TCD ", i, join(u32(t.cellEnds.length - 1, 0, 0), u32(...t.cellEnds.map((e, k) => (k === t.cellEnds!.length - 1 ? e : e - 2))))]] : [])),
  ];
  let at = start;
  const refs = parts.map(([name, id, data]) => { const r = join(u16(0x18), ascii(name), u16(id), u32(1), ascii(name), u32(at, data.length)); at += data.length; return r; });
  return join(new Uint8Array(0x18), u16(0, parts.length), u32(0xffffffff), ...refs, ...parts.map((x) => x[2]));
}

const record = (type: number, instance: number, ...data: Bytes[]): Bytes => { const b = join(...data); return join(u16((instance << 4) | (type >= 0xf000 && type <= 0xf004 ? 15 : 0), type), u32(b.length), b); };
const numbers = (...v: [number, number][]): Bytes => { const b = join(...v.map(([k, x]) => join(u16(k), u32(x)))); return join(u32(b.length + 4), b); };

function blip({ type, data }: { type: "png" | "wmf"; data: Bytes }): Bytes {
  const sum = new Uint8Array(16).fill(7);
  return type === "png" ? record(0xf01e, 0x6e0, sum, u8(0xff), data) : record(0xf01b, 0x216, sum, u32(data.length), new Uint8Array(24), u32(data.length), u8(0xfe, 0xfe), data);
}

function escher(p: WritePub, shapes: { s: WriteShape; page: number }[]): Bytes {
  const store = record(0xf001, p.pictures.length, ...p.pictures.map(() => join(u16(0x62, 0xf007), u32(36), u16(0x0606), new Uint8Array(16).fill(7), new Uint8Array(18))));
  const emu = (v: number): number => Math.round(v * EMU);
  const drawing = ({ s }: { s: WriteShape }, i: number): Bytes => {
    const values: [number, number][] = [], long: Bytes[] = [];
    if (s.rotation) values.push([4, Math.round(s.rotation * 65536)]);
    const letters = s.wordart && utf16(`${s.wordart.text}\0`), font = s.wordart && utf16(`${s.wordart.font}\0`);
    if (letters && font) {
      values.push([0xc0c0, letters.length], [0x00c3, 36 << 16], [0xc0c5, font.length], [0x00ff, s.wordart!.bold ? 0x00200020 : 0]);
      long.push(letters, font);
    }
    if (s.picture !== undefined) values.push([0x4104, s.picture + 1]);
    if (s.fillTo !== undefined) values.push([0x0180, 7]);
    if (s.fill !== undefined) values.push([0x0181, s.fill]);
    if (s.fillTo !== undefined) values.push([0x0183, s.fillTo], [0x018b, 0]);
    values.push([0x01bf, s.fill !== undefined ? 0x00100010 : 0x00100000]);
    if (s.line !== undefined) values.push([0x01c0, s.line], [0x01cb, Math.round(((s.lineWidth ?? 0.75) * EMU) / 72)]);
    values.push([0x01ff, s.line !== undefined ? 0x00080008 : 0x00080000], ...(s.properties ?? []));
    const x = s.x - p.width / 2, y = s.y - p.height / 2;
    return record(0xf004, 0,
      record(0xf00a, s.type ?? 1, u32(1025 + i, 0xa00)), record(0xf00b, values.length, ...values.map(([k, v]) => join(u16(k), u32(v))), ...long),
      ...(s.columns ? [record(0xf122, 1, join(u16(0x008c), u32(s.columns)))] : []),
      record(0xf010, 0, numbers([0x2001, emu(x)], [0x2002, emu(y)], [0x2003, emu(x + s.w)], [0x2004, emu(y + s.h)])),
      record(0xf011, 0, numbers([0x6801, FIRST_SHAPE + i])));
  };
  return join(record(0xf000, 0, store), u32(0), ...p.pages.map((_, page) => join(record(0xf002, 0, record(0xf003, 0, ...shapes.map((x, i) => (x.page === page ? drawing(x, i) : new Uint8Array(0))))), u32(0))));
}

/** A WMF drawing: a list of [colour 0xBBGGRR, x, y, x, y …] polygons on a field of `w` by `h`. */
export function wmf(w: number, h: number, polygons: [number, ...number[]][]): Bytes {
  const rec = (fn: number, ...v: number[]): Bytes => join(u32(3 + v.length), u16(fn, ...v));
  const body = join(rec(0x20b, 0, 0), rec(0x20c, h, w), rec(0x2fa, 5, 0, 0, 0, 0), rec(0x12d, 0),
    ...polygons.map(([c, ...pts]) => join(rec(0x2fc, 0, c & 0xffff, c >>> 16, 0), rec(0x12d, 1), rec(0x324, pts.length / 2, ...pts), rec(0x1f0, 1))), rec(0));
  return join(u16(1, 9, 0x300), u32(9 + body.length / 2), u16(2), u32(64), u16(0), body);
}
