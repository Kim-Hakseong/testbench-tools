/*
 * Shapes of Publisher files as SVG paths. A port to TypeScript of parts of libmspub: PolygonUtils.cpp, VectorTransformation2D.cpp and
 * the calculations of MSPUBCollector.cpp. Copyright the libmspub contributors, https://git.libreoffice.org/libmspub
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { SHAPES, type ShapeTable } from "./pubtables";
import type { PubMatrix, PubPath } from "./pubtypes";

export const EMU = 914400;
const CALCULATED = 0x80000000;
/** Points and commands of one path. A drawing by hand has a few thousand. */
const MAX_POINTS = 100_000;

/** x' = a x + c y + e, y' = b x + d y + f */
export type Matrix = PubMatrix;
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export const multiply = (l: Matrix, r: Matrix): Matrix => [
  l[0] * r[0] + l[2] * r[1], l[1] * r[0] + l[3] * r[1],
  l[0] * r[2] + l[2] * r[3], l[1] * r[2] + l[3] * r[3],
  l[0] * r[4] + l[2] * r[5] + l[4], l[1] * r[4] + l[3] * r[5] + l[5],
];
export const move = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
export const flip = (h: boolean, v: boolean): Matrix => [h ? -1 : 1, 0, 0, v ? -1 : 1, 0, 0];
export const turn = (degrees: number): Matrix => {
  const r = (degrees * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
};
export const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** The same turn, but around a point. */
export const around = (m: Matrix, x: number, y: number): Matrix => multiply(multiply(move(x, y), m), move(-x, -y));
export const isIdentity = (m: Matrix): boolean => m.every((v, i) => Math.abs(v - IDENTITY[i]!) < 1e-9);

export interface Box { x: number; y: number; w: number; h: number }
export const isRectangle = (type: number): boolean => type === 1 || type === 202;
export const CLOUD = -1;
/** A cloud: an ellipse with eleven bulges. Our own drawing; the file format names the shape, not its points. */
const CLOUD_TABLE: ShapeTable = {
  v: Array.from({ length: 132 }, (_, i) => {
    const a = (i * 2 * Math.PI) / 132, r = 0.86 + 0.14 * Math.sqrt(Math.abs(Math.sin(a * 5.5)));
    return [Math.round(10800 * (1 + r * Math.cos(a))), Math.round(10800 * (1 + r * Math.sin(a)))];
  }).flat(),
  e: null, c: [], a: [], w: 21600, h: 21600, m: 0,
};
export const shapeTable = (type: number): ShapeTable | null => (type === CLOUD ? CLOUD_TABLE : SHAPES[type] ?? null);

/** The value of the calculation `index`, by the adjust values of the shape. */
function calculate(shape: ShapeTable, adjust: number[], box: Box): (index: number) => number {
  const count = shape.c.length >> 2;
  const known = new Map<number, number>();
  const busy = new Set<number>();
  const argument = (special: boolean, v: number): number => {
    if (!special) return v;
    if (v >= 327 && v <= 336) {
      const a = adjust[v - 327] ?? 0;
      return (shape.m >> (v - 327)) & 1 ? a >> 16 : a;
    }
    if (v === 0x600) return box.h !== 0 ? box.w / box.h : 0;
    if (v & 0x400) return value(v & 0xff);
    return v === 322 ? shape.w : v === 323 ? shape.h : 0;
  };
  const value = (index: number): number => {
    const old = known.get(index);
    if (old !== undefined) return old;
    if (index >= count || busy.has(index)) return 0; // a calculation that needs itself
    busy.add(index);
    const at = index * 4;
    const flags = shape.c[at]!;
    const a = argument((flags & 0x2000) !== 0, shape.c[at + 1]!);
    const b = argument((flags & 0x4000) !== 0, shape.c[at + 2]!);
    const c = argument((flags & 0x8000) !== 0, shape.c[at + 3]!);
    busy.delete(index);
    const r = operate(flags & 0xff, a, b, c);
    const safe = Number.isFinite(r) ? r : 0;
    known.set(index, safe);
    return safe;
  };
  return value;
}

function operate(op: number, a: number, b: number, c: number): number {
  const rad = Math.PI / 180;
  switch (op) {
    case 0: case 14: return a + b - c;
    case 1: return (a * b) / (c === 0 ? 1 : c);
    case 2: return (a + b) / 2;
    case 3: return Math.abs(a);
    case 4: return Math.min(a, b);
    case 5: return Math.max(a, b);
    case 6: return a ? b : c;
    case 7: return Math.sqrt(a * b * c);
    case 8: return Math.atan2(b, a) / rad;
    case 9: return a * Math.sin(b * rad);
    case 10: return a * Math.cos(b * rad);
    case 11: return a * Math.cos(Math.atan2(c, b));
    case 12: return a * Math.sin(Math.atan2(c, b));
    case 13: return Math.sqrt(a);
    case 15: return c * Math.sqrt(1 - (a / b) * (a / b));
    case 16: return a * Math.tan(b);
    case 0x80: return Math.sqrt(c * c - a * a);
    case 0x81: return Math.cos(c * rad) * (a - 10800) + Math.sin(c * rad) * (b - 10800) + 10800;
    case 0x82: return -(Math.sin(c * rad) * (a - 10800) - Math.cos(c * rad) * (b - 10800)) + 10800;
    default: return 0;
  }
}

/** Where the line from the middle of an ellipse through a point meets the ellipse. */
function onEllipse(px: number, py: number, rx: number, ry: number, cx: number, cy: number): [number, number] {
  const x = px - cx, y = py - cy;
  if (x !== 0 && y !== 0) {
    let ox = (rx * ry) / Math.sqrt(ry * ry + rx * rx * (y / x) * (y / x));
    if (x < 0) ox = -ox;
    return [ox + cx, (ox * y) / x + cy];
  }
  if (y !== 0) return [cx, cy + (y > 0 ? ry : -ry)];
  if (x !== 0) return [cx + (x > 0 ? rx : -rx), cy];
  return [cx, cy];
}

const modulo = (x: number, y: number): number => ((x % y) + y) % y;

/** Commands of a path: the upper byte says what, the lower how often. */
type Command = "move" | "line" | "curve" | "angles" | "arcTo" | "arc" | "clockwiseTo" | "clockwise" | "quadrantX" | "quadrantY" | "close" | "end" | "none";
function command(v: number): [Command, number] {
  const n = v & 0xff;
  switch (v >> 8) {
    case 0xaa: case 0xab: return ["none", 0];
    case 0xad: case 0xb3: case 0x20: case 0xaf: return ["curve", n];
    case 0xa2: return ["angles", Math.floor(n / 3)];
    case 0xa3: return ["arcTo", n >> 2];
    case 0xa4: return ["arc", n >> 2];
    case 0xa5: return ["clockwiseTo", n >> 2];
    case 0xa6: return ["clockwise", n >> 2];
    case 0xa7: return ["quadrantX", n];
    case 0xa8: return ["quadrantY", n];
    case 0xac: case 0xae: case 0x00: return ["line", n];
    case 0x40: return ["move", n || 1];
    case 0x60: return ["close", 0];
    case 0x80: return ["end", 0];
    default: return ["move", 1];
  }
}

export interface Outline {
  path: PubPath;
  /** For a plain polygon: its corners, already turned. */
  corners: [number, number][] | null;
}

/**
 * The outline of a shape in its box. `transform` is meant around the middle of the box. `closed`: for a fill, every part of the path is closed.
 */
export function outline(shape: ShapeTable, adjust: number[], box: Box, transform: Matrix, closed: boolean): Outline | null {
  if (box.w === 0 && box.h === 0) return null;
  const m = around(transform, box.x + box.w / 2, box.y + box.h / 2);
  const sx = box.w / (shape.w || 1), sy = box.h / (shape.h || 1);
  const calculated = calculate(shape, adjust, box);
  const number = (v: number): number => (v >= CALCULATED ? calculated(v - CALCULATED) : v);
  const X = (i: number): number => box.x + sx * number(shape.v[i * 2]!);
  const Y = (i: number): number => box.y + sy * number(shape.v[i * 2 + 1]!);
  const count = Math.min(shape.v.length >> 1, MAX_POINTS);
  const path: PubPath = [];

  if (!shape.e) {
    const corners: [number, number][] = [];
    for (let i = 0; i < count; i++) {
      const p = apply(m, X(i), Y(i));
      corners.push(p);
      path.push(i ? "L" : "M", ...p);
    }
    if (count) path.push("Z");
    return { path, corners };
  }

  const mirrored = m[0] * m[3] < m[1] * m[2];
  const angle = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
  let i = 0;
  let open = false;
  let last: [number, number] | null = null;
  let begin: [number, number] | null = null;
  for (const e of shape.e) {
    if (path.length > MAX_POINTS * 3) break;
    const [what, times] = command(e);
    switch (what) {
      case "move":
        for (let j = 0; j < times && i < count; j++, i++) {
          if (open && closed) path.push("Z");
          open = false;
          begin = last = [X(i), Y(i)];
          path.push("M", ...apply(m, ...begin));
        }
        break;
      case "line":
        for (let j = 0; j < times && i < count; j++, i++) {
          open = true;
          last = [X(i), Y(i)];
          path.push(path.length ? "L" : "M", ...apply(m, ...last));
        }
        break;
      case "curve":
        for (let j = 0; j < times && i + 2 < count; j++, i += 3) {
          open = true;
          last = [X(i + 2), Y(i + 2)];
          if (!path.length) path.push("M", ...apply(m, X(i), Y(i)));
          path.push("C", ...apply(m, X(i), Y(i)), ...apply(m, X(i + 1), Y(i + 1)), ...apply(m, ...last));
        }
        break;
      case "quadrantX": case "quadrantY": {
        let falling = true;
        for (let j = 0; j < times && i < count; j++, i++) {
          const now: [number, number] = [X(i), Y(i)];
          if (!last) {
            if (open && closed) path.push("Z");
            open = false;
            path.push("M", ...apply(m, ...now));
            last = begin = now;
            continue;
          }
          begin ??= now;
          open = true;
          let sideways = what === "quadrantX";
          const dx = now[0] - last[0], dy = now[1] - last[1];
          const falls = (dx < 0 && dy >= 0) || (dx >= 0 && dy < 0);
          if (j === 0) falling = falls;
          else if (falls !== falling) sideways = !sideways;
          const corner: [number, number] = sideways ? [now[0], last[1]] : [last[0], now[1]];
          // 0.5523 of the way gives a quarter of an ellipse
          const k = 0.5522847498;
          path.push("C",
            ...apply(m, last[0] + (corner[0] - last[0]) * k, last[1] + (corner[1] - last[1]) * k),
            ...apply(m, now[0] + (corner[0] - now[0]) * k, now[1] + (corner[1] - now[1]) * k),
            ...apply(m, ...now));
          last = now;
        }
        break;
      }
      case "arc": case "arcTo": case "clockwise": case "clockwiseTo":
        for (let j = 0; j < times && i + 3 < count; j++, i += 4) {
          const to = what === "arcTo" || what === "clockwiseTo";
          const clockwise = what === "clockwise" || what === "clockwiseTo";
          const [x1, y1, x2, y2] = [X(i), Y(i), X(i + 1), Y(i + 1)];
          const rx = Math.abs(x1 - x2) / 2, ry = Math.abs(y1 - y2) / 2, cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
          const start = onEllipse(X(i + 2), Y(i + 2), rx, ry, cx, cy);
          const end = onEllipse(X(i + 3), Y(i + 3), rx, ry, cx, cy);
          begin ??= start;
          last = end;
          path.push((to || closed) && open ? "L" : "M", ...apply(m, ...start));
          const a = Math.atan2(cy - start[1], start[0] - cx), b = Math.atan2(cy - end[1], end[0] - cx);
          const swept = modulo(clockwise ? a - b : b - a, 2 * Math.PI);
          path.push("A", rx, ry, angle, swept >= Math.PI ? 1 : 0, clockwise !== mirrored ? 1 : 0, ...apply(m, ...end));
          open = true;
        }
        break;
      case "angles":
        for (let j = 0; j < times && i + 2 < count; j++, i += 3) {
          open = true;
          const [cx, cy] = [X(i), Y(i)];
          const rx = sx * number(shape.v[i * 2 + 2]!), ry = sy * number(shape.v[i * 2 + 3]!);
          const from = number(shape.v[i * 2 + 4]!), to = number(shape.v[i * 2 + 5]!);
          const at = (d: number): [number, number] => [cx + rx * Math.cos((d * Math.PI) / 180), cy + ry * Math.sin((d * Math.PI) / 180)];
          const start = at(from);
          begin ??= start;
          last = at(to);
          path.push("M", ...apply(m, ...start));
          // Two halves: a full circle in one arc would be no arc at all.
          const sweep = to >= from !== mirrored ? 1 : 0;
          for (const p of [at((from + to) / 2), last]) path.push("A", Math.abs(rx), Math.abs(ry), angle, 0, sweep, ...apply(m, ...p));
        }
        break;
      case "close":
        if (closed) path.push("Z");
        else if (begin) path.push("L", ...apply(m, ...begin));
        open = false;
        if (closed && begin && path[path.length - 1] !== "Z") path.push("Z");
        begin = null;
        break;
      case "end":
        if (closed && begin && path[path.length - 1] !== "Z") path.push("Z");
        begin = null;
        break;
      default:
    }
  }
  if (open && closed && begin && path[path.length - 1] !== "Z") path.push("Z");
  return path.length ? { path, corners: null } : null;
}

/** The box around a path. Arcs count with their ends and radius. */
export function pathBox(path: PubPath): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  };
  for (let i = 0; i < path.length;) {
    const op = path[i++];
    if (op === "Z") continue;
    if (op === "A") {
      add(path[i + 5] as number, path[i + 6] as number);
      i += 7;
    } else for (; typeof path[i] === "number"; i += 2) add(path[i] as number, path[i + 1] as number);
  }
  return x0 === Infinity ? [0, 0, 0, 0] : [x0, y0, x1, y1];
}

export const pathText = (path: PubPath): string => path.map((v) => (typeof v === "number" ? +v.toFixed(4) : v)).join(" ");
