// Consumption tax for one invoice. No page code in here, so that scripts/check-hikaecho.mjs can test it in Node.
//
// Rules, all from the National Tax Agency:
// - food is taxed at 1% from 2027-04-01 to 2029-03-31, and at 8% before and after (Q&A on the rate cut, 1-1, 1-3, 1-8)
// - tax is rounded once per rate and invoice, in any direction (Q&A on the invoice system, 57)

export const FIRST_DAY = "2019-10-01"; // the reduced rate exists since this day
export const CUT_START = "2027-04-01";
export const CUT_END = "2029-03-31";

export const KINDS = [
  ["food", "飲食料品（持ち帰り・配達）"],
  ["food8", "飲食料品（経過的な取扱いで8%）"],
  ["news", "新聞の定期購読（週2回以上）"],
  ["alcohol", "酒類"],
  ["eatin", "店内飲食・ケータリング"],
  ["other", "その他（送料・サービスなど）"],
];

/** Days are "YYYY-MM-DD". Returns null when the rate depends on a day that is missing. */
export function rateFor(kind, day) {
  if (kind === "news" || kind === "food8") return 8;
  if (kind !== "food") return 10;
  if (!day) return null;
  return day >= CUT_START && day <= CUT_END ? 1 : 8;
}

export const LIMIT = 999_999_999_999; // with 100 lines every product below stays an exact integer
export const MAX_LINES = 100;

/** Whole yen from typed text: full-width digits, commas, ¥, 円, and -, − or ▲ in front. "" is null, nonsense is NaN. */
export function parseYen(text) {
  let t = text.normalize("NFKC").replace(/\s/g, "").replace(/、/g, ",");
  if (!t) return null;
  t = t.replace(/^[¥\\]/, "").replace(/^[-−–ー▲△]/, "-").replace(/^(-?)[¥\\]/, "$1").replace(/円$/, "");
  if (!/^-?(\d+|\d{1,3}(,\d{3})+)$/.test(t)) return NaN;
  const n = Number(t.replace(/,/g, ""));
  return Math.abs(n) > LIMIT ? NaN : n || 0;
}

/** Rounds the size and keeps the sign, so that a refund mirrors its sale. mode: "down", "half" or "up". */
export function divide(numerator, denominator, mode) {
  const size = Math.abs(numerator), rest = size % denominator, whole = (size - rest) / denominator;
  const up = mode === "up" ? rest > 0 : mode === "half" ? rest * 2 >= denominator : false;
  return Math.sign(numerator) * (whole + (up ? 1 : 0)) || 0;
}

/** lines: [{ rate, amount }]. Returns one entry per rate that occurs, highest first, and the sums. */
export function invoiceTotals(lines, inclusive, mode) {
  const sums = new Map();
  for (const { rate, amount } of lines) sums.set(rate, (sums.get(rate) ?? 0) + amount);
  const rates = [...sums].sort((a, b) => b[0] - a[0]).map(([rate, base]) => {
    const tax = inclusive ? divide(base * rate, 100 + rate, mode) : divide(base * rate, 100, mode);
    return { rate, base, tax, net: inclusive ? base - tax : base, gross: inclusive ? base : base + tax };
  });
  const sum = (key) => rates.reduce((n, r) => n + r[key], 0);
  return { inclusive, rates, net: sum("net"), tax: sum("tax"), gross: sum("gross") };
}

export const yen = (n) => (n < 0 ? "▲" : "") + Math.abs(n).toLocaleString("en-US") + "円";

/** "32,148 × 8% = 2,571.84": the figure before rounding, cut (never rounded) after two decimals. */
export function working({ rate, base }, inclusive) {
  const d = inclusive ? 100 + rate : 100, size = Math.abs(base * rate), rest = size % d;
  const cents = Math.floor((rest * 100) / d), exact = (rest * 100) % d === 0;
  const digits = rest ? "." + String(cents).padStart(2, "0").replace(exact ? /0$/ : /$^/, "") + (exact ? "" : "…") : "";
  const n = Math.abs(base).toLocaleString("en-US"), minus = base < 0 ? "▲" : "";
  return `${minus}${n} × ${inclusive ? `${rate} ÷ ${d}` : `${rate}%`} = ${size ? minus : ""}${((size - rest) / d).toLocaleString("en-US")}${digits}`;
}

const baseTitle = (t) => (t.inclusive ? "税込" : "税抜");
const mark = (rate) => (rate < 10 ? " ※" : "");

export function asText(t) {
  const rows = t.rates.map((r) => `${r.rate}%対象（${baseTitle(t)}） ${yen(r.base)}　消費税 ${yen(r.tax)}${mark(r.rate)}`);
  if (!t.inclusive) rows.push(`小計（税抜） ${yen(t.net)}`);
  rows.push(`消費税 計 ${yen(t.tax)}`, `合計（税込） ${yen(t.gross)}`);
  if (t.rates.some((r) => r.rate < 10)) rows.push("※印は軽減税率対象");
  return rows.join("\n");
}

/** Tab-separated, plain numbers: pastes into cells. */
export function asTable(t) {
  return [["税率", `対象金額（${baseTitle(t)}）`, "消費税額"], ...t.rates.map((r) => [`${r.rate}%対象${mark(r.rate)}`, r.base, r.tax]),
    ["合計（税込）", t.gross, t.tax]].map((r) => r.join("\t")).join("\n");
}
