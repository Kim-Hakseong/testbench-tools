import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { WeibullTool } from "@/components/tool/WeibullTool";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "와이블 분석 — 고장 데이터로 β·η·B10 수명 계산";
const DESCRIPTION =
  "고장 시간과 중단 데이터로 Weibull 모수 β·η 를 최대우도·중앙순위회귀로 추정하는 무료 도구. 확률지 그림, B1·B10 수명, 신뢰 구간. 데이터는 업로드되지 않습니다.";

export const metadata: Metadata = {
  alternates: toolAlternates("weibull-analysis", "ko"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { url: "/ko/tools/weibull-analysis/",
    images: ["/og/weibull-analysis.png"], siteName: "TestBench.tools", title: TITLE, description: DESCRIPTION, type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "파일이 올라가나요?",
    a: "아니요. 붙여넣거나 연 데이터는 내 브라우저 안에서 읽고 계산하고 그립니다. 내용은 전송되거나 저장되지 않고, 사이트는 도구가 쓰였다는 횟수만 셉니다.",
  },
  {
    q: "아직 고장 나지 않은 시료는 어떻게 넣나요?",
    a: "중단(검열) 데이터로 넣습니다. 500시간에 살아 있던 10개는 “500 S 10”, 하나는 “500+” 로 씁니다. 빼고 계산하면 수명이 실제보다 짧게 나옵니다. time,censored,qty 같은 머리글이 있는 CSV 도 읽으며, censored 열의 1 은 중단입니다.",
  },
  {
    q: "최대우도추정과 순위회귀 중 무엇을 쓰나요?",
    a: "최대우도추정(MLE)은 중단 시간까지 그대로 쓰며 NIST 핸드북의 방법입니다. 고장 수가 적으면 β 가 크게 나오는 경향이 있습니다. 중앙순위회귀는 타점에 직선을 맞추는 방법으로 시료가 적을 때 많이 씁니다. X on Y 는 시간 쪽 오차를 최소화합니다. 세 결과를 나란히 보여 줍니다.",
  },
  {
    q: "β 와 η 는 무슨 뜻인가요?",
    a: "η 는 63.2 % 가 고장 나는 시간(특성 수명)입니다. β 는 Weibull 확률지의 기울기로, 1보다 작으면 고장률이 시간이 갈수록 줄고, 1이면 일정하며(지수분포), 1보다 크면 마모처럼 커집니다.",
  },
  {
    q: "다른 프로그램과 값이 조금 다른 이유는?",
    a: "대개 방법이 다릅니다. X on Y 와 Y on X, Bernard 근사와 정확한 중앙순위, 같은 시간의 고장과 중단 순서(여기서는 고장이 먼저), 신뢰 구간을 우도비로 냈는지 Fisher 행렬로 냈는지를 먼저 맞춰 보세요.",
  },
  {
    q: "다루지 않는 데이터는?",
    a: "두 검사 시점 사이에서 고장 났다는 것만 아는 데이터(구간 검열), 좌측 검열, 고장 모드 혼합은 다루지 않습니다. 고장 원인이 여럿이면 한 원인씩 분석하고 나머지는 중단으로 넣으세요. 시료는 20,000개까지입니다.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "와이블 분석", description: DESCRIPTION, slug: "weibull-analysis", faqs: FAQS, locale: "ko" })} />
      <ToolShell slug="weibull-analysis" locale="ko">
        <WeibullTool locale="ko" />
        <AdSlot id="ko-weibull-analysis-results" />

        <AnswerBox>
          와이블 분석은 시료가 고장 난 시간과, 아직 고장 나지 않은 시료의 시간을 함께 써서
          수명 분포를 맞춥니다. 형상 모수 β 와 척도 모수 η 를 구하고, 이로부터 B10 수명,
          원하는 시간의 신뢰도, 적합이 믿을 만한지 보여 주는 확률지 그림을 냅니다.
        </AnswerBox>

        <Section title="추정 방법">
          <p>
            2모수 분포는 <code>F(t) = 1 − exp(−(t/η)^β)</code> 입니다. 최대우도추정은
            고장과 중단 데이터가 나올 가능성이 가장 큰 β 와 η 를 풉니다. 신뢰 구간은
            Fisher 정보 행렬에서 구하고, 각 값의 로그가 정규분포를 따른다고 봅니다.
          </p>
          <p>
            순위회귀는 중단 데이터만큼 순위를 조정하는 Johnson 방법으로 고장마다 순위를
            정하고, Bernard 중앙순위 <code>F = (i − 0.3) / (n + 0.4)</code> 로 확률을
            구한 뒤 <code>ln t</code> 와 <code>ln(−ln(1 − F))</code> 에 직선을 맞춥니다.
          </p>
          <p>
            3모수는 그전에는 고장이 없는 무고장 시간 γ 를 더합니다. 0 과 첫 고장 시간
            사이에서 찾으며, 첫 고장 쪽으로 갈수록 적합도가 오르기만 하면 값을 내지
            않습니다.
          </p>
        </Section>

        <Section title="계산 예">
          <p>
            처음에 들어 있는 예제는 NIST/SEMATECH e-Handbook 8.4.1.3 입니다. 54, 187,
            216, 240, 244, 335, 361, 373, 375, 386시간에 고장, 500시간에 10개가 고장 없이
            중단됐습니다.
          </p>
          <DataWell>
            β = <span className="text-ok">1.7208</span> · η = <span className="text-ok">606.528 h</span> · log L = −75.135 · AIC 154.27 (대수정규 154.39)
          </DataWell>
        </Section>

        <AdSlot id="ko-weibull-analysis-content" />

        <Section title="항목">
          <ParamsTable
            locale="ko"
            rows={[
              { name: "β", value: "형상 모수", note: "확률지의 기울기" },
              { name: "η", value: "척도 모수, 입력한 시간 단위", note: "63.2 % 고장" },
              { name: "γ", value: "무고장 시간", note: "3모수에서만" },
              { name: "B10", value: "γ + η (−ln 0.9)^(1/β)", note: "10 % 고장" },
              { name: "R(t)", value: "exp(−((t − γ)/η)^β)", note: "t 에서 살아 있을 확률" },
            ]}
          />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["mtbf-calculator", "reliability-block-diagram", "gage-rr-calculator"]} locale="ko" />
      </ToolShell>
    </>
  );
}
