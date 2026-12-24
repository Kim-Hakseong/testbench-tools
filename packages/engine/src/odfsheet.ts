// Spreadsheets (.ods) of the OpenDocument reader. Pure TS, no DOM.
//
// Cells stay in the XML and are read when they are asked for. The index holds
// five numbers for each, so a sheet with a million rows opens in seconds.

import { decimal, durationOf, fixed, general, Locale, serialOf, civilDate } from "./odfnumber";
import type { OdfPackage } from "./odfpackage";
import { cellCss, color, CONTENT, isDark, NO_VALUES, points, Styles, textAlign } from "./odfstyles";
import { addNote, LIMITS, OdfError } from "./odftypes";
import { Interner, Node, parseXml, T_CDATA, T_CLOSE, T_END, T_OPEN, T_TEXT, XmlScanner } from "./odfxml";

export type CellKind = "empty" | "text" | "number" | "percentage" | "currency" | "date" | "time" | "boolean";

export interface CellValue {
  kind: CellKind;
  /** Dates and times in days since 1899-12-30. */
  number: number;
  /** What the person sees. */
  text: string;
  formula: string | null;
  comment: string | null;
  link: string | null;
  rowSpan: number;
  columnSpan: number;
}

const EMPTY: Readonly<CellValue> = Object.freeze({ kind: "empty", number: 0, text: "", formula: null, comment: null, link: null, rowSpan: 1, columnSpan: 1 });
const KIND: Record<string, CellKind> = { string: "text", float: "number", percentage: "percentage", currency: "currency", date: "date", time: "time", boolean: "boolean" };

const COVERED = 1, FULL = 2, SPANS = 4, MORE = 8;
const MAX_ROWS = 16_777_216, MAX_COLUMNS = 16_384;
/** Merged areas and drawings of one sheet that are kept. */
const MAX_LISTED = 200_000;

/** A list of numbers that grows. */
class Numbers<T extends Int32Array | Uint32Array | Uint8Array> {
  length = 0;
  constructor(public list: T) {}
  push(v: number): void {
    if (this.length === this.list.length) {
      const bigger = new (this.list.constructor as new (n: number) => T)(this.length * 2);
      bigger.set(this.list);
      this.list = bigger;
    }
    this.list[this.length++] = v;
  }
}
const signed = (n = 64) => new Numbers(new Int32Array(n));
const unsigned = (n = 64) => new Numbers(new Uint32Array(n));
const small = (n = 64) => new Numbers(new Uint8Array(n));

export interface Merge {
  row: number;
  column: number;
  rows: number;
  columns: number;
}

export interface Drawing {
  /** The byte where its XML begins. */
  at: number;
  /** The cell it hangs on, or null when its place counts from the corner of the sheet. */
  cell: { row: number; column: number } | null;
}

interface Column {
  first: number;
  count: number;
  style: number;
  cellStyle: number;
  hidden: boolean;
}

export class Sheet {
  name = "";
  hidden = false;
  /** Cells of another file, stored here for formulas. */
  external = false;
  /** Rows and columns up to the last one that holds something. */
  rowCount = 0;
  columnCount = 0;
  style = -1;
  readonly columns: Column[] = [];
  readonly merges: Merge[] = [];
  readonly drawings: Drawing[] = [];
  // One entry for each row element, which can stand for many rows.
  readonly rowFirst = unsigned();
  readonly rowTimes = unsigned();
  readonly rowStyle = signed();
  readonly rowCellStyle = signed();
  readonly rowHidden = small();
  /** The first cell of each row; the next row's first is its end. */
  readonly rowCells = unsigned();

  /** The row element that holds this row, or -1. */
  rowIndex(r: number): number {
    let a = 0, b = this.rowFirst.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (this.rowFirst.list[m]! + this.rowTimes.list[m]! <= r) a = m + 1;
      else b = m;
    }
    return a < this.rowFirst.length && this.rowFirst.list[a]! <= r ? a : -1;
  }

  column(c: number): Column | undefined {
    return this.columns.find((x) => x.first <= c && c < x.first + x.count);
  }
}

/** Text of paragraphs with the white space rules of the standard. */
class CellText {
  out = "";
  started = false;
  private space = true;

  paragraph(): void {
    if (this.started) {
      if (this.space && this.out.endsWith(" ")) this.out = this.out.slice(0, -1);
      this.out += "\n";
    }
    this.started = this.space = true;
  }

  add(s: string): void {
    if (!this.started) return;
    if (/[ \n\t\r]/.test(s)) {
      s = s.replace(/[ \n\t\r]+/g, " ");
      if (this.space && s.startsWith(" ")) s = s.slice(1);
    }
    if (s === "") return;
    this.out += s;
    this.space = s.endsWith(" ");
  }

  element(s: XmlScanner): void {
    if (s.named("text:s")) {
      const n = Number(s.get("text:c") ?? "1");
      this.out += " ".repeat(n >= 0 ? Math.min(10_000, Math.floor(n)) : 1);
      this.space = false;
    } else if (s.named("text:tab")) {
      this.out += "\t";
      this.space = false;
    } else if (s.named("text:line-break")) {
      this.out += "\n";
      this.space = true;
    }
  }
}

export interface Look {
  css: string;
  /** The text may run over empty cells beside it. */
  overflows: boolean;
  aligned: boolean;
}

export interface CsvOptions {
  separator: string;
  /** The stored values, not the rounded ones on the screen: 1234.5678 and 2026-12-24. */
  exact: boolean;
}

export class Workbook {
  readonly sheets: Sheet[] = [];
  readonly styles: Styles;
  readonly bytes: Uint8Array;
  // One entry for each cell element, which can stand for many cells.
  private readonly cellColumn = unsigned(1024);
  private readonly cellTimes = unsigned(1024);
  private readonly cellStyle = signed(1024);
  private readonly cellFlags = small(1024);
  private readonly cellAt = unsigned(1024);
  private readonly names = new Interner();

  constructor(readonly pack: OdfPackage, reader = "en-US") {
    const b = pack.part("content.xml");
    if (!b || b.length === 0) throw new OdfError("damaged");
    this.bytes = b;
    // Only what stands before the body: the body of a big sheet must not become a tree.
    const s = new XmlScanner(b);
    let body = b.length;
    for (let t = s.next(); t !== T_END; t = s.next()) if (t === T_OPEN && s.named("office:body")) { body = s.start; break; }
    const top = (n: Node | undefined) => n?.children.find((c) => c.name !== "");
    const head = top(parseXml(b, 0, body).root);
    const shared = pack.isFlat ? head : top(sharedStyles(pack));
    this.styles = new Styles(head, shared, reader);
    if (head?.child("office:automatic-styles")?.children.some((n) => n.get("style:family") === "table-cell" && n.child("style:map"))) addNote(pack.notes, "rules");
    this.parse(body);
    this.guessLanguage();
  }

  /** Every sheet that is meant to be read. */
  get shown(): Sheet[] {
    return this.sheets.filter((t) => !t.external);
  }

  private parse(from: number): void {
    const s = new XmlScanner(this.bytes, from);
    const { notes } = this.pack;
    let t: Sheet | null = null;
    let nextRow = 0, nextColumn = 0, hiddenGroups = 0;
    let groups: boolean[] = [];
    const id = () => this.names.id(s, s.vFrom, s.vTo);
    const close = () => {
      if (t) {
        t.rowCells.push(this.cellAt.length);
        // A value that repeats over a whole row or column is a producer's mistake, not content.
        t.columnCount = Math.min(t.columnCount, MAX_COLUMNS);
        this.sheets.push(t);
      }
      t = null;
    };
    for (;;) {
      const k = s.next();
      if (k === T_END) break;
      if (k === T_CLOSE) {
        if (s.named("table:table")) close();
        else if (s.named("table:table-row-group") || s.named("table:table-column-group")) { if (groups.pop()) hiddenGroups--; }
        continue;
      }
      if (k !== T_OPEN) continue;
      if (t && s.named("table:table-row")) {
        if (this.cellAt.length > LIMITS.cells) {
          addNote(notes, "sheet-too-much");
          close();
          return;
        }
        const row = nextRow;
        let times = 1, style = -1, cellStyle = -1, hidden = hiddenGroups > 0;
        s.rewind();
        while (s.attribute()) {
          if (s.is("table:number-rows-repeated")) times = Math.max(1, s.integer());
          else if (s.is("table:style-name")) style = id();
          else if (s.is("table:default-cell-style-name")) cellStyle = id();
          else if (s.is("table:visibility")) hidden ||= !s.valueIs("visible");
        }
        times = Math.min(times, MAX_ROWS - nextRow);
        if (times <= 0) { s.skip(); continue; }
        nextRow += times;
        t.rowFirst.push(row);
        t.rowTimes.push(times);
        t.rowStyle.push(style);
        t.rowCellStyle.push(cellStyle);
        t.rowHidden.push(hidden ? 1 : 0);
        t.rowCells.push(this.cellAt.length);
        const used = s.empty ? 0 : this.parseRow(s, t, row);
        if (used > 0) {
          t.rowCount = nextRow;
          t.columnCount = Math.max(t.columnCount, used);
        }
      } else if (s.named("table:table")) {
        if (t) { s.skip(); continue; }
        t = new Sheet();
        s.rewind();
        while (s.attribute()) {
          if (s.is("table:name")) t.name = s.value();
          else if (s.is("table:style-name")) t.style = id();
        }
        // Copies of cells of other files, kept by Excel and LibreOffice for formulas. Nobody means to read them.
        if (t.name.startsWith("'file:") || t.name.includes("'#")) t.hidden = t.external = true;
        if (t.style >= 0 && this.styles.properties(CONTENT, "table", this.names.strings[t.style]!, false).table?.["table:display"] === "false") t.hidden = true;
        nextRow = nextColumn = hiddenGroups = 0;
        groups = [];
        if (s.empty) close();
      } else if (s.named("table:tracked-changes") || s.named("table:content-validations") || s.named("office:forms")) s.skip();
      else if (!t) continue;
      else if (s.named("table:table-column")) {
        const c: Column = { first: nextColumn, count: 1, style: -1, cellStyle: -1, hidden: hiddenGroups > 0 };
        s.rewind();
        while (s.attribute()) {
          if (s.is("table:number-columns-repeated")) c.count = Math.max(1, s.integer());
          else if (s.is("table:style-name")) c.style = id();
          else if (s.is("table:default-cell-style-name")) c.cellStyle = id();
          else if (s.is("table:visibility")) c.hidden ||= !s.valueIs("visible");
        }
        nextColumn = Math.min(1 << 30, nextColumn + c.count);
        if (c.first < MAX_COLUMNS && t.columns.length < MAX_COLUMNS) t.columns.push(c);
      } else if (s.named("table:table-row-group") || s.named("table:table-column-group")) {
        if (s.empty) continue;
        const h = s.get("table:display") === "false";
        groups.push(h);
        if (h) hiddenGroups++;
      } else if (s.named("table:shapes")) this.parseShapes(s, t);
      else if (s.named("calcext:conditional-formats")) {
        addNote(notes, "rules");
        s.skip();
      }
    }
    close();
  }

  private parseShapes(s: XmlScanner, t: Sheet): void {
    if (s.empty) return;
    for (let depth = 1; depth > 0;) {
      const k = s.next();
      if (k === T_END) return;
      if (k === T_CLOSE) depth--;
      if (k !== T_OPEN) continue;
      if (depth === 1 && t.drawings.length < MAX_LISTED) t.drawings.push({ at: s.start, cell: null });
      if (!s.empty) depth++;
    }
  }

  /** Reads the cells of a row up to its end. Returns the number of columns up to the last full one. */
  private parseRow(s: XmlScanner, t: Sheet, row: number): number {
    let column = 0, used = 0;
    for (;;) {
      const k = s.next();
      if (k === T_END) return used;
      if (k === T_CLOSE) {
        if (s.named("table:table-row")) return used;
        continue;
      }
      if (k !== T_OPEN) continue;
      const covered = s.named("table:covered-table-cell");
      if (!covered && !s.named("table:table-cell")) { s.skip(); continue; }
      const at = s.start;
      let times = 1, style = -1, flags = covered ? COVERED : 0, rows = 1, columns = 1;
      s.rewind();
      while (s.attribute()) {
        if (s.is("table:style-name")) style = this.names.id(s, s.vFrom, s.vTo);
        else if (s.is("office:value-type") || s.is("table:value-type") || s.is("table:formula")) flags |= FULL;
        else if (s.is("table:number-columns-repeated")) times = Math.min(MAX_COLUMNS * 4, Math.max(1, s.integer()));
        else if (s.is("table:number-columns-spanned")) columns = Math.max(1, s.integer());
        else if (s.is("table:number-rows-spanned")) rows = Math.max(1, s.integer());
      }
      if (rows > 1 || columns > 1) {
        flags |= SPANS;
        if (t.merges.length < MAX_LISTED && column < MAX_COLUMNS) t.merges.push({ row, column, rows: Math.min(rows, MAX_ROWS), columns: Math.min(columns, MAX_COLUMNS) });
      }
      if (!s.empty) {
        for (let depth = 1; depth > 0;) {
          const c = s.next();
          if (c === T_CLOSE) depth--;
          else if (c === T_END) break;
          else if (c === T_OPEN) {
            if (depth === 1) {
              flags |= MORE;
              if (s.named("text:p")) { if (!s.empty) flags |= FULL; }
              else if (this.bytes[s.nameFrom] === 100 && t.drawings.length < MAX_LISTED) t.drawings.push({ at: s.start, cell: { row, column } }); // draw:, dr3d:
            }
            if (!s.empty) depth++;
          }
        }
      }
      if (column >= MAX_COLUMNS * 4) continue;
      this.cellColumn.push(column);
      this.cellTimes.push(times);
      this.cellStyle.push(style);
      this.cellFlags.push(flags);
      this.cellAt.push(at);
      column += times;
      if (flags & FULL) used = column;
    }
  }

  /** Excel does not write the language, and some files name a wrong one. The numbers stored as text show the separators. */
  private guessLanguage(): void {
    let comma = 0, dot = 0, seen = 0;
    let group = " ";
    search: for (const t of this.sheets) for (let i = t.rowFirst.length > 0 ? t.rowCells.list[0]! : 0, end = t.rowCells.list[t.rowFirst.length] ?? 0; i < end; i++) {
      if (!(this.cellFlags.list[i]! & FULL)) continue;
      if (seen > 3000 || comma + dot > 60) break search;
      const v = this.decode(i);
      if (v.kind === "text" || v.kind === "empty" || v.kind === "date" || v.kind === "time" || (Number.isInteger(v.number) && Math.abs(v.number) < 1000)) continue;
      seen++;
      const s = v.text.replace(/[^\d.,'’   ]/g, "").trim();
      const m = /[^\d](\d*)$/.exec(s);
      if (!m) continue;
      const c = s[m.index]!;
      // "1.234" says nothing by itself; compare with the value.
      const whole = Math.abs(v.kind === "percentage" ? v.number * 100 : v.number);
      if (m[1]!.length === 3 && whole >= 1000 && s.replace(/\D/g, "").length === whole.toFixed(0).length) {
        group = c;
        if (c === ",") dot++;
        else comma++;
      } else if (c === ",") {
        comma++;
        group = /[^\d,]/.exec(s)?.[0] ?? group;
      } else if (c === ".") dot++;
    }
    if (comma + dot === 0) return;
    const sign = comma > dot ? "," : ".";
    if (this.styles.locale.decimal === sign) return;
    this.styles.locale = sign === "." ? Locale.of("en", "US") : group === "." ? Locale.of("de", "DE") : Locale.of("fr", "FR");
  }

  // Reading cells

  /** The cell element at this column of a row element, or -1. */
  private cellIndex(t: Sheet, rowIndex: number, column: number): number {
    let a = t.rowCells.list[rowIndex]!, b = t.rowCells.list[rowIndex + 1]!;
    const end = b;
    while (a < b) {
      const m = (a + b) >> 1;
      if (this.cellColumn.list[m]! + this.cellTimes.list[m]! <= column) a = m + 1;
      else b = m;
    }
    return a < end && this.cellColumn.list[a]! <= column ? a : -1;
  }

  private styleName(t: Sheet, rowIndex: number, cell: number, column: number): string {
    let n = cell >= 0 ? this.cellStyle.list[cell]! : -1;
    if (n < 0 && rowIndex >= 0) n = t.rowCellStyle.list[rowIndex]!;
    if (n < 0) n = t.column(column)?.cellStyle ?? -1;
    return n < 0 ? "Default" : this.names.strings[n]!;
  }

  value(t: Sheet, row: number, column: number): CellValue {
    const r = t.rowIndex(row);
    const c = r < 0 ? -1 : this.cellIndex(t, r, column);
    return c < 0 ? { ...EMPTY } : this.valueOf(t, r, c);
  }

  private valueOf(t: Sheet, r: number, c: number): CellValue {
    const v = this.decode(c);
    if (v.text === "" && v.kind !== "empty" && v.kind !== "text") v.text = this.formatted(v, this.styleName(t, r, c, this.cellColumn.list[c]!));
    return v;
  }

  private decode(c: number): CellValue {
    const v: CellValue = { ...EMPTY };
    if (!(this.cellFlags.list[c]! & (FULL | MORE))) return v;
    const s = new XmlScanner(this.bytes, this.cellAt.list[c]!);
    if (s.next() !== T_OPEN) return v;
    let raw: string | null = null;
    let string: string | null = null;
    s.rewind();
    while (s.attribute()) {
      if (s.is("office:value-type") || s.is("table:value-type")) v.kind = KIND[s.value()] ?? "empty";
      else if (s.is("office:value") || s.is("office:date-value") || s.is("office:time-value") || s.is("office:boolean-value") || s.is("table:value")) raw = s.value();
      else if (s.is("office:string-value")) string = s.value();
      else if (s.is("table:formula")) v.formula = s.value();
      else if (s.is("table:number-columns-spanned")) v.columnSpan = Math.max(1, s.integer());
      else if (s.is("table:number-rows-spanned")) v.rowSpan = Math.max(1, s.integer());
    }
    if (raw !== null) {
      if (v.kind === "date" || v.kind === "time") {
        const d = v.kind === "date" ? serialOf(raw) : durationOf(raw);
        if (d === null) {
          v.kind = "text";
          string = raw;
        } else v.number = d;
      } else if (v.kind === "boolean") v.number = raw === "true" || raw === "1" ? 1 : 0;
      else if (v.kind !== "text" && v.kind !== "empty") v.number = decimal(raw) ?? 0;
    }
    if (!s.empty) {
      const o = new CellText(), note = new CellText();
      // `comment` and `drawing` hold the depth of the element whose text does not belong to the cell.
      for (let depth = 1, comment = 0, drawing = 0; depth > 0;) {
        const k = s.next();
        if (k === T_END) break;
        if (k === T_CLOSE) {
          if (comment === depth) comment = 0;
          if (drawing === depth) drawing = 0;
          depth--;
        } else if (k === T_OPEN) {
          if (!s.empty) depth++;
          if (comment === 0 && s.named("office:annotation")) {
            if (!s.empty) comment = depth;
          } else if (comment > 0) {
            if (s.named("text:p") && !s.empty) note.paragraph();
            else note.element(s);
          } else if (drawing === 0 && this.bytes[s.nameFrom] === 100 && depth === (s.empty ? 1 : 2)) {
            if (!s.empty) drawing = depth;
          } else if (drawing === 0) {
            if (s.named("text:p")) o.paragraph();
            else if (s.named("text:a")) v.link ??= s.get("xlink:href");
            else o.element(s);
          }
        } else if ((k === T_TEXT || k === T_CDATA) && drawing === 0 && depth >= 2) (comment > 0 ? note : o).add(s.string(s.from, s.to, k === T_CDATA));
      }
      v.text = o.out;
      if (note.started) v.comment = note.out;
    }
    if (v.text !== "" && v.kind === "empty") v.kind = "text";
    if (v.text === "" && string !== null && (v.kind === "text" || s.empty)) {
      v.text = string;
      v.kind = "text";
    }
    // Some programs store a formula for a number without its result. A 0 would be a lie, so the formula itself is shown.
    if (v.text === "" && raw === null && v.formula !== null && v.kind !== "text" && v.kind !== "empty") {
      v.text = shownFormula(v.formula);
      v.kind = "text";
    }
    return v;
  }

  /** The value in the format of its cell style. */
  formatted(v: CellValue, style: string): string {
    const name = this.styles.inherited(CONTENT, "table-cell", style, (s) => s.node.get("style:data-style-name"));
    const f = name === undefined ? null : this.styles.number(CONTENT, name);
    const l = this.styles.locale;
    if (v.kind === "boolean" && f?.kind !== "boolean") return v.number !== 0 ? l.yes : l.no;
    if (f && !(v.kind === "number" && f.kind === "text" && f.parts.length === 0)) return f.text(v.number, l, (n) => this.styles.number(CONTENT, n));
    switch (v.kind) {
      case "percentage": return `${fixed(v.number * 100, 2).replace(".", l.decimal)}%`;
      case "date": case "time": return exactText(v, false);
      case "empty": case "text": return v.text;
      default: return general(v.number).replace(".", l.decimal);
    }
  }

  /** How often our own formatting gives the text that the producer stored. For tests. */
  checkFormats(different: (place: string, ours: string, stored: string) => void): { cells: number; same: number } {
    let cells = 0, same = 0;
    const plain = (s: string) => s.replace(/ /g, " ");
    for (const t of this.shown) for (let r = 0; r < t.rowFirst.length && t.rowFirst.list[r]! < t.rowCount; r++) {
      for (let c = t.rowCells.list[r]!; c < t.rowCells.list[r + 1]!; c++) {
        if (!(this.cellFlags.list[c]! & FULL)) continue;
        const v = this.decode(c);
        if (v.kind === "empty" || v.kind === "text" || v.text === "") continue;
        cells++;
        const f = this.formatted(v, this.styleName(t, r, c, this.cellColumn.list[c]!));
        if (plain(f) === plain(v.text)) same++;
        else different(`${t.name}!${columnLetters(this.cellColumn.list[c]!)}${t.rowFirst.list[r]! + 1}`, f, v.text);
      }
    }
    return { cells, same };
  }

  // Looks

  private readonly looks = new Map<string, Look>();

  look(name: string): Look {
    let l = this.looks.get(name);
    if (!l) {
      const p = this.styles.properties(CONTENT, "table-cell", name, true);
      const text = p.text ?? NO_VALUES, cell = p["table-cell"] ?? NO_VALUES;
      const align = cell["style:text-align-source"] === "value-type" ? "" : textAlign(p.paragraph?.["fo:text-align"]);
      const wraps = cell["fo:wrap-option"] === "wrap";
      const back = color(cell["fo:background-color"]);
      const font = this.styles.textCss({ ...text, "fo:background-color": undefined });
      l = {
        css: font + (isDark(back) && !/(^|;)color:/.test(font) ? "color:#ffffff;" : "") + cellCss(back === "transparent" ? { ...cell, "fo:background-color": undefined } : cell) + align + (wraps ? "white-space:pre-wrap;" : ""),
        overflows: !wraps, aligned: align !== "",
      };
      this.looks.set(name, l);
    }
    return l;
  }

  /** Width of each column in points and whether it is hidden. */
  columnWidths(t: Sheet): { width: number; hidden: boolean }[] {
    const out: { width: number; hidden: boolean }[] = [];
    for (const c of t.columns) {
      const p = c.style < 0 ? undefined : this.styles.properties(CONTENT, "table-column", this.names.strings[c.style]!, true)["table-column"];
      const width = Math.min(3000, Math.max(0, points(p?.["style:column-width"]) ?? 64));
      for (let i = 0; i < c.count && out.length < t.columnCount; i++) out.push({ width, hidden: c.hidden });
    }
    while (out.length < t.columnCount) out.push({ width: 64, hidden: false });
    return out;
  }

  /** Rows of the same height, one run after the other. */
  rowRuns(t: Sheet): { times: number; height: number; hidden: boolean }[] {
    const heights = new Map<number, number>();
    const out: { times: number; height: number; hidden: boolean }[] = [];
    for (let r = 0; r < t.rowFirst.length && t.rowFirst.list[r]! < t.rowCount; r++) {
      const style = t.rowStyle.list[r]!;
      let height = heights.get(style);
      if (height === undefined) {
        const p = style < 0 ? undefined : this.styles.properties(CONTENT, "table-row", this.names.strings[style]!, true)["table-row"];
        height = Math.min(2000, Math.max(0, points(p?.["style:row-height"]) ?? 12.8));
        heights.set(style, height);
      }
      const hidden = t.rowHidden.list[r] === 1;
      const times = Math.min(t.rowTimes.list[r]!, t.rowCount - t.rowFirst.list[r]!);
      const last = out[out.length - 1];
      if (last && last.height === height && last.hidden === hidden) last.times += times;
      else out.push({ times, height, hidden });
    }
    return out;
  }

  // Many cells

  /** Calls `body` for every cell element that touches this part of the sheet, whether it holds something or not. */
  private touching(t: Sheet, row: number, from: number, to: number, body: (r: number, c: number, first: number, last: number) => void): void {
    const r = t.rowIndex(row);
    if (r < 0) return;
    const end = t.rowCells.list[r + 1]!;
    let c = this.cellIndex(t, r, from);
    if (c < 0) return;
    for (; c < end && this.cellColumn.list[c]! < to; c++) {
      const first = this.cellColumn.list[c]!;
      body(r, c, Math.max(from, first), Math.min(to, first + this.cellTimes.list[c]!));
    }
  }

  /** The cells of a part of a sheet. Cells without content are given only when they have a look of their own. */
  window(t: Sheet, rowFrom: number, rowTo: number, columnFrom: number, columnTo: number): ShownCell[] {
    const out: ShownCell[] = [];
    const add = (row: number, column: number, r: number, c: number, v: CellValue) => {
      const style = this.styleName(t, r, c, column);
      if (v.kind === "empty" && v.comment === null && v.formula === null && !/background|border/.test(this.look(style).css)) return;
      out.push({ row, column, style, value: v });
    };
    // A merged area that begins outside is shown from its first cell on.
    for (const m of t.merges) {
      if (m.row >= rowTo || m.row + m.rows <= rowFrom || m.column >= columnTo || m.column + m.columns <= columnFrom || (m.row >= rowFrom && m.column >= columnFrom)) continue;
      const r = t.rowIndex(m.row), c = r < 0 ? -1 : this.cellIndex(t, r, m.column);
      if (c >= 0) add(m.row, m.column, r, c, this.valueOf(t, r, c));
    }
    for (let row = Math.max(0, rowFrom); row < Math.min(rowTo, t.rowCount); row++) {
      this.touching(t, row, Math.max(0, columnFrom), Math.min(columnTo, t.columnCount), (r, c, first, last) => {
        if (this.cellFlags.list[c]! & COVERED) return;
        const v = this.valueOf(t, r, c);
        for (let i = first; i < last; i++) add(row, i, r, c, v);
      });
    }
    return out;
  }

  /**
   * Calls `body` with row, column and value of every cell that holds something, repeated ones included.
   * A damaged file can claim that a value repeats over billions of cells; twenty million repeats are the
   * end of it. Returns false when that happened.
   */
  *each(t: Sheet, from = 0, to = t.rowCount): Generator<[row: number, column: number, value: CellValue], boolean> {
    let budget = 20_000_000;
    for (let r = Math.max(0, t.rowIndex(from)); r < t.rowFirst.length && t.rowFirst.list[r]! < Math.min(to, t.rowCount); r++) {
      const full: [number, number, CellValue][] = [];
      let weight = 0;
      for (let c = t.rowCells.list[r]!; c < t.rowCells.list[r + 1]!; c++) {
        if (!(this.cellFlags.list[c]! & FULL)) continue;
        const v = this.valueOf(t, r, c);
        full.push([this.cellColumn.list[c]!, this.cellTimes.list[c]!, v]);
        weight += 1 + v.text.length / 16;
      }
      if (full.length === 0) continue;
      const first = t.rowFirst.list[r]!;
      for (let row = Math.max(first, from), end = Math.min(to, first + t.rowTimes.list[r]!); row < end; row++) {
        if (row > first) budget -= weight;
        for (const [column, times, v] of full) {
          budget -= (times - 1) * (1 + v.text.length / 16);
          if (budget < 0) return false;
          for (let k = 0, n = Math.min(times, MAX_COLUMNS - column); k < n; k++) yield [row, column + k, v];
        }
      }
    }
    return true;
  }

  /** The sheet as CSV, in pieces that `keep` may put away. */
  csv<T>(t: Sheet, o: CsvOptions, keep: (piece: string) => T): { parts: T[]; complete: boolean } {
    const parts: T[] = [];
    let out = "";
    let row = 0, column = 0, gaps = 0;
    const cells = this.each(t);
    for (;;) {
      const next = cells.next();
      if (next.done) {
        parts.push(keep(`${out}\r\n`));
        return { parts, complete: next.value };
      }
      const [r, c, v] = next.value;
      gaps += (r - row) + (row < r ? c : c - column);
      if (gaps > 200_000_000) { // one value far to the right in a million rows: a damaged file
        parts.push(keep(`${out}\r\n`));
        return { parts, complete: false };
      }
      if (row < r) {
        out += "\r\n".repeat(r - row);
        row = r;
        column = 0;
      }
      if (column < c) {
        out += o.separator.repeat(c - column);
        column = c;
      }
      out += csvField(o.exact ? exactText(v, true) : v.text, o.separator);
      if (out.length > 4_000_000) {
        parts.push(keep(out));
        out = "";
      }
    }
  }

  /** A part of a sheet as tab-separated text, for the clipboard. */
  copy(t: Sheet, rowFrom: number, rowTo: number, columnFrom: number, columnTo: number): { text: string; complete: boolean } {
    const last = Math.min(rowTo, t.rowCount);
    let out = "";
    for (let row = rowFrom; row < last; row++) {
      const line = new Array<string>(Math.max(0, Math.min(columnTo, t.columnCount) - columnFrom)).fill("");
      this.touching(t, row, columnFrom, columnFrom + line.length, (r, c, first, end) => {
        if (!(this.cellFlags.list[c]! & FULL)) return;
        const s = csvField(this.valueOf(t, r, c).text, "\t");
        for (let i = first; i < end; i++) line[i - columnFrom] = s;
      });
      out += (row > rowFrom ? "\r\n" : "") + line.join("\t");
      if (out.length > 100_000_000) return { text: out, complete: row + 1 === last };
    }
    return { text: out, complete: true };
  }

  /** The XML of a drawing as a tree. */
  drawing(d: Drawing): Node | undefined {
    const s = new XmlScanner(this.bytes, d.at);
    if (s.next() !== T_OPEN) return undefined;
    s.skip();
    return parseXml(this.bytes, d.at, s.end, 200_000).root.children[0];
  }
}

export interface ShownCell {
  row: number;
  column: number;
  style: string;
  value: CellValue;
}

export function sharedStyles(pack: OdfPackage): Node | undefined {
  const b = pack.part("styles.xml");
  if (!b) return undefined;
  const t = parseXml(b);
  if (t.cut) addNote(pack.notes, "part-damaged", { name: "styles.xml" });
  return t.root;
}

/** A formula as people know it: "of:=SUM([.A1:.B2])" is =SUM(A1:B2). */
export function shownFormula(f: string): string {
  return f.replace(/^[a-z][a-z0-9-]*:(?==|\{)/i, "").replace(/"[^"]*"|\[([^\]]*)\]/g, (all, ref?: string) =>
    ref === undefined ? all : ref.replace(/(^|:)\./g, "$1").replace(/^\$?('(?:[^']|'')*'|[^'.:]+)\.(.*)$/, "$1.$2"));
}

function csvField(s: string, separator: string): string {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 34 || c === 10 || c === 13 || c === separator.charCodeAt(0)) return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** The stored value: numbers with a point, dates and times as ISO 8601 writes them. */
export function exactText(v: CellValue, always: boolean): string {
  switch (v.kind) {
    case "number": case "percentage": case "currency": return String(v.number);
    case "boolean": return v.number !== 0 ? "TRUE" : "FALSE";
    case "date": {
      const total = Math.round(v.number * 86_400_000);
      const day = Math.floor(total / 86_400_000), ms = total - day * 86_400_000;
      const [y, m, d] = civilDate(day - 25569);
      const two = (n: number) => String(n).padStart(2, "0");
      const date = `${y < 0 ? "-" : ""}${String(Math.abs(y)).padStart(4, "0")}-${two(m)}-${two(d)}`;
      return ms === 0 ? date : `${date}${always ? "T" : " "}${clock(ms)}`;
    }
    case "time": return `${v.number < 0 ? "-" : ""}${clock(Math.round(Math.abs(v.number) * 86_400_000))}`;
    default: return v.text;
  }
}

function clock(ms: number): string {
  const s = Math.floor(ms / 1000), rest = ms % 1000;
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, "0")).join(":") + (rest > 0 ? `.${String(rest).padStart(3, "0")}` : "");
}

/** 0 is A, 26 is AA. */
export function columnLetters(c: number): string {
  let s = "";
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
