// GS1 DataMatrix (ISO/IEC 16022, ECC 200) and GS1-128 (ISO/IEC 15417) symbols. Pure TS, no DOM.
//
// Input is GS1 data with GS (0x1D) as separator, from gs1Data(). Both symbols
// start with an FNC1, which is what marks them as GS1, and every separator is
// written as an FNC1 too.
//
// Only ASCII is taken: GS1 data has nothing else.

import { GS } from "./gs1";

const FNC1 = 256;
const codes = (data: string) => [FNC1, ...[...data].map((c) => (c === GS ? FNC1 : c.charCodeAt(0)))];
const digit = (c: number | undefined) => c !== undefined && c >= 48 && c <= 57;

// ---------------------------------------------------------------------------
// Data Matrix
// ---------------------------------------------------------------------------

/** Dark modules, row by row. */
export interface Modules { width: number; height: number; dark: Uint8Array }

interface Size { rows: number; columns: number; regionRows: number; regionColumns: number; data: number; ec: number; blocks: number }
const square = (n: number, r: number, data: number, ec: number, blocks: number): Size => ({ rows: n, columns: n, regionRows: r, regionColumns: r, data, ec, blocks });
const SQUARES: Size[] = ([
  [10, 1, 3, 5, 1], [12, 1, 5, 7, 1], [14, 1, 8, 10, 1], [16, 1, 12, 12, 1], [18, 1, 18, 14, 1], [20, 1, 22, 18, 1], [22, 1, 30, 20, 1],
  [24, 1, 36, 24, 1], [26, 1, 44, 28, 1], [32, 2, 62, 36, 1], [36, 2, 86, 42, 1], [40, 2, 114, 48, 1], [44, 2, 144, 56, 1], [48, 2, 174, 68, 1],
  [52, 2, 204, 84, 2], [64, 4, 280, 112, 2], [72, 4, 368, 144, 4], [80, 4, 456, 192, 4], [88, 4, 576, 224, 4], [96, 4, 696, 272, 4],
  [104, 4, 816, 336, 6], [120, 6, 1050, 408, 6], [132, 6, 1304, 496, 8], [144, 6, 1558, 620, 10],
] as [number, number, number, number, number][]).map((a) => square(...a));

const EXP: number[] = [], LOG: number[] = [];
for (let i = 0, v = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = v; LOG[v] = i; v <<= 1; if (v > 255) v ^= 0x12d; }
const times = (a: number, b: number) => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

function reedSolomon(data: number[], n: number): number[] {
  let g = [1];
  for (let i = 1; i <= n; i++) {
    const next = [...g, 0];
    g.forEach((v, k) => { next[k + 1]! ^= times(v, EXP[i]!); });
    g = next;
  }
  const r: number[] = Array(n).fill(0);
  for (const d of data) {
    const f = d ^ r.shift()!;
    r.push(0);
    for (let k = 0; k < n; k++) r[k]! ^= times(g[k + 1]!, f);
  }
  return r;
}

/** C40 (or Text) values of an ASCII character: one or two of them. */
function triplets(c: number, text: boolean): number[] {
  if (c === 32) return [3];
  if (digit(c)) return [c - 44];
  if (c >= 65 && c <= 90) return text ? [2, c - 64] : [c - 51];
  if (c >= 97 && c <= 122) return text ? [c - 83] : [2, c - 96];
  if (c < 32) return [0, c];
  if (c <= 47) return [1, c - 33];
  if (c <= 64) return [1, c - 43];
  if (c <= 95) return [1, c - 69];
  return [2, c - 96];
}

/**
 * The shortest mix of ASCII, C40 and Text. States: 0 ASCII, 1–3 C40 and 4–6 Text with 0–2 values waiting.
 * The first way always works; the others leave out the last change of mode and need a symbol they fill exactly.
 * FNC1 is always written in ASCII: some readers get the character behind it wrong in C40 and Text.
 */
function codewords(data: number[]): { words: number[]; exact: boolean }[] {
  const n = data.length;
  const cost = Array.from({ length: n + 1 }, () => Array<number>(7).fill(Infinity));
  const step = Array.from({ length: n + 1 }, () => Array.from({ length: 7 }, () => [-1, 0] as [from: number, back: number]));
  cost[0]![0] = 0;
  const relax = (to: number, s: number, i: number, from: number, c: number) => {
    const v = cost[i]![from]! + c;
    if (v < cost[to]![s]!) { cost[to]![s] = v; step[to]![s] = [from, to - i]; }
  };
  for (let i = 0; i <= n; i++) {
    for (const s of [1, 4]) relax(i, 0, i, s, 1);
    for (const s of [1, 4]) relax(i, s, i, 0, 1);
    if (i === n) break;
    const c = data[i]!;
    if (digit(c) && digit(data[i + 1])) relax(i + 2, 0, i, 0, 1);
    relax(i + 1, 0, i, 0, 1);
    if (c === FNC1) continue;
    for (const base of [1, 4]) {
      const t = triplets(c, base === 4).length;
      for (let w = 0; w < 3; w++) relax(i + 1, base + ((w + t) % 3), i, base + w, Math.floor((w + t) / 3) * 2);
    }
  }
  const ascii = (from: number, to: number) => {
    const c = data[from]!;
    if (to - from === 2) return [130 + (c - 48) * 10 + data[from + 1]! - 48];
    return c === FNC1 ? [232] : [c + 1];
  };
  const write = (end: number, state: number, leave: boolean) => {
    const path: { mode: number; from: number; to: number }[] = [];
    for (let i = end, s = state; i > 0 || s !== 0; ) {
      const [from, back] = step[i]![s]!;
      if (back) path.unshift({ mode: s === 0 ? 0 : s > 3 ? 2 : 1, from: i - back, to: i });
      i -= back; s = from;
    }
    const out: number[] = [];
    for (let k = 0; k < path.length; ) {
      const { mode, from } = path[k]!;
      let e = k;
      while (e < path.length && path[e]!.mode === mode) e++;
      if (mode === 0) for (const p of path.slice(k, e)) out.push(...ascii(p.from, p.to));
      else {
        out.push(mode === 1 ? 230 : 239);
        const v = data.slice(from, path[e - 1]!.to).flatMap((c) => triplets(c, mode === 2));
        if (v.length % 3 === 2) v.push(0); // Only at the end: a shift that nothing follows.
        for (let j = 0; j < v.length; j += 3) { const w = 1600 * v[j]! + 40 * v[j + 1]! + v[j + 2]! + 1; out.push(w >> 8, w & 255); }
        if (e < path.length || leave) out.push(254);
      }
      k = e;
    }
    return out;
  };
  const ways = [{ words: write(n, 0, true), exact: false }];
  for (const s of [1, 4]) {
    if (cost[n]![s]! < Infinity) ways.push({ words: write(n, s, false), exact: true });
    if (cost[n]![s + 2]! < Infinity) ways.push({ words: write(n, s + 2, false), exact: true }, { words: write(n, s + 2, true), exact: false });
    // One last word in ASCII needs no change of mode either.
    if (n > 1 && cost[n - 1]![s]! < Infinity) ways.push({ words: [...write(n - 1, s, false), ...ascii(n - 1, n)], exact: true });
    if (n > 2 && cost[n - 2]![s]! < Infinity && digit(data[n - 2]) && digit(data[n - 1])) ways.push({ words: [...write(n - 2, s, false), ...ascii(n - 2, n)], exact: true });
  }
  return ways;
}

/** Square GS1 DataMatrix for GS1 data, or null when it is longer than the largest symbol holds. */
export function gs1DataMatrix(data: string): Modules | null {
  const ways = codewords(codes(data));
  let size: Size | undefined, words: number[] = [];
  for (const s of SQUARES) {
    const way = ways.find((e) => (e.exact ? s.data === e.words.length : s.data >= e.words.length));
    if (way) { size = s; words = [...way.words]; break; }
  }
  if (!size) return null;
  if (words.length < size.data) words.push(129);
  while (words.length < size.data) { // Padding is scrambled so that it cannot look like a pattern.
    const r = 129 + ((149 * (words.length + 1)) % 253) + 1;
    words.push(r > 254 ? r - 254 : r);
  }
  const { blocks } = size, check: number[] = Array(size.ec).fill(0);
  for (let b = 0; b < blocks; b++) {
    // Data and check words are dealt out in one go, so in the 144 size the check words start at block 9.
    const start = (((b - words.length) % blocks) + blocks) % blocks;
    reedSolomon(words.filter((_, i) => i % blocks === b), size.ec / blocks).forEach((v, k) => { check[start + k * blocks] = v; });
  }
  return place([...words, ...check], size);
}

function place(words: number[], s: Size): Modules {
  const rows = s.rows - 2 * s.regionRows, columns = s.columns - 2 * s.regionColumns;
  const grid = new Int8Array(rows * columns).fill(-1);
  let w = 0;
  const word = (cells: [number, number][]) => {
    cells.forEach(([r, c], k) => {
      if (r < 0) { r += rows; c += 4 - ((rows + 4) % 8); }
      if (c < 0) { c += columns; r += 4 - ((columns + 4) % 8); }
      grid[r * columns + c] = (words[w]! >> (7 - k)) & 1;
    });
    w++;
  };
  const utah = (r: number, c: number) => word([[r - 2, c - 2], [r - 2, c - 1], [r - 1, c - 2], [r - 1, c - 1], [r - 1, c], [r, c - 2], [r, c - 1], [r, c]]);
  const R = rows, C = columns;
  let r = 4, c = 0;
  do {
    if (r === R && c === 0) word([[R - 1, 0], [R - 1, 1], [R - 1, 2], [0, C - 2], [0, C - 1], [1, C - 1], [2, C - 1], [3, C - 1]]);
    if (r === R - 2 && c === 0 && C % 4 !== 0) word([[R - 3, 0], [R - 2, 0], [R - 1, 0], [0, C - 4], [0, C - 3], [0, C - 2], [0, C - 1], [1, C - 1]]);
    if (r === R - 2 && c === 0 && C % 8 === 4) word([[R - 3, 0], [R - 2, 0], [R - 1, 0], [0, C - 2], [0, C - 1], [1, C - 1], [2, C - 1], [3, C - 1]]);
    if (r === R + 4 && c === 2 && C % 8 === 0) word([[R - 1, 0], [R - 1, C - 1], [0, C - 3], [0, C - 2], [0, C - 1], [1, C - 3], [1, C - 2], [1, C - 1]]);
    do { if (r < R && c >= 0 && grid[r * C + c]! < 0) utah(r, c); r -= 2; c += 2; } while (r >= 0 && c < C);
    r += 1; c += 3;
    do { if (r >= 0 && c < C && grid[r * C + c]! < 0) utah(r, c); r += 2; c -= 2; } while (r < R && c >= 0);
    r += 3; c += 1;
  } while (r < R || c < C);
  if (grid[R * C - 1]! < 0) { grid[R * C - 1] = 1; grid[(R - 1) * C - 2] = 1; }

  const dark = new Uint8Array(s.rows * s.columns), h = R / s.regionRows, k = C / s.regionColumns;
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.columns; x++) {
    const ry = y % (h + 2), rx = x % (k + 2);
    let on: boolean;
    if (rx === 0 || ry === h + 1) on = true; // solid left and bottom
    else if (ry === 0) on = rx % 2 === 0; // dotted top
    else if (rx === k + 1) on = ry % 2 === 1; // dotted right
    else on = grid[(Math.floor(y / (h + 2)) * h + ry - 1) * C + Math.floor(x / (k + 2)) * k + rx - 1] === 1;
    dark[y * s.columns + x] = on ? 1 : 0;
  }
  return { width: s.columns, height: s.rows, dark };
}

// ---------------------------------------------------------------------------
// GS1-128
// ---------------------------------------------------------------------------

const PATTERNS = (
  "212222222122222221121223121322131222122213122312132212221213221312231212112232122132122231113222" +
  "123122123221223211221132221231213212223112312131311222321122321221312212322112322211212123212321" +
  "232121111323131123131321112313132113132311211313231113231311112133112331132131113123113321133121" +
  "313121211331231131213113213311213131311123311321331121312113312311332111314111221411431111111224" +
  "111422121124121421141122141221112214112412122114122411142112142211241211221114413111241112134111" +
  "111242121142121241114212124112124211411212421112421211212141214121412121111143111341131141114113" +
  "114311411113411311113141114131311141411131211412211214211232"
).match(/.{6}/g)!;

/** The most characters a GS1-128 symbol may hold, separators counted, the first FNC1 not. */
export const GS1_128_MAX = 48;

/** Widths of bars and spaces in modules, starting with a bar, or null when the data is too long. */
export function gs1Code128(data: string): number[] | null {
  if (data.length > GS1_128_MAX) return null;
  const d = codes(data), n = d.length;
  // cost[i][set]: fewest symbols for d[i…] when already in that set. 0 A, 1 B, 2 C. Fewest from the end, then forward.
  const cost = Array.from({ length: n + 1 }, () => [0, 0, 0]);
  const step = Array.from({ length: n + 1 }, () => [0, 0, 0]); // 0 one character, 1 shift and one, 2 pair, 10 + set: change set
  const fits = (c: number, set: number) => c === FNC1 || (set === 0 ? c < 96 : true);
  for (let i = n - 1; i >= 0; i--) {
    const now = [Infinity, Infinity, Infinity], how = [0, 0, 0];
    for (const s of [0, 1]) {
      if (fits(d[i]!, s)) now[s] = 1 + cost[i + 1]![s]!;
      else { now[s] = 2 + cost[i + 1]![s]!; how[s] = 1; }
    }
    if (d[i] === FNC1) now[2] = 1 + cost[i + 1]![2]!;
    else if (digit(d[i]) && digit(d[i + 1])) { now[2] = 1 + cost[i + 2]![2]!; how[2] = 2; }
    const direct = [...now];
    for (const s of [0, 1, 2]) for (const t of [1, 0, 2]) {
      if (t !== s && direct[t]! + 1 < now[s]!) { now[s] = direct[t]! + 1; how[s] = 10 + t; }
    }
    cost[i] = now; step[i] = how;
  }
  let s = 1;
  for (const t of [2, 0]) if (cost[0]![t]! < cost[0]![s]!) s = t;
  if (cost[0]![2] === cost[0]![s]) s = 2; // With equal length, C for digits, as the GS1 rules do.
  const value = (c: number) => (c === FNC1 ? 102 : c - 32);
  const out = [103 + s];
  for (let i = 0; i < n; ) {
    const h = step[i]![s]!;
    if (h === 0) { out.push(value(d[i]!)); i++; }
    else if (h === 1) { out.push(98, value(d[i]!)); i++; }
    else if (h === 2) { out.push((d[i]! - 48) * 10 + d[i + 1]! - 48); i += 2; }
    else { s = h - 10; out.push([101, 100, 99][s]!); }
  }
  const sum = out.reduce((a, v, k) => a + (k ? k * v : v), 0) % 103;
  return [...[...out, sum].flatMap((v) => [...PATTERNS[v]!].map(Number)), 2, 3, 3, 1, 1, 1, 2];
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

/** A symbol as an SVG with quiet zone. `x` is the width of one module in mm. */
export function gs1Svg(symbol: Modules | number[], x = 0.5, barHeight = 32): string {
  let path = "", w: number, h: number;
  if (Array.isArray(symbol)) {
    h = barHeight / x;
    w = 10;
    symbol.forEach((run, i) => { if (i % 2 === 0) path += `M${w} 0h${run}v${h}h-${run}z`; w += run; });
    w += 10;
  } else {
    const q = 2;
    w = symbol.width + 2 * q; h = symbol.height + 2 * q;
    for (let r = 0; r < symbol.height; r++) for (let c = 0; c < symbol.width; c++) {
      if (!symbol.dark[r * symbol.width + c]) continue;
      let run = 1;
      while (c + run < symbol.width && symbol.dark[r * symbol.width + c + run]) run++;
      path += `M${c + q} ${r + q}h${run}v1h-${run}z`;
      c += run;
    }
  }
  const mm = (v: number) => `${Number((v * x).toFixed(3))}mm`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${mm(w)}" height="${mm(h)}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${w}v${h}H0z"/><path d="${path}"/></svg>`;
}
