import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { RbdTool } from "@/components/tool/RbdTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "신뢰도 블록 다이어그램 — 직렬·병렬 시스템 신뢰도와 가용도 계산";
const DESCRIPTION =
  "직렬·병렬·k-out-of-n 블록을 중첩해 신뢰도 R(t), 정상 상태 가용도, 연간 정지 시간과 계산 과정을 보여 주는 무료 도구. 데이터는 업로드되지 않습니다.";

export const metadata: Metadata = {
  alternates: toolAlternates("reliability-block-diagram", "ko"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { url: "/ko/tools/reliability-block-diagram/",
    images: ["/og/reliability-block-diagram.png"], siteName: "TestBench.tools", title: TITLE, description: DESCRIPTION, type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "파일이 올라가나요?",
    a: "아니요. 다이어그램은 내 브라우저 안에서 계산하고 그리며, 여는 프로젝트 파일도 브라우저 안에서 읽습니다. 내용은 전송되거나 저장되지 않고, 사이트는 도구가 쓰였다는 횟수만 셉니다. 페이지를 벗어나면 그린 내용은 남지 않습니다.",
  },
  {
    q: "블록에는 어떤 값을 넣나요?",
    a: "MTBF(시간), 고장률(시간당, 100만 시간당, FIT), 또는 0에서 1 사이의 고정 신뢰도 중 하나입니다. 고장률은 일정하다고 보고 R(t) = e^(−λt) 로 계산합니다. 가용도를 구하려면 MTTR 도 필요합니다. 수리에 정말 시간이 들지 않을 때만 0 을 넣으세요.",
  },
  {
    q: "가용도가 왜 안 나오나요?",
    a: "MTTR 이 없거나 고정 신뢰도로 넣은 블록이 있기 때문입니다. 고정 신뢰도만으로는 얼마나 자주 고장 나고 수리되는지 알 수 없습니다. 값을 가정하지 않고 그런 블록을 경로와 함께 보여 줍니다.",
  },
  {
    q: "등가 MTBF 는 무엇인가요?",
    a: "−t / ln R(t) 입니다. 고장률이 일정한 블록 하나가 시간 t 에서 같은 신뢰도를 내려면 필요한 MTBF 입니다. 직렬만 있는 시스템에서는 시스템 MTBF 와 같습니다. 중복 구조는 고장률이 일정하지 않아 t 에 따라 값이 달라지며, 첫 고장까지의 평균 시간이 아닙니다.",
  },
  {
    q: "모델에 없는 것은?",
    a: "블록마다 서로 독립으로 고장 나고 수리된다고 봅니다. 수리 인력 공유, 예비품 부족, 대기 예비의 절체와 절체 실패, 공통 원인 고장은 다루지 않으므로 실제 중복 시스템은 표시값보다 나쁠 수 있습니다.",
  },
  {
    q: "MTBF 예측 결과를 블록으로 쓸 수 있나요?",
    a: "네. MTBF 계산기에서 프로젝트를 저장한 JSON 파일을 여기에 추가하면 보드 하나가 예측 고장률을 가진 블록이 됩니다. 예측에서 분류하지 못한 줄은 고장률에 들어 있지 않으며, 몇 줄인지 알려 줍니다.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "신뢰도 블록 다이어그램", description: DESCRIPTION, slug: "reliability-block-diagram", faqs: FAQS, locale: "ko" })} />
      <ToolShell slug="reliability-block-diagram" locale="ko">
        <RbdTool locale="ko" />
        <AdSlot id="ko-reliability-block-diagram-results" />

        <AnswerBox>
          신뢰도 블록 다이어그램은 시스템이 동작하려면 어느 부분이 동작해야 하는지를
          보여 줍니다. 직렬 블록은 모두 필요하고, 병렬 블록은 서로를 대신하며,
          k-out-of-n 그룹은 n개 중 k개가 있으면 됩니다. 블록마다의 고장률과 수리
          시간으로 임무 시간의 신뢰도, 정상 상태 가용도, 연간 예상 정지 시간을
          계산합니다.
        </AnswerBox>

        <Section title="그룹 계산 방법">
          <p>
            직렬: <code>R = R1 · R2 · … · Rn</code>. 병렬:{" "}
            <code>R = 1 − (1 − R1)(1 − R2)…(1 − Rn)</code>. k-out-of-n 은 k개 이상이
            살아남는 모든 경우의 확률을 더하며, 유닛이 서로 달라도 됩니다. 가용도는
            블록마다 <code>A = MTBF / (MTBF + MTTR)</code> 을 구한 뒤 같은 세 규칙을
            씁니다.
          </p>
          <p>
            불신뢰도와 비가용도를 따로 계산해 두므로 중복이 많은 시스템도 그냥 1로
            뭉개지지 않습니다. 도구 아래의 “계산 과정”에서 블록과 그룹마다의 식과
            대입한 숫자를 볼 수 있습니다.
          </p>
        </Section>

        <Section title="계산 예">
          <p>
            처음에 들어 있는 예제는 직렬 구성입니다. 하나만 있으면 되는 전원 두
            개(MTBF 100,000시간, MTTR 8시간), 둘이 필요한 제어기 세 개(50,000시간,
            4시간), 백플레인 하나(1,000,000시간, 24시간)이며 임무 시간은 1년(8760시간)
            입니다.
          </p>
          <DataWell>
            R(8760) = <span className="text-ok">0.916209</span> · A = <span className="text-ok">0.999976</span> · 정지 시간 연 12.6분 · 등가 MTBF 100,101 h
            <br />
            예비 전원과 예비 제어기가 없으면: R(8760) = 0.6397 · 정지 시간 연 2.31시간
          </DataWell>
        </Section>

        <AdSlot id="ko-reliability-block-diagram-content" />

        <Section title="항목">
          <ParamsTable
            locale="ko"
            rows={[
              { name: "λ", value: "1 / MTBF", note: "일정한 고장률" },
              { name: "R(t)", value: "exp(−λt)", note: "t 에서 블록이 살아 있을 확률" },
              { name: "A", value: "MTBF / (MTBF + MTTR)", note: "사용 가능한 시간의 비율" },
              { name: "정지 시간", value: "(1 − A) × 8760 h", note: "연간 기대값" },
              { name: "MTBF_eq", value: "−t / ln R(t)", note: "중복 구조에서는 t 에 따라 다름" },
            ]}
          />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["mtbf-calculator", "weibull-analysis", "measurement-accuracy"]} locale="ko" />
      </ToolShell>
    </>
  );
}
