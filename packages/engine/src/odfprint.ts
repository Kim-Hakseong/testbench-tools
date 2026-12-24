// A sheet as one web page without scripts, for printing. Pure TS, no DOM.

import { general } from "./odfnumber";
import type { Sheet, ShownCell, Workbook } from "./odfsheet";
import { escapeHtml } from "./odfxml";

export interface PrintedSheet {
  html: string;
  /** Rows on the page. Fewer than the sheet has when there are too many cells for one print. */
  rows: number;
}

const MOST_TEXT = 20_000_000;

export function sheetPage(w: Workbook, t: Sheet, most = 60_000): PrintedSheet {
  const widths = w.columnWidths(t);
  const shown = widths.map((c, i) => (c.hidden || c.width === 0 ? -1 : i)).filter((i) => i >= 0);
  const heights: [number, number][] = []; // row, height
  const rows = Math.min(t.rowCount, Math.max(50, Math.floor(most / Math.max(1, shown.length))));
  let at = 0;
  for (const r of w.rowRuns(t)) {
    for (let i = 0; i < r.times && at < rows; i++, at++) if (!r.hidden) heights.push([at, r.height]);
    if (at >= rows) break;
  }
  const visible = new Set(heights.map(([r]) => r));
  const classes = new Map<string, number>();
  const cells = new Map<number, Map<number, ShownCell>>();
  const taken = new Set<string>();
  for (const c of w.window(t, 0, rows, 0, t.columnCount)) {
    let row = cells.get(c.row);
    if (!row) cells.set(c.row, (row = new Map()));
    row.set(c.column, c);
  }
  let body = "";
  let done = 0;
  for (const [r, h] of heights) {
    if (body.length > MOST_TEXT) break;
    done = r + 1;
    body += `<tr style="height:${general(h, 2)}pt">`;
    const row = cells.get(r);
    for (const c of shown) {
      if (body.length > MOST_TEXT) break;
      if (taken.has(`${r},${c}`)) continue;
      const cell = row?.get(c);
      if (!cell) {
        body += "<td></td>";
        continue;
      }
      const v = cell.value;
      let k = classes.get(cell.style);
      if (k === undefined) classes.set(cell.style, (k = classes.size));
      // A merged area counts only the rows and columns that are printed.
      let across = 1, down = 1;
      for (let i = c + 1; i < Math.min(c + v.columnSpan, t.columnCount); i++) if (!widths[i]!.hidden && widths[i]!.width > 0) across++;
      for (let i = r + 1; i < Math.min(r + v.rowSpan, rows); i++) if (visible.has(i)) down++;
      if (across > 1 || down > 1) for (let y = r; y < Math.min(r + v.rowSpan, rows); y++) for (let x = c; x < Math.min(c + v.columnSpan, t.columnCount); x++) taken.add(`${y},${x}`);
      const number = v.kind !== "text" && v.kind !== "empty";
      body += `<td class="s${k}${number ? " n" : ""}"${across > 1 ? ` colspan="${across}"` : ""}${down > 1 ? ` rowspan="${down}"` : ""}>${escapeHtml(v.text.slice(0, 100_000))}</td>`;
    }
    body += "</tr>";
  }
  const total = shown.reduce((s, i) => s + widths[i]!.width, 0);
  let css = "*{box-sizing:border-box}html{background:#fff;color:#000}body{margin:0;font:10pt Arial,'Liberation Sans',sans-serif}table{border-collapse:collapse;table-layout:fixed}td{padding:0 2pt;vertical-align:bottom;overflow:hidden;white-space:pre;border:.5pt solid #ddd}.n{text-align:right}tr{break-inside:avoid}";
  for (const [name, k] of classes) css += `.s${k}{${w.look(name).css}}`;
  css += `@page{size:A4 ${total > 520 ? "landscape" : "portrait"};margin:12mm}`;
  return {
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';base-uri 'none';form-action 'none'"><title>${escapeHtml(t.name.slice(0, 200))}</title><style>${css}</style></head><body><table style="width:${general(total, 2)}pt"><colgroup>${shown.map((i) => `<col style="width:${general(widths[i]!.width, 2)}pt">`).join("")}</colgroup><tbody>${body}</tbody></table></body></html>`,
    rows: heights.length > 0 && done <= heights[heights.length - 1]![0] ? done : rows,
  };
}
