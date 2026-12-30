import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { MtbfTool } from "@/components/tool/MtbfTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "MTBF 계산기 — MIL-HDBK-217F 부품 응력법·BOM 가져오기";
const DESCRIPTION =
  "BOM(CSV·XLSX)을 가져와 MIL-HDBK-217F Notice 2 부품 수 방식과 부품 응력법으로 MTBF 를 계산하는 무료 도구. 계수와 핸드북 쪽 표시, 인쇄용 보고서. 파일은 업로드되지 않습니다.";

export const metadata: Metadata = {
  alternates: toolAlternates("mtbf-calculator", "ko"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { url: "/ko/tools/mtbf-calculator/",
    images: ["/og/mtbf-calculator.png"], siteName: "TestBench.tools", title: TITLE, description: DESCRIPTION, type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "파일이 올라가나요?",
    a: "아니요. 파일 읽기, 계산, 보고서 작성이 모두 내 브라우저 안에서 끝납니다. 파일 내용은 전송되거나 저장되지 않고, 사이트는 도구가 쓰였다는 횟수만 셉니다.",
  },
  {
    q: "어떤 BOM 파일을 가져올 수 있나요?",
    a: "CSV, TSV, XLSX 를 읽습니다. KiCad, Altium, OrCAD 가 내보내는 형식도 됩니다. 참조번호, 수량, 제조사 품번, 설명, 값, 패키지가 어느 열인지 확인한 뒤 가져옵니다. 20,000줄까지 개수 제한이 없습니다.",
  },
  {
    q: "BOM 에서 부품 종류는 어떻게 정하나요?",
    a: "참조번호 앞글자와 줄의 글자로 추정하고, 확정하기 전까지 “추정”으로 표시합니다. 알 수 없는 줄은 “미분류”로 남아 목록에 보이고, 합계에서 빠졌다고 경고합니다. 1M 비트를 넘는 메모리와 FPGA 는 핸드북에 값이 없어 미분류가 됩니다.",
  },
  {
    q: "부품 수 방식과 부품 응력법은 무엇이 다른가요?",
    a: "부품 수 방식(부록 A)은 부품 종류, 품질 등급, 사용 환경만 있으면 되고 온도와 응력은 핸드북 가정을 씁니다. 부품 응력법은 실제 온도와 응력비를 넣으며, 그 값을 알면 더 나은 결과입니다. 줄마다 방식을 바꿀 수 있습니다.",
  },
  {
    q: "어느 판 핸드북을 쓰나요?",
    a: "MIL-HDBK-217F(1991-12-02)에 Notice 1(1992-07-10)과 Notice 2(1995-02-28)를 반영했습니다. Notice 2 에서 저항, 커패시터, 커넥터 절이 바뀌었으므로 F 판만 쓰는 도구와 결과가 다릅니다.",
  },
  {
    q: "손으로 계산한 값과 몇 % 다른 이유는?",
    a: "핸드북 표는 유효숫자 두 자리이고 예제는 반올림한 값을 곱합니다. 이 도구는 식으로 계산하고 표시할 때만 반올림합니다. 10-6쪽 커패시터 예제는 핸드북에 0.049 로 인쇄돼 있지만 중간 반올림 없이는 0.0466 FPMH 입니다.",
  },
  {
    q: "포함되지 않는 것은?",
    a: "1M 비트를 넘는 메모리, 하이브리드, 진공관 등입니다. 부록 A 의 표면실장 기판 행은 인쇄값이 16.2절과 어긋나 넣지 않았으니 기판은 부품 응력 줄로 추가하세요. 합계는 계산에 든 부품만의 값이라 빠진 것이 있으면 실제 고장률은 더 높습니다.",
  },
  {
    q: "MTBF 100,000시간이면 11년은 고장 나지 않나요?",
    a: "아닙니다. MTBF 는 일정한 고장률의 역수입니다. MTBF 가 100,000시간이면 100,000시간 동작할 때까지 약 63% 가 고장 납니다. 마모 수명은 나타내지 않습니다.",
  },
  {
    q: "보고서를 대신 만들어 주나요?",
    a: "네, 유료로 US$149부터입니다. 부품 목록을 받아 MIL-HDBK-217F Notice 2 예측 보고서(PDF)와 프로젝트 파일을 드립니다. 공학적 추정치이며 인증이 아닙니다. 계산기는 계속 무료입니다.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "MTBF 계산기", description: DESCRIPTION, slug: "mtbf-calculator", faqs: FAQS, locale: "ko" })} />
      <ToolShell slug="mtbf-calculator" locale="ko">
        <MtbfTool locale="ko" />
        <AdSlot id="ko-mtbf-calculator-results" />

        <AnswerBox>
          이 툴은 BOM 이나 부품 목록으로 전자 조립품의 MTBF 를 MIL-HDBK-217F Notice 2
          에 따라 계산합니다. 가져온 줄은 부품 수 방식으로 시작하고, 어느 줄이든 부품
          응력법으로 바꿀 수 있습니다. 고장률을 모두 더한 뒤 100만을 그 합(FPMH,
          100만 시간당 고장 수)으로 나눈 값이 MTBF 입니다.
        </AnswerBox>

        <Section title="BOM 에서 보고서까지">
          <p>
            CAD 프로그램이 내보낸 CSV 나 XLSX 를 가져와 열을 확인하고, 추정 줄과 미분류
            줄을 살펴봅니다. “보고서 만들기”를 누르면 가정, 줄별 계수와 핸드북 쪽, 기여
            상위 10개, 빠진 항목이 들어간 인쇄용 문서가 나오고, 브라우저 인쇄 창에서
            PDF 로 저장합니다. “프로젝트 저장”은 JSON 파일 하나를 내 컴퓨터에 만들며
            여기서 다시 열 수 있습니다.
          </p>
          <p>
            부품 수 방식은 <code>λ = Σ N · λg · πQ</code> 입니다. 부록 A 의 부품 종류·환경별
            일반 고장률에 품질 계수를 곱합니다. 고정 지상 환경의 필름 칩 저항은 λg
            .016(A-7쪽)이고, 상용 품질(πQ 10)이면 0.16 FPMH 입니다.
          </p>
        </Section>

        <Section title="부품 응력법">
          <p>
            저항은 <code>λp = λb · πT · πP · πS · πQ · πE</code> 를 씁니다. 집적회로는
            다이와 패키지 항을 먼저 더합니다.{" "}
            <code>λp = (C1 · πT + C2 · πE) · πQ · πL</code>. 줄마다 각 계수의 값과 핸드북
            쪽을 보여 주므로 검토자가 확인할 수 있습니다.
          </p>
          <p>
            고장률이 일정한 직렬 시스템을 가정합니다. 목록의 부품 하나가 고장 나면 고장으로
            보며, 이중화는 반영하지 않습니다.
          </p>
        </Section>

        <Section title="계산 예">
          <p>핸드북 10-6쪽 커패시터 예제. CQ 형, 50 °C, 고정 지상 환경.</p>
          <DataWell>
            λb .00051 · πT 1.57 · πC .685 (.015 µF) · πV 2.83 (S = .677) · πQ 3 · πE 10
            <br />
            λp = <span className="text-ok">0.0466 FPMH</span> (핸드북은 계수를 먼저 반올림해 .049 로 적음)
          </DataWell>
        </Section>

        <AdSlot id="ko-mtbf-calculator-content" />

        <Section title="항목">
          <ParamsTable
            locale="ko"
            rows={[
              { name: "FPMH", value: "10⁶ 시간당 고장 수", note: "1 FPMH = 1000 FIT" },
              { name: "λg", value: "일반 고장률", note: "부품 수 방식, 환경별" },
              { name: "πQ", value: "품질 등급 계수", note: "상용 부품은 가장 큰 값" },
              { name: "πE", value: "14개 환경, GB ~ CL", note: "부품 응력법" },
              { name: "MTBF", value: "10⁶ / Σ λ 시간" },
            ]}
          />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["reliability-block-diagram", "fmeca-worksheet", "derating-check"]} locale="ko" />
      </ToolShell>
    </>
  );
}
