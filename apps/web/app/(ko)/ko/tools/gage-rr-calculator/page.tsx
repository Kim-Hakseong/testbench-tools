import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, ExampleShot, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { GageRrTool } from "@/components/tool/GageRrTool";
import { GageRrWorkbook } from "@/components/tool/GageRrWorkbook";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternatesKoDe } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "게이지 R&R 계산기 (Gage R&R) — 여러 항목 한 번에, 엑셀 양식 무료";

export const metadata: Metadata = {
  alternates: toolAlternatesKoDe("gage-rr-calculator", "ko"),
  title: TITLE,
  description:
    "무료 Gage R&R 계산기. 측정 로그를 붙여 넣으면 수백 개 항목을 한 번에 판정합니다. 분산분석, 공차 %, ndc, Cg/Cgk, 선형성, 안정성, 계수형 카파. 업로드 없음.",
  openGraph: { url: "/ko/tools/gage-rr-calculator/", images: ["/og/gage-rr-calculator.png"], siteName: "TestBench.tools", title: TITLE, description: "측정 로그를 붙여 넣으면 수백 개 항목의 게이지 R&R을 한 번에 판정합니다. 업로드 없음.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "자동 검사 설비의 Gage R&R은 어떻게 하나요?",
    a: "서로 차이가 나는 제품을 10개쯤 고릅니다. 모든 설비에서 제품마다 2~3회씩 시험하되, 매번 지그에서 뺐다가 다시 끼웁니다. 시험 1회가 한 행, 항목 하나가 한 열이 되도록 로그를 내보내 위에 붙여 넣으세요. 측정자 열 자리에 설비 열을 지정하면 됩니다. 설비가 하나뿐이면 ‘하나뿐’을 고르세요. 이때는 반복성만 계산합니다.",
  },
  {
    q: "Gage R&R 판정 기준은 몇 %인가요?",
    a: "보통 10 % 이하는 양호, 10~30 %는 조건부, 30 % 초과는 부적합으로 봅니다. 고객사마다 기준이 다를 수 있어 ‘판정 기준’에서 두 값을 바꿀 수 있습니다.",
  },
  {
    q: "공차 %와 연구 변동 %, 어느 쪽을 봐야 하나요?",
    a: "합격·불합격을 가르는 검사라면 공차 %입니다. 측정 오차를 규격 한계와 비교한 값이기 때문입니다. 연구 변동 %는 시료끼리의 차이와 비교한 값이라, 시료가 서로 비슷하면 좋은 설비도 나쁘게 나옵니다. ndc도 마찬가지입니다. 이 페이지는 규격 한계가 있으면 공차 %로 판정하며, ‘판정 기준’에서 바꿀 수 있습니다.",
  },
  {
    q: "분산분석(ANOVA)과 평균-범위 방법은 무엇이 다른가요?",
    a: "분산분석은 모든 측정값을 쓰고 교호작용도 찾아냅니다. 교호작용이란 특정 부품만 다르게 측정하는 측정자나 설비가 있다는 뜻입니다. 평균-범위 방법의 결과도 아래에 함께 보여 줍니다.",
  },
  {
    q: "교호작용 병합이란 무엇인가요?",
    a: "먼저 부품과 측정자가 서로 영향을 주는지 검정합니다. 유의하지 않으면(p > 0.05) 교호작용을 반복성에 합쳐 다시 계산합니다. 항상 유지하거나 항상 병합하도록 바꿀 수 있고, 두 분산분석표를 모두 볼 수 있습니다.",
  },
  {
    q: "데이터가 서버로 전송되나요?",
    a: "아니요. 읽기와 계산이 모두 브라우저 안에서 이루어집니다. 이 사이트에는 업로드 기능 자체가 없습니다.",
  },
  {
    q: "할 수 없는 것은 무엇인가요?",
    a: "모든 측정자가 모든 부품을 같은 횟수로 측정한 데이터만 계산합니다. 측정값이 빠져 있으면 추정하지 않고 빠진 곳을 알려 줍니다. 파괴 시험용 내포형(nested) 분석과 전체 Gage R&R의 신뢰 구간은 없습니다.",
  },
  {
    q: "Minitab 결과와 같나요?",
    a: "Minitab이 공개한 교차 Gage R&R 예제의 수치 43개와 비교했고, 표시된 자릿수까지 모두 일치했습니다. Minitab을 직접 실행해 비교한 것은 아닙니다. 나머지 검증에는 statsmodels, SciPy, scikit-learn을 썼습니다.",
  },
];

const STUDIES = [
  ["타입 1 (Cg, Cgk)", "부품 1개, 25~50회", "맨 먼저. 아는 값 하나를 충분히 정확하게, 반복해서 재는가?"],
  ["Gage R&R", "부품 10개, 측정자 2~3명, 반복 2~3회", "핵심 분석. 합격·불합격 판정을 믿을 수 있는가?"],
  ["선형성·치우침", "기준 부품 5개 이상, 각 10회 이상", "측정 범위의 양 끝에서도 오차가 같은가?"],
  ["안정성", "부품 1개, 하루 2~5회, 20일 이상", "시간이 지나도 그대로인가?"],
  ["계수형 (합격/불합격)", "부품 20~50개, 2~3명, 반복 2~3회", "육안 검사, 통과·정지 게이지"],
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "Gage R&R 계산기", description: metadata.description!, slug: "gage-rr-calculator", faqs: FAQS, locale: "ko" })} />
      <ToolShell slug="gage-rr-calculator" locale="ko">
        <GageRrTool routeLang="ko" />
        <AdSlot id="ko-gage-rr-calculator-results" />

        <AnswerBox>
          게이지 R&R(측정시스템분석, MSA)은 측정값의 변동 가운데 얼마가 측정 자체에서 나오는지 보여 줍니다. 여러
          측정자나 설비가 같은 부품을 여러 번 측정하면, 이 페이지가 변동을 반복성, 측정자·설비, 부품으로 나누고
          측정 오차를 공차와 비교해 나쁜 항목부터 줄 세웁니다. 항목이 200개인 기능 검사기도 한 번만 붙여 넣으면
          됩니다.
        </AnswerBox>

        <Section title="결과 예시">
          <ExampleShot src="/examples/gage-rr-calculator-ko.webp" width={1690} height={1484} alt="24개 항목의 게이지 R&R 결과: 양호 9개, 조건부 10개, 부적합 5개와 가장 나쁜 항목 10개의 막대그래프">
            내장 예제의 결과입니다. 부품 10개, 설비 3대, 반복 3회, 항목 24개. 5개 항목은 규격에 비해 측정이 부정확하고, LED brightness가 공차의 44.9%로 가장 나쁩니다.
          </ExampleShot>
        </Section>

        <Section title="데이터 준비">
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>시험 1회가 한 행, 항목 하나가 한 열</strong>입니다. 앞쪽 열에 부품, 측정자(또는 설비), 필요하면 반복 번호를 둡니다. ‘부품’, ‘시료’, ‘측정자’, ‘설비’ 같은 열 이름은 자동으로 알아봅니다. 잘못 잡으면 직접 고르세요.</li>
            <li><strong>규격 한계</strong>는 열 이름 위에 LSL, USL, Unit(하한, 상한, 단위) 행으로 두거나 ‘규격 한계’에 입력합니다. 한쪽만 있어도 됩니다. 이때 공차는 평균에서 그 한계까지 거리의 2배로 계산합니다.</li>
            <li><strong>측정값마다 한 행</strong>인 로그도 됩니다. 항목 이름 열을 지정하세요.</li>
            <li>CSV, 텍스트, .xlsx 파일을 바로 엽니다. 소수점이 쉼표인 파일도 읽습니다.</li>
          </ul>
        </Section>

        <Section title="어떤 분석을 언제 하나">
          <div className="overflow-x-auto rounded-card border border-line-soft">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-line-soft text-xs text-mute"><th className="px-4 py-2.5 font-medium">분석</th><th className="px-4 py-2.5 font-medium">보통 규모</th><th className="px-4 py-2.5 font-medium">답하는 질문</th></tr></thead>
              <tbody>{STUDIES.map(([a, b, c]) => <tr key={a} className="border-b border-line-soft last:border-0"><td className="px-4 py-2.5 text-ink">{a}</td><td className="px-4 py-2.5 text-body">{b}</td><td className="px-4 py-2.5 text-mute">{c}</td></tr>)}</tbody>
            </table>
          </div>
        </Section>

        <AdSlot id="ko-gage-rr-calculator-content" />

        <Section title="가드밴드까지 한 번에">
          <p>
            값이 규격 한계에 딱 걸린 제품은 절반의 확률로 합격합니다. 시험 한계를 측정 오차 표준편차의 1.645배만큼
            안쪽으로 옮기면, 이런 제품이 잘못 합격할 확률이 5 % 이하로 줄어듭니다. 이 페이지는 항목마다 이 한계를
            계산해 CSV에 넣어 줍니다. 대신 한계에 가까운 양품 일부가 불합격합니다.
          </p>
        </Section>

        <Section title="같은 계산을 하는 엑셀 양식" id="workbook">
          <p>
            무료이고 항목 100개까지, 매크로 없이 모든 수식이 열려 있습니다. 화면의 글은 영어입니다. 브라우저 도구를 쓸 수
            없거나 분석을 파일 하나로 남겨야 할 때 쓰세요. LibreOffice에서 검증했고, Microsoft Excel에서는 아직 확인하지
            않았습니다. 엑셀에서 예제를 연 뒤 Summary 시트가 OK 9, Marginal 10, Not OK 5인지 확인하세요.
          </p>
          <GageRrWorkbook names={["빈 양식", "예제 데이터 포함", "검증 내용 (영어)"]} />
        </Section>

        <Section title="검증 방법">
          <p>
            600가지 구성(부품 2~15개, 측정자 1~5명, 반복 2~6회)으로 항목 6,000개를 만들어 파이썬 statsmodels로도 계산하고
            약 19만 개의 값을 비교했습니다. 나머지 분석은 SciPy, statsmodels, scikit-learn과 1,200건을 비교했습니다. 최종판에서
            반올림을 넘는 차이는 없었습니다. 같은 방식의 작은 묶음은{" "}
            <a href="https://github.com/Kim-Hakseong/testbench-tools" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">공개 소스 코드</a>에서 자동 시험으로 돌아갑니다.
          </p>
          <p className="text-[13px] text-mute">보고서를 내기 전에 고객사 기준을 먼저 확인하세요. Minitab은 Minitab, LLC의 상표입니다. 이 사이트는 Minitab이나 AIAG와 관계가 없습니다.</p>
        </Section>

        <Faq items={FAQS} title="자주 묻는 질문" />
        <RelatedTools locale="ko" slugs={["measurement-accuracy", "two-point-calibration", "adc-calculator"]} />
      </ToolShell>
    </>
  );
}
