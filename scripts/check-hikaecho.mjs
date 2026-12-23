#!/usr/bin/env node
// check-hikaecho.mjs: the tax arithmetic of /apps/hikaecho/shohizei/ against figures printed by the National Tax
// Agency, and the FAQ data of the four pages against their visible text. Run: node scripts/check-hikaecho.mjs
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

// Pages: structured data parses, and each question and answer in it is what the reader sees.
const plain = (h) => h.replace(/<span class="src">[\s\S]*?<\/span>/g, "").replace(/<[^>]+>/g, "").replace(/\s*\n\s*/g, "").replace(/&amp;/g, "&").trim();
let questions = 0;
for (const path of ["", "privacy/", "shohizei/", "1percent/"]) {
  const page = read(path + "index.html");
  const data = [...page.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const visible = [...(page.match(/<section class="faq">([\s\S]*?)<\/section>/)?.[1] ?? "").matchAll(/<h3>(.*?)<\/h3>\s*([\s\S]*?)(?=<h3>|$)/g)].map((m) => [plain(m[1]), plain(m[2])]);
  const listed = (data.find((d) => d["@type"] === "FAQPage")?.mainEntity ?? []).map((q) => [q.name, q.acceptedAnswer.text]);
  assert.deepEqual(listed, visible, `${path}index.html: FAQ data differs from the text`);
  for (const [, id] of page.matchAll(/href="\/apps\/hikaecho\/[a-z0-9/]*#([a-z]+)"/g)) assert.ok(["", "privacy/", "shohizei/", "1percent/"].some((p) => read(p + "index.html").includes(`id="${id}"`)), `#${id}`);
  questions += listed.length;
}
console.log(`✓ hikaecho: tax agency examples, days, typed amounts and ${questions} FAQ entries agree`);
