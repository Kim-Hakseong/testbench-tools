// Price tags for the 1% rate: reading a typed or pasted list, and the new price of each item.
// No page code in here, so that scripts/check-hikaecho.mjs can test it in Node.
//
// Rules:
// - food goes from 8% to 1% on 2027-04-01 (National Tax Agency, Q&A on the rate cut, 1-1)
// - a shop may round the tax in a displayed price down, up or to the nearest yen (Ministry of Finance, 総額表示 Q9)
// - every step is whole numbers: 1.01 and 1.08 have no exact floating-point value

import { divide, parseYen } from "../shohizei/tax.js";

export const MAX_ITEMS = 300;

/** Price with tax of a price before tax. */
export const withTax = (net, rate, mode) => net + divide(net * rate, 100, mode);

/** The whole-yen price before tax that gives this price with tax, or null. There is never more than one. */
export function netOf(gross, rate, mode) {
  const near = Math.floor((gross * 100) / (100 + rate));
  return [near - 1, near, near + 1].find((n) => n > 0 && withTax(n, rate, mode) === gross) ?? null;
}

/**
 * now: price with tax today; next: from 1 April 2027; eatIn: the same item eaten in the shop at 10%.
 * net: whole-yen price before tax, null when the price with tax was not made from one.
 * plain: next, when it is worked out from the price with tax alone (× 101 ÷ 108). It can be 1 yen off.
 */
export function convert({ amount, rate }, inclusive, mode) {
  const net = inclusive ? netOf(amount, rate, mode) : amount;
  const now = inclusive ? amount : withTax(amount, rate, mode);
  const at = (to) => (net === null ? divide(now * (100 + to), 100 + rate, mode) : withTax(net, to, mode));
  if (rate !== 8) return { net, now, next: now, eatIn: now, plain: now, rate };
  return { net, now, next: at(1), eatIn: at(10), plain: divide(now * 101, 108, mode), rate: 1 };
}

/** n ÷ d in digits, cut (never rounded) after two decimals: "0.98", "98.19…". */
function decimal(n, d) {
  const rest = n % d, cents = Math.floor((rest * 100) / d), more = (rest * 100) % d !== 0;
  return ((n - rest) / d).toLocaleString("en-US") + (rest ? "." + String(cents).padStart(2, "0").replace(more ? /$^/ : /0$/, "") : "") + (more ? "…" : "");
}

const MODE = { down: "切り捨て", half: "四捨五入", up: "切り上げ" };

/** How the new price came about, for the reader: "税抜98円 × 1% = 0.98円 → 切り捨てで0円". */
export function steps({ net, now, next, rate }, mode) {
  if (rate !== 1) return "10%のまま";
  const rounded = (n, d, to) => (n % d ? ` → ${MODE[mode]}で${to.toLocaleString("en-US")}円` : "");
  return net === null
    ? `${now.toLocaleString("en-US")}円 × 101 ÷ 108 = ${decimal(now * 101, 108)}円${rounded(now * 101, 108, next)}`
    : `税抜${net.toLocaleString("en-US")}円 × 1% = ${decimal(net, 100)}円${rounded(net, 100, next - net)}`;
}

const DIGIT = "[0-9０-９]", PRICE = `[¥￥\\\\]?(?:[1-9１-９]${DIGIT}{0,2}(?:[,，]${DIGIT}{3})+|[1-9１-９]${DIGIT}*)`;
const RATE = `(?:[\\s,，、]+(${DIGIT}+)\\s*[%％])?`;
const SPACED = new RegExp(`^(.+?)[\\s,，、:：]+(${PRICE})\\s*円?${RATE}$`); // りんご 108 ／ りんご,1,080円 10%
const JOINED = new RegExp(`^(.+?)(${PRICE})\\s*円${RATE}$`); // りんご108円
const clean = (s) => s.replace(/[\u0000-\u001f\u007f￾￿]/g, " ").trim();

function readLine(line) {
  let name, price, rate;
  if (line.includes("\t")) {
    // Cells from a spreadsheet: name, price, and perhaps the rate as 10%, 10 or 0.1.
    [name, price = "", rate = ""] = line.split("\t").map((c) => clean(c.replace(/^"(.*)"$/, "$1")));
    rate = { "": 8, 8: 8, 0.08: 8, 10: 10, 0.1: 10 }[rate.normalize("NFKC").replace(/\s*%$/, "")];
  } else {
    const m = SPACED.exec(line.replace(/"/g, "")) ?? JOINED.exec(line);
    if (!m) return { error: "品名と価格を読み取れません。「おにぎり 108」のように、間を空けて書いてください。" };
    [, name, price, rate] = m;
    name = clean(name);
    rate = rate === undefined ? 8 : { 8: 8, 10: 10 }[rate.normalize("NFKC")];
  }
  const amount = parseYen(price);
  if (!name || /^[\d０-９,，]+$/.test(name)) return { error: "品名がありません。" };
  if (!(amount > 0) || amount > 9_999_999) return { error: "価格は、1円から9,999,999円までの整数で書いてください。" };
  if (!rate) return { error: "今の税率は、8%か10%で書いてください。" };
  return { name, amount, rate };
}

/** items: [{ line, name, amount, rate }], errors: [{ line, text, message }], more: lines beyond the limit. */
export function parseList(text) {
  const items = [], errors = [];
  let more = 0, header = false;
  text.split(/\r\n?|\n/).forEach((raw, i) => {
    const line = raw.replace(/^[ 　]+|\s+$/g, "");
    if (!line.trim()) return;
    if (!items.length && !errors.length && !header && !/[0-9０-９]/.test(line)) return void (header = true); // 品名 価格
    const r = readLine(line);
    if (r.error) errors.push({ line: i + 1, text: line.trim(), message: r.error });
    else if (items.length >= MAX_ITEMS) more++;
    else items.push({ line: i + 1, ...r });
  });
  return { items, errors, more, header };
}
