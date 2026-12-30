// The sample reports on the site are this engine's own report of the invented sample
// board, marked as a sample. This keeps the published files equal to what the engine
// computes. After an intended change: WRITE_SAMPLE=1 pnpm --filter @testbench/engine test

import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadMtbfProject } from "./mtbfproject";
import { mtbfReport, type MtbfLang } from "./mtbfreport";

const PUBLIC = new URL("../../../apps/web/public/samples/", import.meta.url);
const DATE = "2026-12-30";

const MARK: Record<MtbfLang, { file: string; note: string; how: string; calculator: string; open: string }> = {
  en: {
    file: "mtbf-report-sample.html",
    note: "SAMPLE — fictional board. Not a real product or customer. The figures are calculated by the testbench.tools engine.",
    how: "To reproduce: download the sample board project, open it in the calculator and press “Make report”.",
    calculator: "/tools/mtbf-calculator/",
    open: "MTBF calculator",
  },
  ko: {
    file: "mtbf-report-sample-ko.html",
    note: "견본(SAMPLE) — 가상의 보드입니다. 실제 제품이나 고객이 아닙니다. 수치는 testbench.tools 엔진이 계산했습니다.",
    how: "재현 방법: 견본 보드 프로젝트를 내려받아 계산기에서 열고 “보고서 만들기”를 누르세요.",
    calculator: "/ko/tools/mtbf-calculator/",
    open: "MTBF 계산기",
  },
};

const WATERMARK = `<style>body::after{content:"SAMPLE";position:fixed;top:42%;left:0;right:0;text-align:center;font:700 22vw/1 system-ui,sans-serif;color:rgba(170,0,0,.08);transform:rotate(-30deg);pointer-events:none}</style>`;

function sample(lang: MtbfLang): string {
  const project = loadMtbfProject(readFileSync(new URL("mtbf-sample-board.json", PUBLIC), "utf8"));
  const m = MARK[lang];
  const banner = `<p class="warn">${m.note}</p>\n<p>${m.how} <a href="/samples/mtbf-sample-board.json" download>mtbf-sample-board.json</a> · <a href="${m.calculator}">${m.open}</a></p>`;
  return mtbfReport(project, DATE, lang)
    .replace("<title>", "<title>SAMPLE — ")
    .replace("</head>", `<meta name="robots" content="noindex">\n${WATERMARK}\n</head>`)
    .replace("<body>", `<body>\n${banner}`);
}

describe("published sample MTBF reports", () => {
  for (const lang of ["en", "ko"] as const) {
    it(`${lang} file matches the engine and is marked as a sample`, () => {
      const url = new URL(MARK[lang].file, PUBLIC);
      const made = sample(lang);
      if (process.env.WRITE_SAMPLE) writeFileSync(url, made);
      expect(made).toContain("<title>SAMPLE — ");
      expect(made).toContain("20,119 h");
      expect(readFileSync(url, "utf8")).toBe(made);
    });
  }
});
