#!/usr/bin/env node
// check-hikaecho.mjs: the tax arithmetic of /apps/hikaecho/shohizei/ against figures printed by the National Tax
// Agency, the prices and label sheets of /apps/hikaecho/nefuda/, and the FAQ data of the five pages against their visible text. Run: node scripts/check-hikaecho.mjs
//
// Q = https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/qa/57.pdf (54, 59, … likewise)
// Cut = https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/0026008-127_qa.pdf (December 2026)

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const DIR = new URL("../apps/web/public/apps/hikaecho/", import.meta.url);
const read = (path) => readFileSync(new URL(path, DIR), "utf8");
const { asTable, asText, divide, invoiceTotals, parseYen, rateFor, working } =
  await import("data:text/javascript," + encodeURIComponent(read("shohizei/tax.js")));

const taxes = (sums, inclusive, mode = "down") =>
  Object.fromEntries(invoiceTotals(Object.entries(sums).map(([rate, amount]) => ({ rate: +rate, amount })), inclusive, mode).rates.map((r) => [r.rate, r.tax]));
const same = (sums, inclusive, expected, mode) => assert.deepEqual(taxes(sums, inclusive, mode), expected, JSON.stringify(sums));

// With tax: Q57, Q54, Q60, Q62 (three figures), Q74, Q67 (half up), Q59
same({ 10: 60000, 8: 40000 }, true, { 10: 5454, 8: 2962 });
same({ 10: 88000, 8: 43200 }, true, { 10: 8000, 8: 3200 });
same({ 10: 11000, 8: 10800 }, true, { 10: 1000, 8: 800 });
same({ 10: 66000, 8: 43200 }, true, { 10: 6000, 8: 3200 });
same({ 10: 55000, 8: 32400 }, true, { 10: 5000, 8: 2400 });
same({ 10: 77000, 8: 32400 }, true, { 10: 7000, 8: 2400 });
same({ 10: 88000 }, true, { 10: 8000 });
same({ 10: 5100, 8: 7700 }, true, { 10: 464, 8: 570 }, "half");
same({ 10: 580 }, true, { 10: 52 });
// Cut 1-6: 10,800 yen at 8% and 10,100 yen at 1% are both 10,000 yen before tax
same({ 8: 10800, 1: 10100 }, true, { 8: 800, 1: 100 });
// Before tax: Q57 (reference tables), Q59
for (const [n, rate, tax] of [[11345, 10, 1134], [9987, 8, 798], [12549, 10, 1254], [12345, 8, 987], [23894, 10, 2389], [22332, 8, 1786], [745, 10, 74], [120, 8, 9], [218, 10, 21]])
  same({ [rate]: n }, false, { [rate]: tax });
// Cut 2-1, 2-2 (one bill, then the two separate ones), 2-4
same({ 1: 40000, 10: 10000 }, false, { 1: 400, 10: 1000 });
same({ 1: 20000, 8: 40000, 10: 50000 }, false, { 1: 200, 8: 3200, 10: 5000 });
same({ 8: 40000, 10: 20000 }, false, { 8: 3200, 10: 2000 });
same({ 1: 20000, 10: 30000 }, false, { 1: 200, 10: 3000 });
same({ 1: 88 }, false, { 1: 0 });

// Days on both sides of each change
for (const [day, rate] of [["2027-03-31", 8], ["2027-04-01", 1], ["2029-03-31", 1], ["2029-04-01", 8], ["", null]]) assert.equal(rateFor("food", day), rate, day);
for (const kind of ["news", "food8"]) assert.equal(rateFor(kind, "2027-04-01"), 8);
for (const kind of ["alcohol", "eatin", "other"]) assert.equal(rateFor(kind, "2027-04-01"), 10);

for (const [text, n] of [["1200", 1200], ["１２，０００", 12000], ["1、200円", 1200], ["￥1,200", 1200], ["-500", -500], ["−500", -500], ["▲５００", -500], ["¥-500", -500], [" 12 000 ", 12000], ["", null], ["0", 0],
  ["12.5", NaN], ["1,20", NaN], ["abc", NaN], ["-", NaN], ["9999999999999", NaN]]) assert.ok(Object.is(parseYen(text), n), `${text} → ${parseYen(text)}`);

assert.deepEqual(["down", "half", "up"].map((m) => divide(-15, 10, m)), [-1, -2, -2]);
assert.equal(working({ rate: 8, base: 32148 }, false), "32,148 × 8% = 2,571.84");
assert.equal(working({ rate: 8, base: 40000 }, true), "40,000 × 8 ÷ 108 = 2,962.96…");
assert.equal(working({ rate: 1, base: 88 }, false), "88 × 1% = 0.88");
assert.equal(working({ rate: 10, base: 11345 }, false), "11,345 × 10% = 1,134.5");
const bill = invoiceTotals([[8, 29760], [8, 2388], [10, 5000], [1, 24000], [10, 9800], [1, 17200]].map(([rate, amount]) => ({ rate, amount })), false, "down");
assert.equal(asText(bill), "10%対象（税抜） 14,800円　消費税 1,480円\n8%対象（税抜） 32,148円　消費税 2,571円 ※\n1%対象（税抜） 41,200円　消費税 412円 ※\n小計（税抜） 88,148円\n消費税 計 4,463円\n合計（税込） 92,611円\n※印は軽減税率対象");
assert.equal(asTable(bill).split("\n").length, 5);

// Price tags. The three figures are cut, half up, up; each was worked out by hand: 98 × 1% = 0.98, 149 × 1% = 1.49 …
const code = (path) => "data:text/javascript," + encodeURIComponent(read(path).replaceAll("../shohizei/tax.js", "data:text/javascript," + encodeURIComponent(read("shohizei/tax.js")).replace(/'/g, "%27")));
const { convert, netOf, parseList, steps, withTax } = await import(code("nefuda/price.js"));
const { LAYOUTS, PAGE, noticePage, noticeText, place, tagPages, wrap } = await import(code("nefuda/sheet.js"));
const MODES = ["down", "half", "up"];
const next = (amount, inclusive, rate = 8) => MODES.map((m) => convert({ amount, rate }, inclusive, m).next);
for (const [net, ...want] of [[1, 1, 1, 2], [49, 49, 49, 50], [50, 50, 51, 51], [98, 98, 99, 99], [99, 99, 100, 100], [100, 101, 101, 101], [101, 102, 102, 103], [149, 150, 150, 151],
  [150, 151, 152, 152], [157, 158, 159, 159], [199, 200, 201, 201], [200, 202, 202, 202], [250, 252, 253, 253], [1050, 1060, 1061, 1061], [10000, 10100, 10100, 10100]]) assert.deepEqual(next(net, false), want, `${net} before tax`);
// With tax: 108 and 216 are the tax agency's own tags (100 and 200 yen before tax), it shows 101 for the first.
// 109, cut, is 101 before tax (109.08): 102, while 109 × 101 ÷ 108 = 101.93 gives 101. No whole price gives 107, cut: 107 × 101 ÷ 108 = 100.06; half up and up it is 99 (106.92): 99.99.
for (const [gross, ...want] of [[108, 101, 101, 101], [216, 202, 202, 202], [109, 102, 102, 102], [107, 100, 100, 100], [10800, 10100, 10100, 10100]]) assert.deepEqual(next(gross, true), want, `${gross} with tax`);
assert.deepEqual([convert({ amount: 109, rate: 8 }, true, "down").plain, netOf(109, 8, "down"), netOf(107, 8, "down")], [101, 101, null]);
assert.deepEqual(next(231, true, 10), [231, 231, 231]);
assert.deepEqual(next(210, false, 10), [231, 231, 231]);
assert.equal(convert({ amount: 500, rate: 8 }, false, "down").eatIn, 550);
// Every price to 20,000 yen, against long division on the digits: no floating point in either way back or forth.
for (const m of MODES) for (let n = 1; n <= 20000; n++) {
  const yenPart = Math.floor(n / 100), sen = n % 100, tax = yenPart + (m === "up" ? sen > 0 : m === "half" && sen >= 50);
  const c = convert({ amount: n, rate: 8 }, false, m);
  assert.equal(c.next, n + tax);
  assert.deepEqual([netOf(c.now, 8, m), convert({ amount: c.now, rate: 8 }, true, m).next], [n, c.next]);
  assert.equal(netOf(withTax(n, 10, m), 10, m), n);
}
assert.equal(steps(convert({ amount: 98, rate: 8 }, false, "down"), "down"), "税抜98円 × 1% = 0.98円 → 切り捨てで0円");
assert.equal(steps(convert({ amount: 100, rate: 8 }, false, "up"), "up"), "税抜100円 × 1% = 1円");
assert.equal(steps(convert({ amount: 107, rate: 8 }, true, "down"), "down"), "107円 × 101 ÷ 108 = 100.06…円 → 切り捨てで100円");
const list = (t) => parseList(t).items.map((i) => [i.name, i.amount, i.rate]);
assert.deepEqual(list('品名\t価格\nおにぎり 108\nりんご,1,080円\nコーヒー（Ｍ）　４３２円\n缶ビール 350ml 231 10%\nワイン\t"1,980"\t10%\nパン\t298\t0.08\n\n卵10個、250\n第3のビール198円　１０％'),
  [["おにぎり", 108, 8], ["りんご", 1080, 8], ["コーヒー（Ｍ）", 432, 8], ["缶ビール 350ml", 231, 10], ["ワイン", 1980, 10], ["パン", 298, 8], ["卵10個", 250, 8], ["第3のビール", 198, 10]]);
for (const bad of ["1,080", "12,500", "りんご", "りんご 0", "りんご 98.5", "りんご 100 5%", "りんご\t\t10%", "108\t108"]) assert.equal(parseList("卵 1\n" + bad).errors.length, 1, bad);
assert.deepEqual([parseList("a 1\n".repeat(302)).items.length, parseList("a 1\n".repeat(302)).more], [300, 2]);
// Label sheets: centred, inside the paper; the first label's corner against the maker's test-print PDFs, measured 2026-12-29.
const wide = (s) => [...s].reduce((n, c) => n + (c.charCodeAt(0) < 256 ? 0.6 : 1), 0);
const MAKER = { 51002: [14, 11.3], 72212: [18.6, 21.3], 72221: [7.35, 15.4], 72244: [8.4, 8.95], 72265: [4.75, 11.1] };
for (const l of LAYOUTS.filter((x) => x.w)) {
  const a = place(l, 0), z = place(l, l.cols * l.rows - 1);
  assert.ok(a.x > -0.01 && a.y > -0.01 && Math.abs(a.x + z.x + l.w - PAGE.w) < 0.01 && Math.abs(a.y + z.y + l.h - PAGE.h) < 0.01, l.id);
  if (MAKER[l.id]) assert.ok(Math.abs(a.x - MAKER[l.id][0]) < 0.6 && Math.abs(a.y - MAKER[l.id][1]) < 0.6, l.id);
}
const goods = Array.from({ length: 22 }, (_, i) => ({ name: `<品 & ${i}>`, ...convert({ amount: 108, rate: 8 }, true, "down") }));
const sheet = LAYOUTS.find((l) => l.id === "72221"), pages22 = tagPages(goods, sheet, { net: true, eatIn: true, mark: "text", skip: 0 }, wide);
assert.deepEqual([pages22.length, tagPages(goods.slice(0, 1), sheet, { skip: 20 }, wide).length, tagPages(goods.slice(0, 2), sheet, { skip: 20 }, wide).length], [2, 1, 2]);
assert.ok(pages22[0].includes("&lt;品 &amp; 0&gt;") && pages22[0].includes(">税抜 100円　店内飲食 110円（税込）<") && !pages22.join("").includes("<品"));
assert.deepEqual(wrap("税率です。レジ（店）", 1, 5, 400, wide).filter((l) => /^[。）]/.test(l)), []);
// The tax agency's two examples, word for word (Cut 3-11, page 34); the second with the mark filled in.
assert.deepEqual(noticeText({ from: "april", kind: "shelf" }), ["この棚の商品は、税率８％に基づく税込価格で表示しています。レジでは税率１％で精算いたします。"]);
assert.deepEqual(noticeText({ from: "april", kind: "mixed", mark: "red" }), ["税率１％での税込価格が表示されている値札は、赤い枠の値札となっています。その他の値札では、税率８％での税込価格が表示されている場合がありますが、レジでは税率１％で精算いたします。"]);
assert.ok(noticeText({ from: "march", kind: "shelf" })[0].endsWith("３月31日までは、レジでは税率８％で精算いたします。"));
assert.equal(noticePage(["あ"], 4, wide).match(/<text/g).length, 4);

// Pages: structured data parses, and each question and answer in it is what the reader sees.
const plain = (h) => h.replace(/<span class="src">[\s\S]*?<\/span>/g, "").replace(/<[^>]+>/g, "").replace(/\s*\n\s*/g, "").replace(/&amp;/g, "&").trim();
let questions = 0;
const PAGES = ["", "privacy/", "shohizei/", "1percent/", "nefuda/"];
for (const path of PAGES) {
  const page = read(path + "index.html");
  const data = [...page.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const visible = [...(page.match(/<section class="faq">([\s\S]*?)<\/section>/)?.[1] ?? "").matchAll(/<h3>(.*?)<\/h3>\s*([\s\S]*?)(?=<h3>|$)/g)].map((m) => [plain(m[1]), plain(m[2])]);
  const listed = (data.find((d) => d["@type"] === "FAQPage")?.mainEntity ?? []).map((q) => [q.name, q.acceptedAnswer.text]);
  assert.deepEqual(listed, visible, `${path}index.html: FAQ data differs from the text`);
  for (const [, id] of page.matchAll(/href="\/apps\/hikaecho\/[a-z0-9/]*#([a-z]+)"/g)) assert.ok(["", "privacy/", "shohizei/", "1percent/"].some((p) => read(p + "index.html").includes(`id="${id}"`)), `#${id}`);
  questions += listed.length;
}
console.log(`✓ hikaecho: tax agency examples, days, typed amounts, 60,000 price tags, label sheets and ${questions} FAQ entries agree`);
