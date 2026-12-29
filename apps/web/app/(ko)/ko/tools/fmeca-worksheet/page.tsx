import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { FmecaDefinitions } from "@/components/tool/FmecaDefinitions";
import { FmecaTool } from "@/components/tool/FmecaTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "FMECA 작업표 — MIL-STD-1629A 치명도 Cm·Cr 계산";
const DESCRIPTION =
  "무료 FMECA 양식: MIL-STD-1629A 열, 고장 모드·품목 치명도, 치명도 행렬, CSV·Excel. 고장률은 MTBF 예측에서 가져옵니다. 파일은 업로드되지 않습니다.";

export const metadata: Metadata = {
  alternates: toolAlternates("fmeca-worksheet", "ko"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { url: "/ko/tools/fmeca-worksheet/",
    images: ["/og/fmeca-worksheet.png"], siteName: "TestBench.tools", title: TITLE, description: DESCRIPTION, type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "파일이 올라가나요?",
    a: "아니요. 작업표는 내 브라우저 안에서 편집하고 계산하고 내보내며, 여는 파일도 브라우저에서 읽습니다. 내용은 전송되거나 저장되지 않고, 사이트는 도구가 쓰였다는 횟수만 셉니다. 페이지를 벗어나면 작업표는 남지 않으니 먼저 내보내세요.",
  },
  {
    q: "Cm 과 Cr 은 어떻게 계산하나요?",
    a: "고장 모드 치명도는 Cm = β · α · λp · t 입니다 (MIL-STD-1629A Task 102, 3.2.1.6). 품목 치명도 Cr 은 한 품목의 같은 심각도 등급·임무 단계에 속한 Cm 의 합입니다 (3.2.1.7). λp 는 100만 시간당 고장 수, t 는 시간으로 넣습니다.",
  },
  {
    q: "MIL-STD-1629A 는 지금도 유효한가요?",
    a: "아니요. 미국 국방부가 1998년 8월 4일 Notice 3 으로 폐지했고 대체 군사 규격은 없습니다. 그래도 그 작업표와 치명도 수치는 지금도 많이 요구됩니다. 고객이나 과제가 요구하는 규격을 확인하세요.",
  },
  {
    q: "α 와 β 는 어디서 오나요?",
    a: "직접 넣습니다. α 는 그 부품의 고장 중 해당 모드가 차지하는 몫으로, 고장률 출처 자료나 시험·운용 데이터에서 가져옵니다. β 는 그때 영향이 실제로 일어날 확률에 대한 분석자의 판단입니다. 이 도구에는 고장 모드 비율 표가 없고 추정하지도 않습니다.",
  },
  {
    q: "AIAG-VDA 조치 우선순위(AP)도 계산하나요?",
    a: "아니요. AIAG-VDA 조치 우선순위 표는 저작권이 있어 쓰지 않습니다. 직접 정한 순위로 RPN = S × O × D 를 켤 수 있지만 MIL-STD-1629A 의 항목은 아닙니다.",
  },
  {
    q: "MTBF 예측의 고장률을 가져올 수 있나요?",
    a: "네. MTBF 계산기에서 BOM 을 가져와 프로젝트를 저장한 뒤 그 JSON 파일을 여기에 추가하세요. BOM 줄마다 MIL-HDBK-217F 고장률을 λp 로 넣은 행이 생깁니다. 고장 모드, α, β, 심각도, 작동 시간을 채우면 됩니다.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "FMECA 작업표", description: DESCRIPTION, slug: "fmeca-worksheet", faqs: FAQS, locale: "ko" })} />
      <ToolShell slug="fmeca-worksheet" locale="ko">
        <FmecaTool locale="ko" />
        <AdSlot id="ko-fmeca-worksheet-results" />

        <AnswerBox>
          FMECA 는 품목마다 어떻게 고장 나는지, 그 고장이 무엇을 일으키고 얼마나
          심각한지를 적고 고장 모드를 치명도 순으로 가리는 분석입니다. 이 작업표는
          미국 정부 공개 규격 MIL-STD-1629A(1998년 폐지, 지금도 널리 씀)의 열을
          따릅니다. 고장률, 고장 모드 비율, 영향 확률, 작동 시간으로 고장 모드의
          Cm 과 품목의 Cr 을 계산하고 치명도 행렬을 그립니다.
        </AnswerBox>

        <Section title="Cm 과 Cr">
          <ParamsTable
            rows={[
              { name: "Cm", value: "β · α · λp · t", note: "고장 모드 하나; Task 102, 3.2.1.6, p. 102-4" },
              { name: "Cr", value: "Σ Cm", note: "품목·심각도·임무 단계별; 3.2.1.7, pp. 102-4 ~ 102-5" },
              { name: "β", value: "0 ~ 1", note: "그 모드일 때 영향이 일어날 확률; 3.2.1.2" },
              { name: "α", value: "0 ~ 1", note: "고장 중 이 모드의 몫; 3.2.1.3, p. 102-3" },
              { name: "λp", value: "10⁶ h 당", note: "부품 고장률; 3.2.1.4, p. 102-4" },
              { name: "t", value: "시간", note: "임무 단계의 작동 시간; 3.2.1.5, p. 102-4" },
            ]}
          />
          <p>
            β, α, λp, t 가 다 없는 행은 Cm 이 없고, 그런 모드가 빠진 Cr 은 “≥” 로
            표시합니다. “× 10⁶” 를 켜면 규격 부록 A 처럼 100만을 곱해 보여 주며
            내보낸 열 이름에도 그렇게 적습니다.
          </p>
        </Section>

        <Section title="계산 예">
          <p>
            불러온 예제는 규격 부록 A 의 예입니다 (50.6 항, 1980년판 pp. A-4 ~ A-6).
            기본 고장률 0.10 (100만 시간당)에 πA = 1.5, πE = 40, πQ = 1.2 이므로
            λp = 7.2 입니다. β = 0.5, t = 1 h 이고, 등급 II 의 모드 두 개는 α = 0.3,
            0.2, 등급 IV 의 모드 하나는 α = 0.5 입니다.
          </p>
          <DataWell>
            Cm × 10⁶ = <span className="text-ok">1.08</span>, <span className="text-ok">0.72</span> · Cr(II) × 10⁶ = <span className="text-ok">1.8</span>
          </DataWell>
        </Section>

        <AdSlot id="ko-fmeca-worksheet-content" />

        <Section title="심각도, β, 발생 확률 수준">
          <FmecaDefinitions lang="ko" />
          <p>
            발생 확률 수준은 고장률이 없을 때 쓰는 정성적 방법입니다. 수준은 직접
            고릅니다. 규격은 수준을 이렇게 “정의할 수 있다”고만 하고 경계값이 어느
            쪽인지 정하지 않아, 수치에서 자동으로 매기지 않습니다. 한국어 정의는
            번역이며 영어 원문이 기준입니다.
          </p>
        </Section>

        <Section title="작업표의 열과 파일">
          <p>
            열은 FMEA 작업표(Task 101, Figure 101.3)와 치명도 작업표(Task 102,
            Figure 102.1, p. 102-6)를 따릅니다. CSV·Excel 내보내기는 영어 열 이름에
            Cm, Cr, RPN 을 더해 쓰며, 그 파일을 다시 가져오면 같은 내용이
            돌아옵니다. 직접 만든 표도 윗부분에 품목이나 고장 모드 제목이 있으면
            읽고, 알아보지 못한 열은 이름을 알려 줍니다.
          </p>
          <p>
            치명도 행렬(Task 102, 4, p. 102-5, Figure 102.2)은 가로에 심각도(오른쪽이
            I), 세로에 품목 치명도 Cr(10의 거듭제곱마다 한 줄) 또는 고장 모드의 발생
            확률 수준을 놓습니다.
          </p>
        </Section>

        <Section title="출처와 뺀 것">
          <p>
            MIL-STD-1629A “Procedures for Performing a Failure Mode, Effects and
            Criticality Analysis”, 1980년 11월 24일, Notice 1(1983)·2(1984) 포함.
            NASA Kennedy Space Center 가 extapps.ksc.nasa.gov 에 공개한 사본을
            2026년 12월 30일에 읽었습니다.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Task 103(정비성 정보), Task 104(손상 모드), Task 105(계획)는 다루지 않습니다.</li>
            <li>고장 모드 비율 표와 AIAG-VDA 조치 우선순위 표는 넣지 않았습니다.</li>
            <li>입력한 값을 곱하고 더할 뿐입니다. 고장 모드를 찾거나 영향을 판단해 주지 않습니다.</li>
          </ul>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["mtbf-calculator", "reliability-block-diagram", "derating-check"]} locale="ko" />
      </ToolShell>
    </>
  );
}
