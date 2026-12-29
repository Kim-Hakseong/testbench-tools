import { parseYen, yen } from "../shohizei/tax.js";
import { MAX_ITEMS, convert, parseList, steps } from "./price.js";
import { FONT, LAYOUTS, noticePage, noticeText, outlinePage, pdfOf, tagPages } from "./sheet.js";

const $ = (id) => document.getElementById(id);
const form = $("tags"), notice = $("notice"), status = $("status");
const SAMPLE = "おにぎり（鮭） 151\n食パン 1斤 298\n唐揚げ弁当 540\n野菜サラダ 213\n牛乳 1L 259\n缶ビール 350ml 231 10%";
let rows = [], timer;

function el(tag, props = {}, ...children) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

const pen = document.createElement("canvas").getContext("2d"), widths = new Map();
/** Width of a text at size 1, in the font that the pages are drawn with. */
function measure(text, weight) {
  const key = weight + text;
  if (!widths.has(key)) {
    if (widths.size > 20000) widths.clear();
    pen.font = `${weight} 100px ${FONT}`;
    widths.set(key, pen.measureText(text).width / 100);
  }
  return widths.get(key);
}

const layout = () => LAYOUTS.find((l) => l.id === form.elements.layout.value);
const whole = (input, low, high) => Math.min(high, Math.max(low, parseYen(input.value) || 0));
const half = (input) => Math.min(9, Math.max(-9, Number(input.value) || 0));
const options = () => {
  const f = form.elements;
  return { net: f.net.checked, eatIn: f.eatin.checked, mark: f.mark.value, title: f.title.value.trim(), skip: whole(f.start, 1, 65) - 1, dx: half(f.dx), dy: half(f.dy) };
};
const tags = () => tagPages(rows, layout(), options(), measure);
const noticeOptions = () => {
  const f = notice.elements;
  return { from: f.from.value, kind: f.kind.value, mark: f.how.value, eatIn: f.noticeeatin.checked };
};
const notices = () => [noticePage(noticeText(noticeOptions()), Number(notice.elements.count.value), measure)];

function preview(box, pages, what) {
  box.innerHTML = pages[0] ?? "";
  const svg = box.querySelector("svg");
  svg?.setAttribute("role", "img");
  svg?.setAttribute("aria-label", what);
}

function update() {
  const f = form.elements, inclusive = f.mode.value === "in", mode = f.round.value;
  const { items, errors, more, header } = parseList(f.list.value);
  rows = items.map((item) => ({ name: item.name, ...convert(item, inclusive, mode) }));

  const notes = errors.slice(0, 5).map((e) => el("li", {}, `${e.line}行目「${e.text.slice(0, 24)}」：${e.message}`));
  if (errors.length > 5) notes.push(el("li", {}, `ほかに${errors.length - 5}行あります。`));
  if (more) notes.push(el("li", {}, `一度に作れるのは${MAX_ITEMS}品までです。残りの${more}行は、分けて作ってください。`));
  $("errors").replaceChildren(...notes);
  $("errors").hidden = !notes.length;
  f.list.setAttribute("aria-invalid", String(errors.length > 0));

  const any = rows.length > 0, eatIn = f.eatin.checked;
  $("empty").hidden = any;
  $("prices").hidden = $("make").hidden = !any;
  if (any) {
    const cell = (n) => el("td", { className: "n" }, yen(n));
    $("price-head").replaceChildren(...["品名", "今", "4月から", ...(eatIn ? ["店内飲食"] : [])].map((s) => el("th", { scope: "col" }, s)));
    $("price-body").replaceChildren(...rows.flatMap((r) => {
      const next = cell(r.next);
      next.classList.add("new");
      return [el("tr", {}, el("th", { scope: "row" }, r.name), cell(r.now), next, ...(eatIn ? [cell(r.eatIn)] : [])),
        el("tr", { className: "how" }, el("td", { colSpan: eatIn ? 4 : 3 }, steps(r, mode)))];
    }));
    $("header").hidden = !header;
    const off = inclusive ? rows.filter((r) => r.plain !== r.next).length : 0;
    $("differ").hidden = !off;
    $("differ-count").textContent = `${off}品`;
    showTags();
  }
  say(any ? `${rows.length}品の価格を計算しました。${errors.length ? `読み取れない行が${errors.length}行あります。` : ""}` : errors.length ? `読み取れない行が${errors.length}行あります。` : "");
}

function showTags() {
  const l = layout();
  $("for-label").hidden = l.group !== "label";
  $("for-menu").hidden = l.group !== "menu";
  $("mark-field").hidden = $("net-field").hidden = l.group === "menu";
  $("outline").hidden = l.group !== "label";
  if (!rows.length) return;
  const pages = tags();
  preview($("tag-view"), pages, `1枚目の見本：${l.title}`);
  $("tag-count").textContent = `${rows.length}品、A4で${pages.length}枚${pages.length > 1 ? "（見本は1枚目）" : ""}`;
}

function showNotice() {
  const o = noticeOptions(), lines = noticeText(o);
  $("how-field").hidden = o.kind !== "mixed";
  $("all-same").textContent = `棚の値札が全部${o.from === "march" ? 1 : 8}%`;
  $("ours").hidden = o.from !== "march";
  $("words").replaceChildren(...lines.map((l) => el("p", {}, l)));
  preview($("notice-view"), notices(), "貼り紙の見本");
}

/** For screen readers; waits until typing has stopped. */
function say(text, now) {
  clearTimeout(timer);
  timer = setTimeout(() => { status.textContent = text; }, now ? 0 : 800);
}

// Printing. The A4 pages take the place of the text until the reader touches the page again: some phones report the
// end of printing before the pages have been drawn, so that event is not used.
function print(pages) {
  clearSheets();
  $("sheets").innerHTML = pages.map((p) => `<div>${p}</div>`).join("");
  document.head.append(el("style", { id: "a4", textContent: "@page{size:A4;margin:0}" }));
  document.body.classList.add("sheets");
  window.print();
}
function clearSheets() {
  document.body.classList.remove("sheets");
  $("a4")?.remove();
  $("sheets").replaceChildren();
}
addEventListener("pointerdown", clearSheets, true);
addEventListener("keydown", clearSheets, true);

// PDF: every page is drawn as a picture at 300 dpi, so that no font has to be sent and iPhones can save it too.
async function save(button, pages, name) {
  const title = button.textContent, W = 2480, H = 3508, pictures = [];
  button.disabled = true;
  try {
    const canvas = el("canvas", { width: W, height: H }), g = canvas.getContext("2d");
    for (const [i, svg] of pages.entries()) {
      button.textContent = `作成中 ${i + 1}/${pages.length}`;
      const img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replace("<svg ", `<svg width="${W}" height="${H}" `));
      await img.decode();
      g.drawImage(img, 0, 0, W, H);
      const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.92));
      pictures.push({ bytes: new Uint8Array(await blob.arrayBuffer()), w: W, h: H });
    }
    canvas.width = canvas.height = 0;
    const url = URL.createObjectURL(new Blob([pdfOf(pictures)], { type: "application/pdf" }));
    const a = el("a", { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    say("PDFを保存しました。", true);
  } catch {
    say("PDFを作れませんでした。「印刷する」をお使いください。", true);
    $("failed").hidden = false;
  }
  button.disabled = false;
  button.textContent = title;
  button.focus();
}

async function copyTable(button) {
  const eatIn = form.elements.eatin.checked;
  const table = [["品名", "税抜", "今の税込", "4月1日からの税込", ...(eatIn ? ["店内飲食の税込"] : [])], ...rows.map((r) => [r.name, r.net ?? "", r.now, r.next, ...(eatIn ? [r.eatIn] : [])])];
  const title = button.dataset.title ??= button.textContent;
  try {
    await navigator.clipboard.writeText(table.map((r) => r.join("\t")).join("\n"));
    button.textContent = "コピーしました";
  } catch { button.textContent = "コピーできませんでした"; }
  say(button.textContent, true);
  setTimeout(() => { button.textContent = title; }, 1800);
}

for (const [group, title] of [["plain", "ふつうの紙（線で切る）"], ["label", "A4のラベル用紙"], ["menu", "持ち帰りメニュー"]])
  form.elements.layout.append(el("optgroup", { label: title }, ...LAYOUTS.filter((l) => l.group === group).map((l) => el("option", { value: l.id }, l.title))));

form.addEventListener("input", update);
notice.addEventListener("input", showNotice);
for (const f of [form, notice]) f.addEventListener("submit", (e) => e.preventDefault());
$("sample").onclick = () => {
  if (form.elements.list.value.trim() && !confirm("入力した内容を消して、記入例を入れますか？")) return;
  form.elements.mode.value = "in";
  form.elements.list.value = SAMPLE;
  update();
};
$("clear").onclick = () => { form.elements.list.value = ""; update(); form.elements.list.focus(); };
$("copy-table").onclick = (e) => copyTable(e.currentTarget);
$("print-tags").onclick = () => print(tags());
$("save-tags").onclick = (e) => save(e.currentTarget, tags(), layout().group === "menu" ? "menu-1percent.pdf" : "nefuda-1percent.pdf");
$("outline").onclick = () => print([outlinePage(layout(), options())]);
$("print-notice").onclick = () => print(notices());
$("save-notice").onclick = (e) => save(e.currentTarget, notices(), "oshirase-1percent.pdf");
update();
showTags();
showNotice();
