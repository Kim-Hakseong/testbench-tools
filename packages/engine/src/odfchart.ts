// Bar, line, area and pie charts of an OpenDocument file, drawn from the numbers
// stored in the chart itself. Enough to read them; used only when the file holds
// no picture of the chart that a browser can show. Pure TS, no DOM.

import { decimal, general } from "./odfnumber";
import { color, CONTENT, Styles } from "./odfstyles";
import { escapeHtml, type Node } from "./odfxml";

const PALETTE = ["#004586", "#ff420e", "#ffd320", "#579d1c", "#7e0021", "#83caff", "#314004", "#aecf00", "#4b1f6f", "#ff950e", "#c5000b", "#0084d1"];
const n = (v: number): string => general(v, 1);

/** An svg element, or null when the chart holds no numbers. */
export function chartSvg(chart: Node, document: Node, reader: string): string | null {
  const area = chart.child("chart:plot-area"), table = chart.child("table:table");
  if (!area || !table) return null;
  const rows: { text: string; value: number | null }[][] = [];
  const walk = (at: Node, depth: number) => {
    if (depth >= 5) return;
    for (const c of at.children) {
      if (c.name === "table:table-row") rows.push(c.children.filter((e) => e.name.endsWith("table-cell")).map((e) => ({ text: e.child("text:p")?.allWords ?? "", value: decimal(e.get("office:value")) })));
      else if (c.name.startsWith("table:table-")) walk(c, depth + 1);
    }
  };
  walk(table, 0);
  if (rows.length < 2 || rows.length > 2000) return null;
  const names = rows[0]!.slice(1).map((c) => c.text), body = rows.slice(1), labels = body.map((r) => r[0]?.text ?? "");
  const series = names.slice(0, 12).map((_, i) => body.map((r) => r[i + 1]?.value ?? null));
  let top = -Infinity, low = Infinity;
  for (const s of series) for (const v of s) if (v !== null) { top = Math.max(top, v); low = Math.min(low, v); }
  if (top === -Infinity) return null;
  const auto = new Styles(document, undefined, reader);
  const colors = area.all("chart:series").slice(0, 12).map((s, i) => {
    const name = s.get("chart:style-name");
    return (name !== undefined && color(auto.properties(CONTENT, "chart", name, false).graphic?.["draw:fill-color"])) || PALETTE[i % 12]!;
  });
  const paint = (i: number) => colors[i] ?? PALETTE[i % 12]!;
  const kind = chart.get("chart:class") ?? "";
  const w = 480, h = 280;
  let o = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 ${h + 60}" style="width:100%;font:11px sans-serif;background:#fff"><text x="240" y="14" text-anchor="middle" font-size="13" fill="#000">${escapeHtml((chart.child("chart:title")?.allWords ?? "").slice(0, 200))}</text>`;

  if (/(circle|ring)$/.test(kind) && series[0]) {
    const s = series[0];
    const total = s.reduce<number>((a, v) => a + Math.max(0, v ?? 0), 0);
    if (total <= 0) return null;
    let a = -Math.PI / 2;
    s.slice(0, 24).forEach((v, i) => {
      const b = a + (Math.max(0, v ?? 0) / total) * 2 * Math.PI;
      const at = (x: number) => `${n(150 + 115 * Math.cos(x))} ${n(155 + 115 * Math.sin(x))}`;
      o += b - a > 6.283
        ? `<circle cx="150" cy="155" r="115" fill="${PALETTE[i % 12]}"/>`
        : `<path d="M150 155L${at(a)}A115 115 0 ${b - a > Math.PI ? 1 : 0} 1 ${at(b)}Z" fill="${PALETTE[i % 12]}"/>`;
      a = b;
      if (i < 16) o += `<rect x="290" y="${40 + i * 16}" width="9" height="9" fill="${PALETTE[i % 12]}"/><text x="304" y="${49 + i * 16}" fill="#000">${escapeHtml((labels[i] ?? "").slice(0, 24))} ${n(((v ?? 0) / total) * 100)}%</text>`;
    });
    return `${o}</svg>`;
  }

  const base = Math.min(0, low), span = Math.max(1e-12, Math.max(0, top) - base), left = 52, bottom = h - 10;
  const y = (v: number) => bottom - ((v - base) / span) * (h - 40);
  for (let i = 0; i <= 4; i++) {
    const v = base + (span * i) / 4;
    o += `<path d="M${left} ${n(y(v))}H${w}" stroke="#ddd"/><text x="${left - 4}" y="${n(y(v) + 4)}" text-anchor="end" fill="#000">${general(v, span < 5 ? 2 : 0)}</text>`;
  }
  const step = (w - left) / Math.max(1, labels.length);
  series.forEach((s, i) => {
    if (kind.endsWith("bar")) {
      const b = (step * 0.8) / series.length;
      s.forEach((v, k) => {
        if (v !== null) o += `<rect x="${n(left + step * (k + 0.1) + b * i)}" y="${n(Math.min(y(v), y(0)))}" width="${n(Math.max(0.5, b))}" height="${n(Math.abs(y(v) - y(0)))}" fill="${paint(i)}"/>`;
      });
    } else {
      o += `<polyline fill="none" stroke="${paint(i)}" stroke-width="2" points="${s.map((v, k) => (v === null ? "" : `${n(left + step * (k + 0.5))},${n(y(v))}`)).filter((p) => p !== "").join(" ")}"/>`;
    }
    if (series.length > 1 && i < 6) o += `<rect x="${left + i * 70}" y="${h + 22}" width="9" height="9" fill="${paint(i)}"/><text x="${left + 12 + i * 70}" y="${h + 31}" fill="#000">${escapeHtml(names[i]!.slice(0, 10))}</text>`;
  });
  const every = Math.max(1, Math.floor(labels.length / 8));
  for (let k = 0; k < labels.length; k += every) o += `<text x="${n(left + step * (k + 0.5))}" y="${h + 6}" text-anchor="middle" fill="#000">${escapeHtml(labels[k]!.slice(0, Math.floor((step * every) / 6) + 1))}</text>`;
  return `${o}</svg>`;
}
