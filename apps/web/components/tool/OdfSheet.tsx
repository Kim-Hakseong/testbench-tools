"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { columnLetters } from "@testbench/bench-core/src/odfname";
import type { Found, GridCell, GridCells, GridLook, OdfOpened, PlacedDrawing, SheetShape } from "@/workers/odf.worker";
import { odfButton, odfField, printHtml, type OdfAsk, type Say } from "@/components/tool/odfClient";

const PX = 96 / 72;
const HEAD = 22;
/** Firefox draws nothing behind about 17 million pixels. */
const TALLEST = 15_000_000;
const DEFAULT_HEIGHT = 17;

interface Place {
  row: number;
  column: number;
}
interface Range {
  from: Place;
  to: Place;
}

/** Where rows and columns begin, in pixels. */
class Grid {
  readonly lefts: Float64Array;
  readonly width: number;
  readonly height: number;
  readonly rows: number;
  readonly columns: number;
  private readonly tops: Float64Array;
  private readonly heights: Float64Array;
  readonly hidden: boolean;

  constructor(private readonly shape: SheetShape, all: boolean) {
    const { widths, runEnds, runHeights } = shape;
    const size = (v: number) => (v < 0 ? (all ? -v * PX : 0) : v * PX);
    this.columns = widths.length;
    this.lefts = new Float64Array(widths.length + 1);
    widths.forEach((w, i) => (this.lefts[i + 1] = this.lefts[i]! + Math.round(size(w))));
    this.width = this.lefts[widths.length]!;
    this.heights = Float64Array.from(runHeights, (h) => Math.round(size(h)));
    this.tops = new Float64Array(runEnds.length + 1);
    runEnds.forEach((end, i) => (this.tops[i + 1] = this.tops[i]! + this.heights[i]! * (end - (runEnds[i - 1] ?? 0))));
    this.height = this.tops[runEnds.length]!;
    this.rows = runEnds[runEnds.length - 1] ?? 0;
    this.hidden = widths.some((w) => w < 0) || runHeights.some((h) => h < 0);
  }

  private run(row: number): number {
    const { runEnds } = this.shape;
    let a = 0, b = runEnds.length - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (runEnds[m]! <= row) a = m + 1;
      else b = m;
    }
    return a;
  }

  top(row: number): number {
    if (row >= this.rows) return this.height + (row - this.rows) * DEFAULT_HEIGHT;
    const k = this.run(row);
    return this.tops[k]! + (row - (this.shape.runEnds[k - 1] ?? 0)) * this.heights[k]!;
  }

  /** The row at this height. */
  rowAt(y: number): number {
    if (this.rows === 0) return 0;
    let a = 0, b = this.tops.length - 2;
    while (a < b) {
      const m = (a + b) >> 1;
      if (this.tops[m + 1]! <= y) a = m + 1;
      else b = m;
    }
    const first = this.shape.runEnds[a - 1] ?? 0, h = this.heights[a]!;
    return Math.min(this.rows - 1, h > 0 ? first + Math.floor(Math.max(0, y - this.tops[a]!) / h) : first);
  }

  columnAt(x: number): number {
    let a = 0, b = this.columns - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (this.lefts[m + 1]! <= x) a = m + 1;
      else b = m;
    }
    return Math.max(0, a);
  }

  /** The next row or column that is not hidden, or the same one at the edge. */
  step(p: Place, down: number, across: number): Place {
    let { row, column } = p;
    if (down !== 0) {
      const goal = Math.min(this.rows - 1, Math.max(0, row + down)), way = Math.sign(down);
      for (row = goal; row >= 0 && row < this.rows && this.top(row + 1) === this.top(row);) row = way > 0 ? this.rowAfter(row) : this.rowBefore(row);
      if (row < 0 || row >= this.rows) row = p.row;
    }
    if (across !== 0) {
      const way = Math.sign(across);
      column = Math.min(this.columns - 1, Math.max(0, column + across));
      while (column >= 0 && column < this.columns && this.lefts[column + 1] === this.lefts[column]) column += way;
      if (column < 0 || column >= this.columns) column = p.column;
    }
    return { row, column };
  }

  private rowAfter(row: number): number {
    return this.shape.runEnds[this.run(row)]!;
  }

  private rowBefore(row: number): number {
    return (this.shape.runEnds[this.run(row) - 1] ?? 0) - 1;
  }
}

let ruler: CanvasRenderingContext2D | null = null;
const fonts = new Map<string, string>();

function textWidth(s: string, css: string): number {
  ruler ??= document.createElement("canvas").getContext("2d");
  if (!ruler) return s.length * 7;
  let font = fonts.get(css);
  if (font === undefined) {
    const get = (r: RegExp, otherwise: string) => r.exec(css)?.[1] ?? otherwise;
    font = `${get(/font-style:(\w+)/, "normal")} ${get(/font-weight:(\w+)/, "normal")} ${get(/font-size:calc\(([\d.]+pt)/, "10pt")} ${get(/font-family:([^;]+)/, "Arial,sans-serif")}`;
    fonts.set(css, font);
  }
  ruler.font = font;
  return ruler.measureText(s).width;
}

const same = (a: Place, b: Place) => a.row === b.row && a.column === b.column;
const name = (p: Place) => `${columnLetters(p.column)}${p.row + 1}`;
const safeLink = (s: string | null) => (s !== null && /^(https?|mailto):/i.test(s) ? s : null);

function save(blob: Blob, file: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const fileName = (s: string) => s.replace(/[/\\:*?"<>|\u0000-\u001f]/g, "_").replace(/^\./, "_.").slice(0, 100) || "_";

export function OdfSheets({ book, file, ask, say, fail }: { book: OdfOpened; file: string; ask: OdfAsk; say: Say; fail: (e: unknown) => void }) {
  const [sheet, setSheet] = useState(() => Math.max(0, book.sheets.findIndex((s) => !s.hidden && s.rows > 0)));
  const [shape, setShape] = useState<{ sheet: number; shape: SheetShape } | null>(null);
  const [all, setAll] = useState(false);
  const [range, setRange] = useState<Range>({ from: { row: 0, column: 0 }, to: { row: 0, column: 0 } });
  const [cell, setCell] = useState<GridCell | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [wanted, setWanted] = useState("");
  const [found, setFound] = useState<(Found & { now: number }) | null>(null);
  const [searching, setSearching] = useState(false);
  const [separator, setSeparator] = useState(book.comma ? ";" : ",");
  const [exact, setExact] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const goal = useRef<Place | null>(null);
  const turn = useRef(0);

  useEffect(() => {
    let live = true;
    ask<SheetShape>({ type: "sheet", sheet }).then((s) => live && setShape({ sheet, shape: s }), (e) => live && fail(e));
    return () => { live = false; };
  }, [ask, sheet, fail]);

  const grid = useMemo(() => (shape && shape.sheet === sheet ? new Grid(shape.shape, all) : null), [shape, sheet, all]);

  // The cell in the line above the grid, in full.
  useEffect(() => {
    let live = true;
    const { row, column } = range.from;
    ask<GridCells>({ type: "cells", sheet, rows: [row, row + 1], columns: [column, column + 1] }).then((r) => live && setCell(r.cells[0] ?? null), () => live && setCell(null));
    return () => { live = false; };
  }, [ask, sheet, range.from]);

  const show = useCallback((i: number) => {
    setSheet(i);
    setRange({ from: { row: 0, column: 0 }, to: { row: 0, column: 0 } });
    setMessage(null);
  }, []);

  const goTo = useCallback((i: number, p: Place) => {
    goal.current = p;
    setSheet(i);
    setRange({ from: p, to: p });
  }, []);

  function step(f: Found & { now: number }, by: number) {
    const count = f.hits.length / 3;
    if (count === 0) return;
    const now = (f.now + by + count) % count;
    setFound({ ...f, now });
    goTo(f.hits[now * 3]!, { row: f.hits[now * 3 + 1]!, column: f.hits[now * 3 + 2]! });
  }

  async function find() {
    if (found) return step(found, 1);
    const mine = ++turn.current;
    setSearching(true);
    try {
      const f = await ask<Found>({ type: "find", text: wanted });
      if (mine !== turn.current) return;
      const next = { ...f, now: 0 };
      setFound(next);
      step(next, 0);
    } catch (e) {
      fail(e);
    } finally {
      if (mine === turn.current) setSearching(false);
    }
  }

  function jump() {
    const m = /^\s*([A-Za-z]{1,3})\s*([0-9]{1,8})\s*$/.exec(address ?? "");
    if (m && grid) {
      const column = [...m[1]!.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
      goTo(sheet, { row: Math.min(grid.rows, Number(m[2])) - 1 < 0 ? 0 : Math.min(grid.rows, Number(m[2])) - 1, column: Math.min(grid.columns - 1, column) });
    }
    setAddress(null);
  }

  const copy = useCallback(async () => {
    const rows: [number, number] = [Math.min(range.from.row, range.to.row), Math.max(range.from.row, range.to.row) + 1];
    const columns: [number, number] = [Math.min(range.from.column, range.to.column), Math.max(range.from.column, range.to.column) + 1];
    try {
      const text = ask<{ text: string; complete: boolean }>({ type: "copy", sheet, rows, columns });
      // Safari only lets a page write to the clipboard at the moment of the click; the text may follow.
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((r) => new Blob([r.text], { type: "text/plain" })) })]);
      else await navigator.clipboard.writeText((await text).text);
      setMessage((await text).complete ? "Copied" : "That is more than the clipboard can hold. Only the beginning was copied.");
    } catch {
      setMessage("The browser did not allow copying.");
    }
  }, [ask, range, sheet]);

  async function csv() {
    setWorking(true);
    setMessage(null);
    try {
      const r = await ask<{ blob: Blob; complete: boolean }>({ type: "csv", sheet, separator, exact });
      save(r.blob, `${fileName(file.replace(/\.[a-z]+$/i, ""))} - ${fileName(book.sheets[sheet]!.name)}.csv`);
      setMessage(r.complete ? null : "This sheet claims to be larger than any real one. The CSV holds only its beginning.");
    } catch (e) {
      fail(e);
    } finally {
      setWorking(false);
    }
  }

  async function print() {
    setWorking(true);
    setMessage(null);
    try {
      const r = await ask<{ html: string; rows: number }>({ type: "print", sheet });
      if (r.rows < book.sheets[sheet]!.rows) setMessage(say("This sheet is too long for one print. Only the first {n} rows are printed.", { n: r.rows }));
      printHtml(r.html);
    } catch (e) {
      fail(e);
    } finally {
      setWorking(false);
    }
  }

  const count = found ? found.hits.length / 3 : 0;
  const current = book.sheets[sheet]!;
  const link = cell && safeLink(cell.link);

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2">
        <form className="flex min-w-0 flex-1 basis-64 items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void find(); }}>
          <input type="search" value={wanted} aria-label={say("Search all sheets")} placeholder={say("Search all sheets")} className={`${odfField} w-full flex-1`}
            onChange={(e) => { setWanted(e.target.value); setFound(null); turn.current++; setSearching(false); }} />
          <button type="submit" className={odfButton} disabled={wanted === "" || searching} aria-label={say("Next match")}>↓</button>
          <button type="button" className={odfButton} disabled={count === 0} onClick={() => found && step(found, -1)} aria-label={say("Previous match")}>↑</button>
          <span aria-live="polite" className="min-w-14 whitespace-nowrap font-mono text-xs text-mute">
            {searching ? say("Searching…") : found && (count === 0 ? say("Not found") : `${(found.now + 1).toLocaleString()} / ${count.toLocaleString()}${found.more ? "+" : ""}`)}
          </span>
        </form>
        <button type="button" className={odfButton} onClick={() => void copy()}>{say("Copy selection")}</button>
        <button type="button" className={odfButton} disabled={working} onClick={() => void print()}>{say("Print sheet")}</button>
      </div>

      <div className="mt-2 flex items-start gap-2 rounded-btn border border-line-soft bg-well px-2 py-1.5">
        <input data-address value={address ?? name(range.from)} aria-label={say("Cell; type one to go there")} className="w-20 shrink-0 bg-transparent font-mono text-xs text-ink outline-none"
          onFocus={(e) => { setAddress(name(range.from)); e.target.select(); }} onChange={(e) => setAddress(e.target.value)} onBlur={() => setAddress(null)}
          onKeyDown={(e) => { if (e.key === "Enter") { jump(); e.currentTarget.blur(); } }} />
        <div data-cell className="max-h-28 min-h-4 min-w-0 flex-1 overflow-auto whitespace-pre-wrap text-xs text-body [overflow-wrap:anywhere]">
          {cell?.text}
          {cell?.exact != null && <span className="text-mute"> · {say("stored value")} {cell.exact}</span>}
          {cell?.formula && <span className="block font-mono text-mute">{cell.formula}{cell.text === "" && ` · ${say("the file holds no result")}`}</span>}
          {cell?.comment && <span className="block text-mute">{say("Comment")}: {cell.comment}</span>}
          {link && <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="block text-ink underline">{link}</a>}
        </div>
      </div>

      {grid && grid.rows > 0 ? (
        <SheetView key={`${sheet}`} grid={grid} sheet={sheet} ask={ask} fail={fail} range={range} setRange={setRange} goal={goal} drawings={shape!.shape.drawings} copy={copy} mark={found ? wanted.toLowerCase() : ""} label={current.name} />
      ) : (
        <p className="mt-2 rounded-btn border border-line-soft px-3 py-8 text-center text-sm text-mute">{grid ? say("This sheet is empty.") : say("Reading {name}…", { name: current.name })}</p>
      )}

      {book.sheets.length > 60 ? (
        <select value={sheet} aria-label={say("Sheets")} className={`${odfField} mt-1.5 max-w-full`} onChange={(e) => show(Number(e.target.value))}>
          {book.sheets.slice(0, 5000).map((s, i) => <option key={i} value={i}>{s.name || i + 1}{s.hidden && ` (${say("hidden")})`}</option>)}
        </select>
      ) : (
        <div role="tablist" aria-label={say("Sheets")} className="mt-1.5 flex max-h-28 flex-wrap gap-1 overflow-y-auto">
          {book.sheets.map((s, i) => (
            <button key={i} type="button" role="tab" aria-selected={i === sheet} onClick={() => show(i)}
              className={`max-w-56 truncate rounded-btn border px-2.5 py-1 text-xs transition-colors ${i === sheet ? "border-mute bg-elevated text-ink" : "border-line-soft text-mute hover:text-ink"}`}>
              {s.name || i + 1}{s.hidden && ` (${say("hidden")})`}
            </button>
          ))}
        </div>
      )}
      <p className="mt-2 font-mono text-xs text-mute">
        {say("{rows} rows × {columns} columns", { rows: current.rows, columns: current.columns })}
        {shape?.sheet === sheet && shape.shape.undrawn > 0 && ` · ${say("{n} more pictures or charts are not shown.", { n: shape.shape.undrawn })}`}
      </p>
      {grid?.hidden && (
        <label className="mt-1 flex items-center gap-2 text-sm text-body">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> {say("This sheet has hidden rows or columns. Show them")}
        </label>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line-soft pt-3">
        <button type="button" className={odfButton} disabled={working} onClick={() => void csv()}>{say("Export this sheet as CSV")}</button>
        <select value={separator} aria-label={say("Separator")} className={odfField} onChange={(e) => setSeparator(e.target.value)}>
          <option value=",">{say("Comma ,")}</option>
          <option value=";">{say("Semicolon ;")}</option>
          <option value={"\t"}>{say("Tab")}</option>
        </select>
        <select value={exact ? "exact" : "shown"} aria-label={say("Values in the CSV")} className={odfField} onChange={(e) => setExact(e.target.value === "exact")}>
          <option value="shown">{say("Values as shown")}</option>
          <option value="exact">{say("Stored values (1234.56, 2026-12-24)")}</option>
        </select>
      </div>
      <div aria-live="polite">{message && <p className="mt-2 text-sm text-mute">{say(message)}</p>}</div>
    </div>
  );
}

interface Window {
  rows: [number, number];
  columns: [number, number];
}

function SheetView({ grid, sheet, ask, fail, range, setRange, goal, drawings, copy, mark, label }: {
  grid: Grid;
  sheet: number;
  ask: OdfAsk;
  fail: (e: unknown) => void;
  range: Range;
  setRange: (r: Range) => void;
  goal: React.MutableRefObject<Place | null>;
  drawings: PlacedDrawing[];
  copy: () => Promise<void>;
  mark: string;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const looks = useRef<Record<number, GridLook>>({});
  const [part, setPart] = useState<Window | null>(null);
  const [got, setGot] = useState<GridCell[]>([]);
  const [shift, setShift] = useState(0);
  const asked = useRef("");
  const waiting = useRef(false);
  const dragging = useRef(false);

  const side = Math.max(34, String(grid.rows).length * 7.5 + 12);
  // A sheet taller than a browser can draw is squeezed: the scroll bar then moves more than one pixel for each of its own.
  const tall = Math.min(grid.height, TALLEST);
  const squeeze = useCallback((el: HTMLElement) => {
    const free = tall - (el.clientHeight - HEAD);
    return grid.height > tall && free > 0 ? (grid.height - tall) * Math.min(1, el.scrollTop / free) : 0;
  }, [grid, tall]);

  /** Works out which cells are in view and asks for them. Only one question is on its way at a time. */
  const look = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const off = squeeze(el);
    setShift(off);
    const y = el.scrollTop + off, x = el.scrollLeft;
    const r1 = grid.rowAt(y), r2 = grid.rowAt(y + el.clientHeight) + 1;
    const c1 = grid.columnAt(x), c2 = grid.columnAt(x + el.clientWidth) + 1;
    const next: Window = {
      rows: [Math.max(0, (r1 & ~15) - 16), Math.min(grid.rows, (r2 | 15) + 17)],
      columns: [Math.max(0, (c1 & ~3) - 4), Math.min(grid.columns, (c2 | 3) + 5)],
    };
    const key = JSON.stringify(next);
    if (key === asked.current || waiting.current) return;
    asked.current = key;
    waiting.current = true;
    ask<GridCells>({ type: "cells", sheet, ...next }).then((r) => {
      Object.assign(looks.current, r.looks);
      setGot(r.cells);
      setPart(next);
      waiting.current = false;
      look();
    }, (e) => {
      waiting.current = false;
      if (box.current) fail(e);
    });
  }, [ask, fail, grid, sheet, squeeze]);

  useLayoutEffect(() => {
    asked.current = "";
    look();
    const o = new ResizeObserver(look);
    o.observe(box.current!);
    return () => o.disconnect();
  }, [look]);

  /** Scrolls until a cell is in view. */
  const reveal = useCallback((p: Place, centre: boolean) => {
    const el = box.current;
    if (!el) return;
    const top = grid.top(p.row), bottom = grid.top(p.row + 1), left = grid.lefts[p.column] ?? 0, right = grid.lefts[p.column + 1] ?? left;
    const h = el.clientHeight - HEAD, w = el.clientWidth - side;
    const y = el.scrollTop + squeeze(el);
    let to = y;
    if (centre && (top < y || bottom > y + h)) to = top - h / 2;
    else if (top < y) to = top;
    else if (bottom > y + h) to = bottom - h;
    if (to !== y) el.scrollTop = grid.height > tall ? (Math.max(0, to) / Math.max(1, grid.height - h)) * (tall - h) : to;
    if (left < el.scrollLeft) el.scrollLeft = left;
    else if (right > el.scrollLeft + w) el.scrollLeft = Math.min(left, right - w);
    look();
  }, [grid, look, side, squeeze, tall]);

  useEffect(() => {
    if (goal.current) reveal(goal.current, true);
    goal.current = null;
  }, [goal, range, reveal]);

  const at = (e: React.PointerEvent | React.MouseEvent): Place => {
    const el = box.current!, r = el.getBoundingClientRect();
    return { row: grid.rowAt(e.clientY - r.top - HEAD + el.scrollTop + squeeze(el)), column: grid.columnAt(e.clientX - r.left - side + el.scrollLeft) };
  };

  function keys(e: React.KeyboardEvent) {
    const command = e.ctrlKey || e.metaKey;
    if (command && e.key.toLowerCase() === "c") {
      if (window.getSelection()?.toString()) return;
      e.preventDefault();
      void copy();
      return;
    }
    if (command && e.key.toLowerCase() === "a") {
      e.preventDefault();
      setRange({ from: { row: 0, column: 0 }, to: { row: grid.rows - 1, column: grid.columns - 1 } });
      return;
    }
    const base = e.shiftKey ? range.to : range.from;
    const page = Math.max(1, Math.floor((box.current!.clientHeight - HEAD) / DEFAULT_HEIGHT) - 2);
    const to = e.key === "ArrowDown" ? (command ? { ...base, row: grid.rows - 1 } : grid.step(base, 1, 0))
      : e.key === "ArrowUp" ? (command ? { ...base, row: 0 } : grid.step(base, -1, 0))
        : e.key === "ArrowRight" ? (command ? { ...base, column: grid.columns - 1 } : grid.step(base, 0, 1))
          : e.key === "ArrowLeft" ? (command ? { ...base, column: 0 } : grid.step(base, 0, -1))
            : e.key === "PageDown" ? grid.step(base, page, 0)
              : e.key === "PageUp" ? grid.step(base, -page, 0)
                : e.key === "Home" ? { row: command ? 0 : base.row, column: 0 }
                  : e.key === "End" ? { row: command ? grid.rows - 1 : base.row, column: grid.columns - 1 } : null;
    if (!to) return;
    e.preventDefault();
    setRange(e.shiftKey ? { from: range.from, to } : { from: to, to });
    reveal(to, false);
  }

  /** The columns up to which a text may run: the next cell that holds something ends it. */
  const full = useMemo(() => {
    const m = new Map<number, number[]>();
    for (const c of got) if (c.text !== "" || c.columnSpan > 1) {
      const l = m.get(c.row);
      if (l) l.push(c.column);
      else m.set(c.row, [c.column]);
    }
    return m;
  }, [got]);

  const rowLabels: React.ReactNode[] = [], columnLabels: React.ReactNode[] = [], lines: React.ReactNode[] = [];
  const low: Place = { row: Math.min(range.from.row, range.to.row), column: Math.min(range.from.column, range.to.column) };
  const high: Place = { row: Math.max(range.from.row, range.to.row), column: Math.max(range.from.column, range.to.column) };
  if (part) {
    const right = grid.lefts[part.columns[1]]!;
    for (let r = part.rows[0]; r < part.rows[1]; r++) {
      const top = grid.top(r), h = grid.top(r + 1) - top;
      if (h <= 0) continue;
      const on = r >= low.row && r <= high.row;
      rowLabels.push(
        <div key={r} data-row={r} className={`absolute left-0 flex w-full items-center justify-end border-b border-[#d5d5d0] pr-1.5 ${on ? "bg-[#dcdcd4] text-black" : "bg-[#f1f1ec] text-[#66665f]"}`} style={{ top: top - shift, height: h }}>{r + 1}</div>,
      );
      lines.push(<div key={r} className="absolute left-0 border-b border-[#e4e4df]" style={{ top: top - shift, height: h, width: right }} />);
    }
    for (let c = part.columns[0]; c < part.columns[1]; c++) {
      const w = grid.lefts[c + 1]! - grid.lefts[c]!;
      if (w <= 0) continue;
      const on = c >= low.column && c <= high.column;
      columnLabels.push(
        <div key={c} data-column={c} className={`absolute top-0 flex h-full items-center justify-center overflow-hidden border-r border-[#d5d5d0] ${on ? "bg-[#dcdcd4] text-black" : "bg-[#f1f1ec] text-[#66665f]"}`} style={{ left: side + grid.lefts[c]!, width: w }}>{columnLetters(c)}</div>,
      );
      lines.push(<div key={`c${c}`} className="absolute border-r border-[#e4e4df]" style={{ left: grid.lefts[c]!, width: w, top: grid.top(part.rows[0]) - shift, height: grid.top(part.rows[1]) - grid.top(part.rows[0]) }} />);
    }
  }

  const cellNode = (c: GridCell) => {
    const lastColumn = Math.min(grid.columns, c.column + c.columnSpan);
    const left = grid.lefts[c.column]!, top = grid.top(c.row);
    const width = grid.lefts[lastColumn]! - left, height = grid.top(Math.min(grid.rows, c.row + c.rowSpan)) - top;
    if (width <= 0 || height <= 0) return null;
    const l = looks.current[c.look]!;
    const number = c.kind !== "text" && c.kind !== "empty";
    let text = c.text;
    let room = width;
    if (l.overflows && text !== "") {
      const need = textWidth(text, l.css) + 5;
      if (need > width) {
        // A number that does not fit must not look like a shorter one.
        if (number) text = "###";
        else if (!/text-align:(right|end|center)/.test(l.css) && !text.includes("\n")) {
          const next = full.get(c.row)?.find((x) => x >= lastColumn) ?? grid.columns;
          for (let k = lastColumn; k < next && room < need; k++) room = grid.lefts[k + 1]! - left;
        }
      }
    }
    const hit = mark !== "" && c.text.toLowerCase().includes(mark);
    const across = number && !l.aligned ? "text-align:right;" : "";
    const v = /vertical-align:(top|middle)/.exec(l.css)?.[1];
    return (
      <div key={`${c.row},${c.column}`} title={text === "###" ? c.text : c.comment ?? undefined}
        ref={(el) => { if (el) el.style.cssText = `font:10pt Arial,'Liberation Sans',sans-serif;line-height:1.15;color:#000;background:${c.rowSpan > 1 || c.columnSpan > 1 ? "#fff" : "transparent"};${l.css}${across}${hit ? "background-color:#ffe98a;" : ""}position:absolute;box-sizing:border-box;margin:0;left:${left}px;top:${top - shift}px;width:${width}px;height:${height}px;display:flex;flex-direction:column;justify-content:${v === "top" ? "flex-start" : v === "middle" ? "center" : "flex-end"};`; }}>
        {text !== "" && <div className="overflow-hidden px-0.5" style={{ width: room, maxHeight: height, flexShrink: 0, whiteSpace: l.overflows ? "pre" : "pre-wrap", overflowWrap: "break-word" }}>{text}</div>}
        {c.comment !== null && <span className="absolute right-0 top-0 h-0 w-0 border-l-[6px] border-t-[6px] border-l-transparent border-t-[#d33]" />}
        {text === "" && c.formula !== null && <span className="absolute bottom-0 right-0.5 font-serif text-[10px] italic text-[#99998f]">ƒ</span>}
      </div>
    );
  };

  const outline = (() => {
    const left = grid.lefts[low.column] ?? 0, top = grid.top(low.row);
    const cell = same(range.from, range.to) ? got.find((c) => c.row === low.row && c.column === low.column) : undefined;
    const bottom = grid.top(Math.min(grid.rows, high.row + (cell?.rowSpan ?? 1))), right = grid.lefts[Math.min(grid.columns, high.column + (cell?.columnSpan ?? 1))] ?? left;
    // Only the part near the view is drawn: a selection of a million rows is taller than a browser can draw.
    const from = part ? Math.max(top, grid.top(part.rows[0]) - 50) : top, to = part ? Math.min(bottom, grid.top(part.rows[1]) + 50) : bottom;
    return to > from && <div className="pointer-events-none absolute border-2 border-[#1a6e4b] bg-[#1a6e4b]/10" style={{ left, top: from - shift, width: right - left, height: to - from }} />;
  })();

  return (
    <div ref={box} tabIndex={0} role="grid" aria-label={label} aria-rowcount={grid.rows} aria-colcount={grid.columns} onScroll={look} onKeyDown={keys}
      className="mt-2 h-[60vh] min-h-80 resize-y overflow-auto overscroll-contain rounded-btn border border-line-soft bg-white text-[11px] text-black outline-none [overflow-anchor:none] focus-visible:border-mute"
      style={{ scrollPaddingTop: HEAD }}>
      <div className="relative select-none" style={{ width: side + grid.width + 24, height: HEAD + tall + 16 }}>
        <div className="sticky top-0 z-20 bg-[#f1f1ec] font-mono" style={{ height: HEAD, width: side + grid.width }}
          onClick={(e) => { const c = (e.target as HTMLElement).dataset.column; if (c) setRange({ from: { row: 0, column: Number(c) }, to: { row: grid.rows - 1, column: Number(c) } }); }}>
          {columnLabels}
          <div className="sticky left-0 z-10 h-full border-b border-r border-[#d5d5d0] bg-[#f1f1ec]" style={{ width: side }} />
        </div>
        <div className="sticky left-0 z-10 border-r border-[#d5d5d0] font-mono" style={{ width: side, height: tall }}
          onClick={(e) => { const r = (e.target as HTMLElement).dataset.row; if (r) setRange({ from: { row: Number(r), column: 0 }, to: { row: Number(r), column: grid.columns - 1 } }); }}>
          {rowLabels}
        </div>
        <div className="absolute" style={{ left: side, top: HEAD, width: grid.width, height: tall }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const p = at(e);
            setRange(e.shiftKey ? { from: range.from, to: p } : { from: p, to: p });
            // A finger scrolls; only a mouse draws a selection.
            dragging.current = e.pointerType === "mouse";
          }}
          onPointerMove={(e) => { if (dragging.current && e.buttons === 1) { const p = at(e); if (!same(p, range.to)) setRange({ from: range.from, to: p }); } }}
          onPointerUp={() => { dragging.current = false; }}>
          {lines}
          {got.map(cellNode)}
          {drawings.map((d, i) => <DrawingView key={i} d={d} left={d.x * PX + (d.column < 0 ? 0 : grid.lefts[Math.min(d.column, grid.columns)]!)} top={d.y * PX + (d.row < 0 ? 0 : grid.top(d.row)) - shift} part={part} grid={grid} />)}
          {outline}
        </div>
      </div>
    </div>
  );
}

/** A picture, chart or shape on the sheet. */
function DrawingView({ d, left, top, part, grid }: { d: PlacedDrawing; left: number; top: number; part: Window | null; grid: Grid }) {
  const width = d.width * PX, height = d.height * PX;
  const [source, setSource] = useState<string | null>(null);
  const near = part !== null && (d.row < 0 || (d.row + 400 > part.rows[0] && d.row < part.rows[1])) && grid.rows > 0;
  useEffect(() => {
    if (!near) return;
    const urls = (d.picture ? [d.picture] : d.document?.pictures ?? []).map((b) => URL.createObjectURL(b));
    setSource(d.picture ? urls[0]! : d.document!.html.replace(/odf-picture:(\d+)/g, (_, i: string) => urls[Number(i)] ?? ""));
    return () => {
      setSource(null);
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [d, near]);
  if (!near || source === null) return null;
  const style = { left, top, width: Math.max(8, width), height: Math.max(8, height) };
  return d.picture
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={source} alt="" draggable={false} className="pointer-events-none absolute" style={style} />
    : <iframe title="" tabIndex={-1} srcDoc={source} sandbox="" scrolling="no" className="pointer-events-none absolute border-0 bg-transparent" style={style} />;
}
