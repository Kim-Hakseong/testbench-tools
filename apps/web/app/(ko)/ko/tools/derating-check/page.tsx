import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { DeratingLimits } from "@/components/tool/DeratingLimits";
import { DeratingTool } from "@/components/tool/DeratingTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "디레이팅 점검 — NASA EEE-INST-002 기준 BOM 점검";
const DESCRIPTION =
  "무료 부품 디레이팅 점검: BOM 을 가져와 정격과 인가값을 넣으면 줄마다 NASA EEE-INST-002 한계와 표·쪽을 보여 줍니다. 파일은 업로드되지 않습니다.";

export const metadata: Metadata = {
  alternates: toolAlternates("derating-check", "ko"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { url: "/ko/tools/derating-check/",
    images: ["/og/derating-check.png"], siteName: "TestBench.tools", title: TITLE, description: DESCRIPTION, type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "파일이 올라가나요?",
    a: "아니요. BOM 과 작업표는 내 브라우저 안에서 읽고 점검합니다. 내용은 전송되거나 저장되지 않고, 사이트는 도구가 쓰였다는 횟수만 셉니다. 페이지를 벗어나면 목록은 남지 않습니다.",
  },
  {
    q: "통과하면 디레이팅이 맞게 된 건가요?",
    a: "아니요. 문서 하나(NASA EEE-INST-002)에 견주는 1차 점검 도구입니다. 입력한 수치를 그 문서의 디레이팅 표와 비교할 뿐이며, 회로, 과도 현상, 열 경로, 방사선 환경은 알지 못합니다. 프로젝트에 따라 다른 규격이나 승인된 자체 기준을 쓸 수 있습니다.",
  },
  {
    q: "어느 판의 문서인가요?",
    a: "EEE-INST-002 (NASA/TP-2003-212242), 2003년 5월, 2008년 4월 Addendum 1 포함입니다. NASA Goddard 가 nepp.nasa.gov 에 공개한 파일을 2026년 12월 30일에 내려받았습니다. Addendum 은 디레이팅 수치를 바꾸지 않습니다. 새 개정판은 그 사이트에서 확인하세요.",
  },
  {
    q: "상용 부품에도 쓸 수 있나요?",
    a: "1차 점검으로는 쓸 수 있지만 주의가 필요합니다. 표는 군용 형식을 적고 있고 우주 비행 장비용입니다. 상용 부품은 가장 가까운 행에서 시작합니다. 저항은 “Others” 행, IC 는 플라스틱 봉지 표입니다. 알루미늄 전해 커패시터와 LED 는 해당 행이 없어 점검하지 않습니다.",
  },
  {
    q: "BOM 이 크면 정격을 어떻게 넣나요?",
    a: "BOM 을 가져온 뒤 작업표를 내려받아 스프레드시트에서 정격과 인가값 열을 채우고 그 작업표를 다시 가져오세요. BOM 글에 적힌 커패시터 전압, 저항 전력, 퓨즈 정격은 자동으로 채우고 표시해 두니 확인하세요.",
  },
  {
    q: "MTBF 계산기에서 가져온 BOM 을 그대로 점검할 수 있나요?",
    a: "네. MTBF 계산기의 “디레이팅 점검” 탭이 같은 목록을 씁니다.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "디레이팅 점검", description: DESCRIPTION, slug: "derating-check", faqs: FAQS, locale: "ko" })} />
      <ToolShell slug="derating-check" locale="ko">
        <DeratingTool locale="ko" />
        <AdSlot id="ko-derating-check-results" />

        <AnswerBox>
          디레이팅은 부품이 오래 가도록 정격보다 낮게 쓰는 것입니다. 이 도구는 공개
          문서 하나인 NASA EEE-INST-002 의 디레이팅 한계에 부품 목록을 견줍니다.
          줄마다 인가값, 정격 대비 비율, 한계, 여유, 그리고 한계가 나온 표와 쪽을
          보여 줍니다. 1차 점검 도구이며 설계 승인이 아닙니다.
        </AnswerBox>

        <Section title="계산 예">
          <p>
            주위 온도 50 °C 에서 12 V 가 걸린 47 µF, 16 V 고체 탄탈 커패시터와,
            3.3 V 가 걸린 10 kΩ, 1/10 W 칩 저항입니다.
          </p>
          <DataWell>
            탄탈: 한계 0.50 × 16 V = 8 V · 인가 12 V = 정격의 75 % · <span className="text-err">초과</span> · Section C1, Table 4
            <br />
            저항: P = 1.089 mW · 한계 0.5 × 0.1 W = 50 mW (T1 = 70 °C 이하) · <span className="text-ok">통과</span> · 전압 한계 √(0.05 W × 10 kΩ) = 22.36 V · Section R2, Table 4
          </DataWell>
        </Section>

        <AdSlot id="ko-derating-check-content" />

        <Section title="한계값과 표·쪽">
          <p>
            쪽 번호는 문서의 각 절 아래에 인쇄된 번호입니다. 수치는 두 번 옮겨
            적었고, 두 번째는 첫 번째를 보지 않고 읽었으며, 두 사본을 시험이 비교합니다.
          </p>
          <DeratingLimits lang="ko" />
        </Section>

        <Section title="문서가 두 가지로 읽히는 곳">
          <ul className="list-disc space-y-2 pl-5">
            <li>70–110 °C 의 고체 탄탈: 표는 습식 탄탈에만 직선 경감을 적었으므로, 70 °C 를 넘으면 0.30 을 씁니다.</li>
            <li>퓨즈 온도: “0.2%/°C 의 추가 경감”은 계수에서 0.2 %p 씩 빼는 것으로 읽었습니다. 더 엄격한 쪽입니다.</li>
            <li>커넥터 전압: 표는 두 값 중 낮은 쪽이라 하고 주는 어느 쪽도 된다고 합니다. 낮은 쪽을 씁니다.</li>
            <li>플라스틱 전력 소자: 110 °C / 40 °C 주를 표의 접합 온도 한계에 더해 적용합니다.</li>
            <li>릴레이 온도가 인쇄된 두 범위 사이(84–85 °C 등)면 낮은 계수를 씁니다.</li>
            <li>85 °C 초과의 스위치: 온도(서모스탯) 스위치를 뺀 모든 스위치에 낮은 계수를 씁니다.</li>
            <li>양방향 전압 억제 다이오드: 접합 온도 행에 125 °C / 40 °C 주가 없어 더하지 않습니다.</li>
          </ul>
        </Section>

        <Section title="뺀 것">
          <ul className="list-disc space-y-2 pl-5">
            <li>NTC 서미스터: “방열 상수”의 “최대 50배 증가”를 제한하는 규칙은 확실하게 읽을 수 없었습니다. 케이스 100 °C 한계만 점검하며, 이런 줄은 완료로 표시하지 않습니다.</li>
            <li>고체 탄탈의 직렬 저항(주 4, V 당 Ω)은 알림으로만 보여 주고 점검하지 않습니다.</li>
            <li>인덕터 전류: 자성 부품 표에는 전류 한계가 없습니다.</li>
            <li>문서에 표가 없어 점검하지 않는 것: 알루미늄 전해·마이카·가변 커패시터, LED 등 광소자, 바리스터, 반도체 릴레이, 페라이트 비드, 전지, 모터, 회로 기판.</li>
            <li>방사선 디레이팅, 고전력 하이브리드의 개별 디레이팅, 펄스 정격, 마그넷 와이어 전류 밀도(참고용으로만 실림).</li>
          </ul>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["mtbf-calculator", "reliability-block-diagram", "weibull-analysis"]} locale="ko" />
      </ToolShell>
    </>
  );
}
