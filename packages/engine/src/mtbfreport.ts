// The printable report of a prediction: one self-contained HTML document, made in
// the browser. The reader saves it as PDF with the browser's print dialog.

import { mtbfPartName, mtbfSource, mtbfSummary, formatHours, formatRate, type MtbfLine, type MtbfProject, type MtbfWhy } from "./mtbfproject";

export type MtbfLang = "en" | "ko";

export const MTBF_WHY: Record<MtbfLang, Record<MtbfWhy, string>> = {
  en: {
    "": "No part type chosen",
    "no-match": "The part type could not be told from the BOM text",
    "memory-too-large": "Memory above 1M bits: the handbook has no data",
    "large-logic": "FPGA or large logic: the BOM does not give the figures the handbook needs",
    "no-model": "The handbook has no model for this kind of part",
    "not-a-part": "Looks like a test point, hole or mark rather than a part",
    dnp: "Marked do not populate",
    "qty-zero": "Quantity 0",
  },
  ko: {
    "": "부품 종류를 고르지 않음",
    "no-match": "BOM 글자만으로는 부품 종류를 알 수 없음",
    "memory-too-large": "1M 비트를 넘는 메모리: 핸드북에 데이터가 없음",
    "large-logic": "FPGA 등 대규모 로직: 핸드북이 요구하는 값이 BOM 에 없음",
    "no-model": "핸드북에 이 종류의 모델이 없음",
    "not-a-part": "부품이 아니라 테스트 포인트·구멍·표식으로 보임",
    dnp: "미실장(DNP) 표시",
    "qty-zero": "수량 0",
  },
};

const WORDS = {
  en: {
    heading: "MTBF prediction report", method: "MIL-HDBK-217F Notice 2", date: "Date", environment: "Environment",
    mtbf: "MTBF", years: "years of continuous operation", rate: "Total failure rate", counted: "Counted", lines: "lines", parts: "parts",
    warnOut: (l: number, p: number) => `${l} unclassified ${l === 1 ? "line" : "lines"} (${p} ${p === 1 ? "part" : "parts"}) ${l === 1 ? "is" : "are"} NOT included in this total. The real failure rate is higher.`,
    assumptions: "Assumptions",
    series: "Series system with constant failure rates: any listed part failing counts as a failure of the unit. Redundancy is not modelled.",
    listed: "Only the parts listed here are counted. Solder joints and the board are counted only if they are lines of the list.",
    count: (n: number) => `${n} ${n === 1 ? "line uses" : "lines use"} the parts count method (Appendix A): the handbook's generic rate for the environment, with its default temperature and stress, times the quality factor. Microcircuits are taken as in production for two years or more (πL = 1).`,
    stress: (n: number) => `${n} ${n === 1 ? "line uses" : "lines use"} the part stress method with the inputs shown on each line.`,
    given: (n: number) => `${n} ${n === 1 ? "line uses" : "lines use"} a failure rate supplied by the author; its source is shown on the line.`,
    estimated: (n: number) => `${n} ${n === 1 ? "line has" : "lines have"} a part type guessed from the BOM text that has not been confirmed (marked “estimated”).`,
    unrounded: "Factors are evaluated from the handbook equations and rounded only for display, so worked examples of the handbook, which round each factor first, can differ by a few percent.",
    top: "Ten largest contributors", table: "Parts and factors", ref: "Reference", qty: "Qty", part: "Part", how: "Method", factors: "Factors and handbook page", each: "Each (FPMH)", line: "Line (FPMH)", share: "Share",
    methods: { count: "parts count", stress: "part stress", given: "given rate" }, guessed: "estimated",
    unclassified: "Unclassified — not in the total", excluded: "Not fitted or excluded", reason: "Reason", none: "None.",
    footer: "Made with the MTBF calculator on testbench.tools. Calculated in the browser; the parts list was not uploaded. A prediction is not a guarantee of service life.",
  },
  ko: {
    heading: "MTBF 예측 보고서", method: "MIL-HDBK-217F Notice 2", date: "작성일", environment: "사용 환경",
    mtbf: "MTBF", years: "년 (연속 동작)", rate: "총 고장률", counted: "계산에 포함", lines: "줄", parts: "개",
    warnOut: (l: number, p: number) => `미분류 ${l}줄(${p}개)은 이 합계에 들어 있지 않습니다. 실제 고장률은 이보다 높습니다.`,
    assumptions: "가정",
    series: "고장률이 일정한 직렬 시스템: 목록의 부품 하나가 고장 나면 장치 고장으로 봅니다. 중복(이중화)은 반영하지 않습니다.",
    listed: "여기 적힌 부품만 계산합니다. 납땜부와 기판은 목록에 줄로 있을 때만 포함됩니다.",
    count: (n: number) => `${n}줄은 부품 수 방식(부록 A): 환경별 일반 고장률(핸드북 기본 온도·응력)에 품질 계수를 곱했습니다. 집적회로는 양산 2년 이상(πL = 1)으로 봅니다.`,
    stress: (n: number) => `${n}줄은 부품 응력 방식이며 입력값은 각 줄에 있습니다.`,
    given: (n: number) => `${n}줄은 작성자가 넣은 고장률이며 출처는 각 줄에 있습니다.`,
    estimated: (n: number) => `${n}줄은 BOM 글자에서 부품 종류를 추정했고 아직 확인되지 않았습니다(“추정” 표시).`,
    unrounded: "계수는 핸드북 식으로 계산하고 표시할 때만 반올림합니다. 계수를 먼저 반올림하는 핸드북 예제와는 몇 % 다를 수 있습니다.",
    top: "기여도 상위 10개", table: "부품별 계수", ref: "참조번호", qty: "수량", part: "부품", how: "방식", factors: "계수와 핸드북 쪽", each: "개당 (FPMH)", line: "줄 합계 (FPMH)", share: "비중",
    methods: { count: "부품 수", stress: "부품 응력", given: "입력 고장률" }, guessed: "추정",
    unclassified: "미분류 — 합계에서 빠짐", excluded: "미실장 또는 제외", reason: "이유", none: "없음.",
    footer: "testbench.tools 의 MTBF 계산기로 만들었습니다. 계산은 브라우저 안에서 했고 부품 목록은 업로드되지 않았습니다. 예측값은 수명 보증이 아닙니다.",
  },
};

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const CSS = `
*{box-sizing:border-box}
body{margin:0 auto;max-width:1000px;padding:20px;font:13px/1.45 system-ui,sans-serif;color:#111;background:#fff;overflow-wrap:anywhere}
h1{font-size:24px;margin:0 0 2px}h2{font-size:16px;margin:24px 0 8px}p{margin:6px 0}
.cover{border-bottom:2px solid #111;padding-bottom:12px}
.big{font-size:30px;font-weight:700;margin-top:12px}
.warn{border:2px solid #a00;color:#a00;padding:8px 10px;font-weight:600}
table{width:100%;border-collapse:collapse;font-size:11.5px}
th,td{border-bottom:1px solid #ccc;padding:4px 6px 4px 0;text-align:left;vertical-align:top}
th{border-bottom:1px solid #111}
thead{display:table-header-group}tr{break-inside:avoid}
td.n,th.n{text-align:right;white-space:nowrap}
.mute{color:#555}
footer{margin-top:24px;border-top:1px solid #ccc;padding-top:8px;color:#555;font-size:11px}
@media (max-width:640px){
body{padding:12px}
table,tbody,tr,td{display:block;width:100%}thead{display:none}
tr{border-bottom:1px solid #999;padding:6px 0}
td,td.n{border:0;padding:1px 0;text-align:left;white-space:normal}
td::before{content:attr(data-h) ": ";color:#555}
}
@page{size:A4;margin:14mm}
@media print{body{max-width:none;padding:0;font-size:11px}}
`;

export function mtbfReport(project: MtbfProject, date: string, lang: MtbfLang = "en"): string {
  const w = WORDS[lang];
  const s = mtbfSummary(project.lines, project.environment);
  if (s.mtbf === null) throw new Error("The list has no total yet");
  const title = project.title.trim();
  const cell = (head: string, body: string, number = false) => `<td${number ? ' class="n"' : ""} data-h="${head}">${body}</td>`;
  const table = (heads: [string, boolean?][], rows: string[]) =>
    rows.length
      ? `<table><thead><tr>${heads.map(([h, n]) => `<th${n ? ' class="n"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`
      : `<p class="mute">${w.none}</p>`;
  const part = (l: MtbfLine) => {
    const own = [l.value, l.mpn, l.package].filter(Boolean).join(" · ");
    return `${escape(mtbfPartName(l))}${l.estimated ? ` <b>(${w.guessed})</b>` : ""}${own ? `<br><span class="mute">${escape(own)}</span>` : ""}`;
  };
  const inputs = (l: MtbfLine) =>
    l.method === "stress" ? [...Object.entries(l.levels), ...Object.entries(l.values)].map(([k, v]) => `${k}: ${v}`).join("; ") : l.method === "count" ? `quality: ${l.quality}` : "";

  const rows: string[] = [];
  const top: string[] = [];
  const left: Record<"unclassified" | "excluded", string[]> = { unclassified: [], excluded: [] };
  project.lines.forEach((l, i) => {
    const r = s.results[i]!;
    if (r.state === "counted") {
      rows.push(`<tr>${cell(w.ref, escape(l.ref))}${cell(w.qty, String(r.qty), true)}${cell(w.part, part(l))}${cell(w.how, w.methods[l.method as "count"])}${cell(w.factors,
        `${escape(r.factors.map((x) => `${x.name} ${formatRate(x.value)}`).join(" · "))}${inputs(l) ? `<br><span class="mute">${escape(inputs(l))}</span>` : ""}<br><span class="mute">${escape(mtbfSource(l))}</span>`)}${cell(w.each, formatRate(r.each), true)}${cell(w.line, formatRate(r.total), true)}</tr>`);
    } else {
      left[l.method === "excluded" ? "excluded" : "unclassified"].push(
        `<tr>${cell(w.ref, escape(l.ref))}${cell(w.qty, escape(l.qty), true)}${cell(w.part, escape([l.description, l.value, l.mpn, l.package].filter(Boolean).join(" · ")))}${cell(w.reason, MTBF_WHY[lang][l.why] ?? MTBF_WHY[lang][""])}</tr>`);
    }
  });
  for (const i of s.top) {
    const l = project.lines[i]!;
    const r = s.results[i] as { qty: number; total: number };
    top.push(`<tr>${cell(w.ref, escape(l.ref))}${cell(w.qty, String(r.qty), true)}${cell(w.part, part(l))}${cell(w.line, formatRate(r.total), true)}${cell(w.share, `${((r.total / s.fpmh) * 100).toFixed(1)}%`, true)}</tr>`);
  }

  const assumptions = [
    w.series, w.listed,
    s.methods.count ? w.count(s.methods.count) : "",
    s.methods.stress ? w.stress(s.methods.stress) : "",
    s.methods.given ? w.given(s.methods.given) : "",
    s.estimated ? w.estimated(s.estimated) : "",
    w.unrounded,
  ].filter(Boolean);

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${w.heading}${title ? ` — ${escape(title)}` : ""}</title>
<style>${CSS}</style>
</head>
<body>
<section class="cover">
<p class="mute">${w.method}</p>
<h1>${w.heading}</h1>
${title ? `<p><b>${escape(title)}</b></p>` : ""}
<p>${w.date}: ${escape(date)}<br>${w.environment}: ${escape(project.environment)}</p>
<p class="big">${w.mtbf} ${formatHours(s.mtbf)} h</p>
<p>${formatRate(s.mtbf / 8760)} ${w.years}<br>${w.rate}: ${formatRate(s.fpmh)} FPMH = ${formatRate(s.fpmh * 1000)} FIT<br>${w.counted}: ${s.counted.lines} ${w.lines}, ${s.counted.parts} ${w.parts}</p>
${s.unclassified.lines ? `<p class="warn">${w.warnOut(s.unclassified.lines, s.unclassified.parts)}</p>` : ""}
</section>
<h2>${w.assumptions}</h2>
<ul>${assumptions.map((a) => `<li>${a}</li>`).join("")}</ul>
<h2>${w.top}</h2>
${table([[w.ref], [w.qty, true], [w.part], [w.line, true], [w.share, true]], top)}
<h2>${w.table}</h2>
${table([[w.ref], [w.qty, true], [w.part], [w.how], [w.factors], [w.each, true], [w.line, true]], rows)}
<h2>${w.unclassified}</h2>
${table([[w.ref], [w.qty, true], [w.part], [w.reason]], left.unclassified)}
<h2>${w.excluded}</h2>
${table([[w.ref], [w.qty, true], [w.part], [w.reason]], left.excluded)}
<footer>${w.footer}</footer>
</body>
</html>
`;
}
