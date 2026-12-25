import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { TdmsToCsvTool } from "@/components/tool/TdmsToCsvTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "TDMS 파일 엑셀 변환 — 열기, CSV 저장까지 온라인";

export const metadata: Metadata = {
  alternates: toolAlternates("tdms-to-csv", "ko"),
  title: TITLE,
  description:
    "TDMS 파일을 LabVIEW 없이 열어 엑셀(xlsx)이나 CSV로 변환합니다. 시간 열을 붙여 주고 DAQmx 스케일도 적용합니다. 파일은 업로드되지 않고 브라우저 안에서만 읽습니다.",
  openGraph: {
    url: "/ko/tools/tdms-to-csv/", images: ["/og/tdms-to-csv.png"], siteName: "TestBench.tools", locale: "ko_KR", title: TITLE, type: "website",
    description: "NI TDMS 파일을 브라우저에서 바로 엑셀이나 CSV로 변환합니다. 업로드 없음.",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "LabVIEW가 없어도 TDMS 파일을 엑셀로 바꿀 수 있나요?",
    a: "네. 이 페이지에서 파일을 열고 채널을 고른 뒤 Excel을 누르면 xlsx 파일이 저장됩니다. LabVIEW도, NI 엑셀 추가 기능도 필요 없습니다.",
  },
  {
    q: "함께 있는 .tdms_index 파일은 무엇인가요?",
    a: "빨리 찾기 위한 색인 파일이며 측정값은 들어 있지 않습니다. 변환할 때는 .tdms 파일만 있으면 됩니다.",
  },
  {
    q: "몇 GB짜리 큰 파일도 되나요?",
    a: "여는 것은 됩니다. 채널 위치만 먼저 읽고 샘플은 저장할 때 읽기 때문입니다. 다만 만들어지는 엑셀이나 CSV가 브라우저 메모리에 들어가야 하므로, 샘플이 수천만 개라면 채널을 나눠 저장하세요.",
  },
  {
    q: "시간 열은 어떻게 만들어지나요?",
    a: "채널에 기록된 샘플 간격(wf_increment)으로 계산합니다. 초 단위와 날짜·시각(UTC) 가운데 고를 수 있습니다. 샘플 간격이 없는 채널에는 시간 열이 붙지 않습니다.",
  },
  {
    q: "측정 파일이 서버로 전송되나요?",
    a: "아니요. 브라우저가 PC에서 직접 읽습니다. 네트워크를 끊은 상태에서도 변환됩니다.",
  },
];

const PY_SNIPPET = `# pip install nptdms pandas openpyxl
from pathlib import Path
from nptdms import TdmsFile

for path in Path("data").glob("*.tdms"):
    frame = TdmsFile.read(path).as_dataframe(time_index=False)
    frame.to_excel(path.with_suffix(".xlsx"))      # 큰 파일은 to_csv가 훨씬 빠릅니다`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "TDMS 파일 엑셀 변환", description: metadata.description!, slug: "tdms-to-csv", faqs: FAQS, locale: "ko" })} />
      <ToolShell slug="tdms-to-csv" locale="ko">
        <TdmsToCsvTool />
        <AdSlot id="ko-tdms-to-csv-results" />

        <AnswerBox>
          LabVIEW나 DAQmx로 저장한 TDMS 파일을 엑셀이나 CSV로 바꿔 줍니다. 파일을 열고
          필요한 채널을 고른 다음 저장하면 됩니다. 시간 열은 파일에 기록된 시작 시각과 샘플
          간격으로 계산하고, DAQmx 원시값은 파일에 들어 있는 스케일을 적용해 실제 단위로
          바꿉니다. 파일은 PC 밖으로 나가지 않습니다.
        </AnswerBox>

        <Section title="TDMS 파일을 여는 방법">
          <p>
            TDMS는 NI가 만든 이진 측정 데이터 형식이라 메모장이나 엑셀에서 바로 열리지
            않습니다. 상황에 따라 이렇게 고르면 됩니다.
          </p>
          <ParamsTable
            locale="ko"
            rows={[
              { name: "이 페이지", value: "설치 없이 엑셀·CSV 저장", note: "보안 때문에 프로그램 설치가 어려운 PC에서도 가능" },
              { name: "NI 엑셀 추가 기능", value: "엑셀에서 직접 열기", note: "Windows용 엑셀에 설치 필요" },
              { name: "DIAdem, LabVIEW", value: "분석과 보고서", note: "유료 라이선스" },
              { name: "Python npTDMS", value: "여러 파일 일괄 처리", note: "아래 코드 참고" },
            ]}
          />
          <p>
            그래프로 먼저 보고 싶다면 같은 사이트의 TDMS Viewer를 쓰세요. 채널 파형과 속성을
            바로 확인할 수 있습니다.
          </p>
        </Section>

        <Section title="변환 결과">
          <p>
            엑셀 파일에는 그룹마다 시트가 하나씩 생기고, 채널 이름과 단위가 첫 행에 들어갑니다.
            파일 속성은 별도 시트에 모입니다. 엑셀 시트는 1,048,576행까지만 담을 수 있으므로
            그보다 긴 그룹은 다음 시트로 이어집니다. CSV는 한 장의 표로 저장합니다.
          </p>
          <DataWell>
            Time [s],Motor/Current [A],Motor/Voltage [V],Motor/Vibration [g]
            <br />
            8.001,1.7626953125,267.822265625,-0.003509521484375
            <br />
            8.002,2.808837890625,311.6455078125,0.01434326171875
          </DataWell>
          <p>
            위는 “예제 측정 파일 열기”로 여는 파일의 일부입니다. 이 파일은 16비트 정수로
            저장되어 있어 스케일을 무시하는 변환기로 열면 2.81 A 대신 4602 같은 값이 나옵니다.
          </p>
        </Section>

        <AdSlot id="ko-tdms-to-csv-content" />

        <Section title="여러 파일을 Python으로 변환하기">
          <CodeSnippet language="Python" code={PY_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools locale="ko" slugs={["tdms-viewer", "csv-waveform-plotter", "gage-rr-calculator"]} />
      </ToolShell>
    </>
  );
}
