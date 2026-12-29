// Draws A4 pages as SVG, in millimetres. The same drawing is shown, printed, and turned into a PDF.
// measure(text, weight) gives the width of a text at size 1; the page passes a canvas, the test a fixed rule.
//
// Label positions: sizes and columns × rows are from the maker's product pages (a-one.co.jp, 2026-12-29). The margins
// follow from centring the labels on the sheet; they agree with the maker's test-print PDFs within 0.6 mm.

export const PAGE = { w: 210, h: 297 };
export const FONT = `"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Noto Sans CJK JP","Yu Gothic UI","Yu Gothic",Meiryo,sans-serif`;
const RED = "#c4161c", INK = "#111";

const label = (id, w, h, cols, rows, code, gap = 0) => ({ id, w, h, cols, rows, gap, group: "label", title: `${cols * rows}面 ${w}×${h}mm（${code}）` });
const plain = (id, w, h, cols, rows, title) => ({ id, w, h, cols, rows, gap: 0, group: "plain", title });
export const LAYOUTS = [
  plain("cut10", 91, 55, 2, 5, "10枚 91×55mm（名刺の大きさ）"),
  plain("cut8", 105, 74.25, 2, 4, "8枚 105×74mm（A4の8分の1）"),
  plain("cut4", 105, 148.5, 2, 2, "4枚 105×148mm（A4の4分の1）"),
  label("51002", 91, 55, 2, 5, "エーワン 51002 名刺カードなど"),
  label("72210", 86.4, 50.8, 2, 5, "エーワン 72210など"),
  label("72212", 86.4, 42.3, 2, 6, "エーワン 72212など"),
  label("72221", 63.5, 38.1, 3, 7, "エーワン 72221など", 2.5),
  label("72224", 66, 33.9, 3, 8, "エーワン 72224など"),
  label("72244", 48.3, 25.4, 4, 11, "エーワン 72244など"),
  label("72265", 38.1, 21.2, 5, 13, "エーワン 72265など", 2.5),
  { id: "menu", group: "menu", title: "メニュー表（A4たて、1枚に16品まで）" },
];
const MENU_ROWS = 16;

const r2 = (n) => Math.round(n * 100) / 100;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const yen = (n) => n.toLocaleString("en-US");
const text = (s, x, y, size, { weight = 400, anchor = "start", fill = INK } = {}) =>
  `<text x="${r2(x)}" y="${r2(y)}" font-size="${r2(size)}" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}">${esc(s)}</text>`;
const fitted = (s, size, width, weight, measure) => Math.min(size, width / Math.max(measure(s, weight), 0.01));

/** Top left corner of place n on the sheet. */
export function place(layout, n) {
  const { w, h, cols, rows, gap } = layout, c = n % cols, r = Math.floor(n / cols);
  return { x: (PAGE.w - cols * w - (cols - 1) * gap) / 2 + c * (w + gap), y: (PAGE.h - rows * h) / 2 + r * h };
}

// Kept on one line: dates, rates, and the word endings of the notices.
const KEEP = /([0-9０-９]+月[0-9０-９]+日(?:まで)?(?:は、)?|税率[0-9０-９]+[%％]|税込価格|(?:精算)?いたします|(?:と)?なっています|なりますので|なります|表示しています|されています|されている)/;
const cut = (s) => (typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter("ja", { granularity: "word" }).segment(s)].map((x) => x.segment) : [...s]);

const words = (s) => s.split(KEEP).flatMap((t, i) => (i % 2 ? [t] : cut(t))).filter(Boolean);

/** Lines no wider than width. Breaks between words, never before a closing mark, and inside a word only if it must. */
export function wrap(s, size, width, weight, measure) {
  const lines = [""], fits = (t) => measure(t, weight) * size <= width;
  const pieces = [];
  for (const w of words(s)) {
    if (/^[、。，．・）」』％%ー〜！？)ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/.test(w) && pieces.length) pieces[pieces.length - 1] += w;
    else if (pieces.length && /[（「『(]$/.test(pieces.at(-1))) pieces[pieces.length - 1] += w;
    else pieces.push(w);
  }
  for (const p of pieces) {
    if (fits(lines.at(-1) + p)) lines[lines.length - 1] += p;
    else if (fits(p)) lines.push(p.trimStart());
    else for (const c of p) fits(lines.at(-1) + c) || !lines.at(-1) ? (lines[lines.length - 1] += c) : lines.push(c);
  }
  return lines.map((l) => l.trim()).filter(Boolean);
}

/** The largest size, up to max, at which s fits into width × (lines × 1.25 × size). */
function block(s, max, width, lines, weight, measure) {
  let size = max, out = wrap(s, size, width, weight, measure);
  while (out.length > lines && size > max * 0.4) out = wrap(s, (size *= 0.94), width, weight, measure);
  if (out.length > lines) out = [...out.slice(0, lines - 1), out.slice(lines - 1).join("").slice(0, Math.floor(width / size) - 1) + "…"];
  return { size, lines: out };
}

/** One price tag. item: { name, next, net, eatIn, rate }; o: { net, eatIn, mark: "text" | "red" | "none" } */
function tag(item, x, y, w, h, o, measure) {
  const pad = Math.max(1.8, Math.min(w, h) * 0.08), inner = w - 2 * pad, cut = item.rate === 1, red = cut && o.mark === "red";
  const name = block(item.name, Math.min(h * 0.15, w * 0.09), inner, 2, 700, measure);
  const out = [];
  if (red) out.push(`<rect x="${r2(x + 1)}" y="${r2(y + 1)}" width="${r2(w - 2)}" height="${r2(h - 2)}" rx="1.5" fill="none" stroke="${RED}" stroke-width="${r2(Math.max(0.7, h * 0.022))}"/>`);
  name.lines.forEach((l, i) => out.push(text(l, x + w / 2, y + pad + name.size * (0.92 + 1.22 * i), name.size, { weight: 700, anchor: "middle" })));

  const foot = [];
  if (o.net && item.net !== null) foot.push(`税抜 ${yen(item.net)}円`);
  if (o.eatIn && cut) foot.push(`店内飲食 ${yen(item.eatIn)}円（税込）`);
  const small = Math.max(2, Math.min(h * 0.085, w * 0.055));
  if (foot.length) {
    const s = foot.join("　"), size = fitted(s, small, inner, 400, measure);
    out.push(text(s, x + w / 2, y + h - pad - size * 0.2, size, { anchor: "middle" }));
  }

  // Beside the price: what it is. "税込" always stands there, so the tag shows the price with tax at a glance.
  const side = [...(o.eatIn && cut ? ["持ち帰り"] : []), ...(cut && o.mark === "text" ? ["（1%）"] : []), "税込"];
  const top = y + pad + name.size * 1.22 * name.lines.length + h * 0.02, bottom = y + h - pad - (foot.length ? small * 1.35 : 0);
  const price = `${yen(item.next)}円`, wide = measure(price, 700), sideWide = Math.max(...side.map((s) => measure(s, 700)));
  const size = Math.min((bottom - top) / 0.95, h * 0.42, inner / (wide + 0.06 + sideWide * 0.27)), sideSize = size * 0.27;
  const left = x + (w - size * (wide + 0.06) - sideWide * sideSize) / 2, base = (top + bottom) / 2 + size * 0.36, fill = red ? RED : INK;
  out.push(text(price, left, base, size, { weight: 700, fill }));
  side.forEach((s, i) => out.push(text(s, left + size * (wide + 0.06), base - (side.length - 1 - i) * sideSize * 1.18, sideSize, { weight: 700, fill })));
  return out.join("");
}

const cutLines = ({ w, h, cols, rows }) => {
  const a = place({ w, h, cols, rows, gap: 0 }, 0), out = [];
  const line = (x1, y1, x2, y2) => out.push(`<path d="M${r2(x1)} ${r2(y1)}L${r2(x2)} ${r2(y2)}" stroke="#999" stroke-width=".2" stroke-dasharray="1.5 1.5" fill="none"/>`);
  for (let c = 0; c <= cols; c++) if (a.x + c * w > 1 && a.x + c * w < PAGE.w - 1) line(a.x + c * w, 0, a.x + c * w, PAGE.h);
  for (let r = 0; r <= rows; r++) if (a.y + r * h > 1 && a.y + r * h < PAGE.h - 1) line(0, a.y + r * h, PAGE.w, a.y + r * h);
  return out.join("");
};

const page = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE.w} ${PAGE.h}" font-family="${esc(FONT)}"><rect width="${PAGE.w}" height="${PAGE.h}" fill="#fff"/>${body}</svg>`;

function menuPages(items, o, measure) {
  const pages = [], mid = 128, right = 192, left = 18, top = 58, row = 13.2, both = o.eatIn;
  for (let i = 0; i < items.length; i += MENU_ROWS) {
    const title = o.title || "お持ち帰りメニュー";
    const out = [text(title, PAGE.w / 2, 30, fitted(title, 11, 174, 700, measure), { weight: 700, anchor: "middle" })];
    if (both) out.push(text("お持ち帰り", mid + 12, 47, 4.4, { weight: 700, anchor: "end" }), text("店内飲食", right, 47, 4.4, { weight: 700, anchor: "end" }));
    out.push(`<path d="M${left} 51H${right}" stroke="${INK}" stroke-width=".5"/>`);
    items.slice(i, i + MENU_ROWS).forEach((t, k) => {
      const y = top + k * row, wide = both ? 88 : 128, n = block(t.name, 6, wide, 2, 700, measure);
      n.lines.forEach((l, j) => out.push(text(l, left, y + (n.lines.length > 1 ? (j ? 3.4 : -2) : 1), n.lines.length > 1 ? Math.min(n.size, 4.6) : n.size, { weight: 700 })));
      if (both) out.push(text(`${yen(t.next)}円`, mid + 12, y + 1.2, 6.4, { weight: 700, anchor: "end" }), text(`${yen(t.eatIn)}円`, right, y + 1.2, 6.4, { anchor: "end" }));
      else out.push(text(`${yen(t.next)}円`, right, y + 1.2, 6.8, { weight: 700, anchor: "end" }));
      out.push(`<path d="M${left} ${r2(y + 5.6)}H${right}" stroke="#bbb" stroke-width=".2"/>`);
    });
    out.push(text("価格はすべて税込です。", left, 277, 4.2));
    if (both) out.push(text("お持ち帰りと店内飲食では、消費税の税率が異なりますので、別価格となります。", left, 283.5, 4.2));
    pages.push(page(out.join("")));
  }
  return pages;
}

/** Pages for price tags or a menu. o also takes title (menu), skip (places already used), dx and dy (mm). */
export function tagPages(items, layout, o, measure) {
  if (!items.length) return [];
  if (layout.group === "menu") return menuPages(items, o, measure);
  const per = layout.cols * layout.rows, skip = layout.group === "label" ? Math.min(o.skip || 0, per - 1) : 0, pages = [];
  for (let p = 0; p * per < items.length + skip; p++) {
    let body = "";
    for (let n = 0; n < per; n++) {
      const item = items[p * per + n - skip], at = place(layout, n);
      if (item) body += tag(item, at.x, at.y, layout.w, layout.h, o, measure);
    }
    const move = layout.group === "label" && (o.dx || o.dy) ? ` transform="translate(${r2(o.dx || 0)} ${r2(o.dy || 0)})"` : "";
    pages.push(page((layout.group === "plain" ? cutLines(layout) : "") + `<g${move}>${body}</g>`));
  }
  return pages;
}

/** The outlines of the labels, to hold a test print against the label sheet. */
export function outlinePage(layout, o) {
  let body = "";
  for (let n = 0; n < layout.cols * layout.rows; n++) {
    const { x, y } = place(layout, n);
    body += `<rect x="${r2(x + (o.dx || 0))}" y="${r2(y + (o.dy || 0))}" width="${layout.w}" height="${layout.h}" fill="none" stroke="#333" stroke-width=".25"/>`;
  }
  return page(body);
}

// Notices. The two texts from 1 April are the tax agency's own examples (Q&A on the rate cut, 3-11), word for word.
// It gives none for February and March; those two are ours, made from the same sentences, and the page says so.
const MARKED = { text: "「（１％）」と書いた値札", red: "赤い枠の値札", seal: "シールを貼った値札" };
export function noticeText({ from, kind, mark, eatIn }) {
  const april = from === "april";
  const lines = kind === "shelf"
    ? [`この棚の商品は、税率${april ? "８" : "１"}％に基づく税込価格で表示しています。${april ? "" : "３月31日までは、"}レジでは税率${april ? "１" : "８"}％で精算いたします。`]
    : [`税率１％での税込価格が表示されている値札は、${MARKED[mark] ?? MARKED.text}となっています。` + (april
      ? "その他の値札では、税率８％での税込価格が表示されている場合がありますが、レジでは税率１％で精算いたします。"
      : "その他の値札では、税率８％での税込価格が表示されています。３月31日までは、レジでは税率８％で精算いたします。")];
  // The sentence of the joint guidance of 18 May 2018 on takeaway and eating in, page 4.
  if (eatIn) lines.push("店内飲食される場合、税率が異なりますので、別価格となります。");
  return lines;
}

/** One A4 page with the notice once, or four times to cut. */
export function noticePage(lines, count, measure) {
  const cols = count === 4 ? 2 : 1, rows = cols, w = PAGE.w / cols, h = PAGE.h / rows, pad = 16 / cols, inner = w - 4 * pad;
  let size = 15 / cols, set;
  const lay = () => (set = lines.map((l) => wrap(l, size, inner, 700, measure)));
  while (lay().flat().length * size * 1.6 + (set.length - 1) * size > h - 4 * pad) size *= 0.95;
  const height = set.flat().length * size * 1.6 + (set.length - 1) * size;
  let body = count === 4 ? cutLines({ w, h, cols, rows }) : "";
  for (let n = 0; n < cols * rows; n++) {
    const x = (n % cols) * w, y = Math.floor(n / cols) * h;
    body += `<rect x="${r2(x + pad)}" y="${r2(y + pad)}" width="${r2(w - 2 * pad)}" height="${r2(h - 2 * pad)}" rx="${r2(pad / 4)}" fill="none" stroke="${INK}" stroke-width="${r2(1.2 / cols)}"/>`;
    let at = y + (h - height) / 2 + size * 1.15;
    for (const part of set) {
      for (const l of part) { body += text(l, x + 2 * pad, at, size, { weight: 700 }); at += size * 1.6; }
      at += size;
    }
  }
  return page(body);
}

/** A PDF of full-page JPEG pictures: [{ bytes, w, h }] → Uint8Array. A4 in points. */
export function pdfOf(pictures) {
  const enc = new TextEncoder(), parts = [], at = [];
  let size = 0;
  const add = (x) => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const object = (n, ...x) => { at[n] = size; add(`${n} 0 obj\n`); x.forEach(add); add("\nendobj\n"); };
  const W = r2((PAGE.w * 72) / 25.4), H = r2((PAGE.h * 72) / 25.4), draw = `q ${W} 0 0 ${H} 0 0 cm /P Do Q`;
  add("%PDF-1.4\n%éé\n");
  object(1, "<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None>>>>");
  object(2, `<</Type/Pages/Count ${pictures.length}/Kids[${pictures.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}]>>`);
  pictures.forEach(({ bytes, w, h }, i) => {
    const n = 3 + i * 3;
    object(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</P ${n + 2} 0 R>>>>/Contents ${n + 1} 0 R>>`);
    object(n + 1, `<</Length ${draw.length}>>stream\n${draw}\nendstream`);
    object(n + 2, `<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${bytes.length}>>stream\n`, bytes, "\nendstream");
  });
  const start = size;
  add(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${at.length}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF\n`);
  const out = new Uint8Array(size);
  let p = 0;
  for (const b of parts) { out.set(b, p); p += b.length; }
  return out;
}
