import { FIRST_DAY, KINDS, MAX_LINES, asTable, asText, invoiceTotals, parseYen, rateFor, working, yen } from "./tax.js";

const $ = (id) => document.getElementById(id);
const list = $("lines"), out = $("out"), status = $("status");
const SAMPLE = [["2027-03-17", 29760, "food"], ["2027-03-21", 2388, "food"], ["2027-03-21", 5000, "other"],
  ["2027-04-01", 24000, "food"], ["2027-04-02", 9800, "other"], ["2027-04-08", 17200, "food"]];
let totals = null, serial = 0, timer;

function el(tag, props = {}, ...children) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

function addLine(day = "", amount = "", kind = "food") {
  if (list.children.length >= MAX_LINES) return say(`明細は${MAX_LINES}件までです。`, true);
  const id = `line${++serial}`;
  const date = el("input", { type: "date", id: `${id}-day`, value: day, min: FIRST_DAY, max: "2099-12-31" });
  const money = el("input", { type: "text", inputMode: "numeric", id: `${id}-amount`, value: amount, enterKeyHint: "next" });
  const select = el("select", { id: `${id}-kind` }, ...KINDS.map(([value, title]) => el("option", { value }, title)));
  select.value = kind;
  const sign = el("button", { type: "button", className: "sign", textContent: "±", title: "プラスとマイナスを切り替える" });
  const del = el("button", { type: "button", className: "del", textContent: "削除" });
  const err = el("p", { className: "err", id: `${id}-err`, hidden: true });
  for (const e of [date, money]) e.setAttribute("aria-describedby", err.id);
  const li = el("li", {},
    el("div", { className: "date" }, el("label", { htmlFor: date.id }, "日付"), date),
    el("div", { className: "kind" }, el("label", { htmlFor: select.id }, "種類"), select),
    el("div", { className: "amount" }, el("label", { htmlFor: money.id }, "金額（円）"), el("div", {}, sign, money)),
    el("div", { className: "rate" }), del, err);
  li.fields = { date, money, select, err, rate: li.querySelector(".rate"), sign, del };
  sign.onclick = () => {
    const t = money.value.trim();
    money.value = /^[-－−ー▲△]/.test(t) ? t.slice(1) : t ? "-" + t : "-";
    update();
    money.focus();
  };
  del.onclick = () => {
    const next = li.nextElementSibling ?? li.previousElementSibling;
    li.remove();
    if (!next) addLine();
    update();
    (next ?? list.firstElementChild).fields.money.focus();
  };
  money.onkeydown = (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    if (!li.nextElementSibling) addAfterLast();
    li.nextElementSibling?.fields.money.focus();
  };
  // Typed as 1200 or １２００, shown as 1,200 once the field is left.
  money.onblur = () => { const n = parseYen(money.value); if (n) money.value = n.toLocaleString("en-US"); };
  list.append(li);
  return li;
}

function addAfterLast() {
  const last = list.lastElementChild?.fields;
  const li = addLine(last?.date.value, "", last?.select.value);
  update();
  return li;
}

/** Reads the lines, marks what is wrong, and shows a result only when nothing is. */
function update() {
  const lines = [];
  let wrong = false;
  [...list.children].forEach((li, i) => {
    const f = li.fields, n = i + 1, day = f.date.value, rate = rateFor(f.select.value, day), amount = parseYen(f.money.value);
    let bad = null, message = "";
    if (f.date.validity.badInput || (day && !f.date.validity.valid)) [bad, message] = [f.date, "日付は2019年10月1日から2099年12月31日までの範囲で入れてください。"];
    else if (Number.isNaN(amount) && !/^[-－−ー▲△]$/.test(f.money.value.trim())) [bad, message] = [f.money, "金額は、1円単位の整数で入れてください（例：12,000）。"];
    else if (amount && rate === null) [bad, message] = [f.date, "日付を入れてください。飲食料品の税率は、日付で変わります。"];
    for (const e of [f.date, f.money]) e.setAttribute("aria-invalid", String(e === bad));
    f.err.hidden = !bad;
    if (f.err.textContent !== message) f.err.textContent = message;
    f.rate.replaceChildren(el("small", {}, "税率 "), rate === null ? "—" : `${rate}%`);
    f.del.setAttribute("aria-label", `明細${n}を削除`);
    f.sign.setAttribute("aria-label", `明細${n}のプラスとマイナスを切り替える`);
    li.setAttribute("aria-label", `明細${n}`);
    if (bad) wrong = true;
    else if (amount) lines.push({ rate, amount });
  });
  const inclusive = $("calc").elements.mode.value === "in";
  totals = wrong || !lines.length ? null : invoiceTotals(lines, inclusive, $("calc").elements.round.value);
  $("copy").hidden = !totals;
  if (!totals) out.replaceChildren(el("p", {}, wrong ? "赤字の案内が出ている明細を直すと、結果が出ます。" : "金額を入れると、ここに結果が出ます。"));
  else show(totals);
  say(totals ? `合計（税込）${yen(totals.gross)}、うち消費税 ${yen(totals.tax)}` : "");
}

function show(t) {
  const title = t.inclusive ? "税込" : "税抜";
  const row = (head, a, b, className = "") => el("tr", { className }, el("th", { scope: "row" }, head), el("td", { className: "n" }, a), el("td", { className: "n" }, b));
  const body = el("tbody", {}, ...t.rates.map((r) => row(`${r.rate}%対象${r.rate < 10 ? " ※" : ""}`, yen(r.base), yen(r.tax))));
  if (!t.inclusive) body.append(row("小計（税抜）", yen(t.net), ""));
  body.append(row("合計（税込）", yen(t.gross), yen(t.tax), "total"));
  const parts = [el("table", {}, el("thead", {}, el("tr", {}, ...["税率", `対象金額（${title}）`, "消費税額"].map((s) => el("th", { scope: "col" }, s)))), body)];
  if (t.rates.some((r) => r.rate < 10)) parts.push(el("p", {}, "※印は軽減税率対象"));
  parts.push(el("p", { className: "small" }, "端数処理前の税額："), el("ul", { className: "small" }, ...t.rates.map((r) => el("li", {}, `${r.rate}%：${working(r, t.inclusive)}円`))));
  if (t.rates.some((r) => r.base < 0)) parts.push(el("p", { className: "small" }, "返品や値引きが売上より多い税率があります。返品や値引きには、適格返還請求書が必要なことがあります（税込1万円未満なら不要です）。"));
  out.replaceChildren(...parts);
}

/** For screen readers; waits until typing has stopped. */
function say(text, now) {
  clearTimeout(timer);
  timer = setTimeout(() => { status.textContent = text; }, now ? 0 : 800);
}

async function copy(button, text) {
  let done = true;
  try { await navigator.clipboard.writeText(text); } catch {
    const area = el("textarea", { value: text });
    document.body.append(area);
    area.select();
    done = document.execCommand("copy");
    area.remove();
    button.focus();
  }
  const title = button.dataset.title ??= button.textContent;
  button.textContent = done ? "コピーしました" : "コピーできませんでした";
  say(button.textContent, true);
  setTimeout(() => { button.textContent = title; }, 1800);
}

$("calc").addEventListener("input", update);
$("calc").addEventListener("submit", (e) => e.preventDefault());
$("add").onclick = () => addAfterLast()?.fields.money.focus();
$("sample").onclick = () => {
  if ([...list.children].some((li) => li.fields.money.value.trim()) && !confirm("入力した明細を消して、記入例を入れますか？")) return;
  list.replaceChildren();
  for (const [day, amount, kind] of SAMPLE) addLine(day, amount.toLocaleString("en-US"), kind);
  update();
};
$("clear").onclick = () => { list.replaceChildren(); addLine(); update(); list.firstElementChild.fields.date.focus(); };
$("copy-text").onclick = (e) => copy(e.currentTarget, asText(totals));
$("copy-table").onclick = (e) => copy(e.currentTarget, asTable(totals));
addLine();
update();
