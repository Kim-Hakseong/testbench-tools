// What the MF4 page does with an open file: a CSV over several groups, and the
// minimum and maximum of a channel per screen column for the plot.

import { MdfError, mdfText, type MdfColumn, type MdfReader } from "./mdf";

export interface MdfPick { group: number; channel: number }

export interface MdfCsvOptions {
  /** Null: one row for every time stamp in the file. Otherwise one row every `step` seconds, holding the last value. */
  step: number | null;
  /** "." with commas between the columns, or "," with semicolons, as Excel expects it in German, French and others. */
  decimal: "." | ",";
}

export interface MdfCsvHooks<P> {
  keep: (bytes: Uint8Array) => P;
  progress?: (rows: number) => void;
}

const CHUNK = 1 << 15;

/** Reads the channels of one group side by side, a stretch at a time. */
class Cursor {
  at = 0;
  readonly samples: number;
  private from = 0;
  private time: MdfColumn | null = null;
  private columns: MdfColumn[] = [];
  constructor(private readonly file: MdfReader, readonly group: number, readonly channels: number[]) {
    this.samples = file.groups[group]!.samples;
    this.load(0);
  }
  private load(from: number) {
    this.from = from;
    const m = this.file.groups[this.group]!.master;
    this.time = m ? this.file.read(m.group, m.channel, from, CHUNK) : null;
    this.columns = this.channels.map((c) => this.file.read(this.group, c, from, CHUNK));
  }
  get done() { return this.at >= this.samples; }
  /** Time of the current sample; its number where the group has no time channel. */
  now(): number {
    if (!this.time) return this.at;
    const t = this.time.numbers[this.at - this.from];
    return t === undefined || Number.isNaN(t) ? -Infinity : t; // a time stamp that is lost must not stop the others
  }
  nowText(): string {
    return this.time ? mdfText(this.time, this.at - this.from) : String(this.at);
  }
  text(i: number): string {
    return mdfText(this.columns[i]!, this.at - this.from);
  }
  next() {
    if (++this.at - this.from >= CHUNK && !this.done) this.load(this.at);
  }
}

/** Upper limit of rows: beyond it no program on a desk opens the file. */
export const MDF_MAX_ROWS = 50_000_000;

/** One CSV with a time column and the picked channels, from any number of groups. */
export function mdfToCsv<P>(file: MdfReader, picks: MdfPick[], options: MdfCsvOptions, hooks: MdfCsvHooks<P>): { parts: P[]; rows: number } {
  const groups = [...new Set(picks.map((p) => p.group))];
  const without = groups.find((g) => !file.groups[g]!.master);
  if (without !== undefined && (groups.length > 1 || options.step !== null)) {
    throw new MdfError("no-data", "The group “{name}” has no time channel. Export it on its own, with every time stamp.", { name: file.groups[without]!.name || String(without + 1) });
  }
  const separator = options.decimal === "," ? ";" : ",";
  const cell = (s: string) => (/["\r\n]/.test(s) || s.includes(separator) ? `"${s.replace(/"/g, '""')}"` : s);
  const number = (s: string) => (options.decimal === "," && /^-?\d*\.?\d+(e[+-]?\d+)?$/i.test(s) ? s.replace(".", ",") : s);
  const value = (s: string) => cell(number(s));

  const cursors = groups.map((g) => new Cursor(file, g, picks.filter((p) => p.group === g).map((p) => p.channel)));
  // Where each picked channel stands: its cursor, and its place in it.
  const place = picks.map((p) => {
    const c = groups.indexOf(p.group);
    return { c, i: cursors[c]!.channels.indexOf(p.channel) };
  });

  const names = picks.map((p) => file.groups[p.group]!.channels[p.channel]!.name);
  const titles = picks.map((p, k) => {
    const c = file.groups[p.group]!.channels[p.channel]!;
    const twice = names.indexOf(names[k]!) !== names.lastIndexOf(names[k]!);
    return `${c.name}${twice ? ` (${file.groups[p.group]!.name || p.group + 1})` : ""}${c.unit ? ` [${c.unit}]` : ""}`;
  });
  const m = file.groups[groups[0]!]!.master;
  const time = m ? file.groups[m.group]!.channels[m.channel]! : null;
  const first = time ? `${time.name || "time"}${time.unit ? ` [${time.unit}]` : ""}` : "sample";

  const encoder = new TextEncoder();
  const parts: P[] = [];
  let text = `﻿${[first, ...titles].map(cell).join(separator)}\r\n`, rows = 0;
  const line = (cells: string[]) => {
    text += cells.join(separator) + "\r\n";
    if (++rows > MDF_MAX_ROWS) throw new MdfError("unsupported", "This export would have more than {n} rows. Pick a larger time step or fewer channels.", { n: MDF_MAX_ROWS });
    if (text.length > 1 << 20) {
      parts.push(hooks.keep(encoder.encode(text)));
      text = "";
      hooks.progress?.(rows);
    }
  };

  if (options.step === null) {
    for (;;) {
      let t = Infinity;
      let lead: Cursor | null = null;
      for (const c of cursors) if (!c.done && (lead === null || c.now() < t)) { t = c.now(); lead = c; }
      if (!lead) break;
      const here = cursors.map((c) => !c.done && c.now() === t);
      line([value(lead.nowText()), ...place.map(({ c, i }) => (here[c] ? value(cursors[c]!.text(i)) : ""))]);
      cursors.forEach((c, k) => { if (here[k]) c.next(); });
    }
  } else {
    const step = options.step;
    if (!(step > 0)) throw new MdfError("unsupported", "The time step must be greater than zero.");
    let start = Infinity;
    for (const c of cursors) if (!c.done) start = Math.min(start, c.now());
    const held = cursors.map((c) => c.channels.map(() => ""));
    // Counted in steps from zero, so that rows of two files with the same step line up.
    const digits = Math.max(0, Math.min(9, Math.ceil(-Math.log10(step)) + 2));
    if (Number.isFinite(start)) {
      for (let k = Math.ceil(start / step - 1e-9); ; k++) {
        const t = k * step;
        let open = false;
        cursors.forEach((c, n) => {
          while (!c.done && c.now() <= t + step * 1e-9) {
            c.channels.forEach((_, i) => { held[n]![i] = c.text(i); });
            c.next();
          }
          if (!c.done) open = true;
        });
        line([value(String(Number(t.toFixed(digits)))), ...place.map(({ c, i }) => value(held[c]![i]!))]);
        if (!open) break;
      }
    }
  }
  if (text) parts.push(hooks.keep(encoder.encode(text)));
  return { parts, rows };
}

/** Smallest and largest value per column of the plot, and figures over the whole stretch. */
export interface MdfEnvelope {
  min: Float64Array;
  max: Float64Array;
  low: number;
  high: number;
  mean: number;
  /** Samples in the stretch that are numbers. */
  count: number;
}

/** Start and end of a group's time axis; sample numbers where it has none. */
export function mdfSpan(file: MdfReader, group: number): { from: number; to: number } | null {
  const g = file.groups[group]!;
  if (g.samples === 0) return null;
  if (!g.master) return { from: 0, to: g.samples - 1 };
  const at = (i: number) => file.read(g.master!.group, g.master!.channel, i, 1).numbers[0] ?? NaN;
  const from = at(0), to = at(g.samples - 1);
  return Number.isFinite(from) && Number.isFinite(to) ? { from, to: Math.max(from, to) } : null;
}

export function mdfEnvelope(file: MdfReader, pick: MdfPick, from: number, to: number, buckets: number): MdfEnvelope {
  const g = file.groups[pick.group]!;
  const min = new Float64Array(buckets).fill(NaN), max = new Float64Array(buckets).fill(NaN);
  let low = Infinity, high = -Infinity, sum = 0, count = 0;
  const scale = to > from ? buckets / (to - from) : 0;
  const first = g.master ? firstAt(file, pick.group, from) : Math.max(0, Math.floor(from));
  for (let i = first; i < g.samples; i += CHUNK) {
    const t = g.master ? file.read(g.master.group, g.master.channel, i, CHUNK).numbers : null;
    const v = file.read(pick.group, pick.channel, i, CHUNK).numbers;
    let past = false;
    for (let k = 0; k < v.length; k++) {
      const x = t ? t[k]! : i + k, y = v[k]!;
      if (x > to) { past = true; break; }
      if (!(x >= from) || !Number.isFinite(y)) continue;
      const b = Math.min(buckets - 1, Math.floor((x - from) * scale));
      if (!(min[b]! <= y)) min[b] = y;
      if (!(max[b]! >= y)) max[b] = y;
      if (y < low) low = y;
      if (y > high) high = y;
      sum += y;
      count++;
    }
    if (past) break;
  }
  return { min, max, low: count ? low : NaN, high: count ? high : NaN, mean: count ? sum / count : NaN, count };
}

/** The first sample at or after a time. Time stamps rise in a sound file; otherwise the search starts too early or late by a little. */
function firstAt(file: MdfReader, group: number, time: number): number {
  const g = file.groups[group]!, m = g.master!;
  let lo = 0, hi = g.samples;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (file.read(m.group, m.channel, mid, 1).numbers[0]! < time) lo = mid + 1; else hi = mid;
  }
  return lo;
}
