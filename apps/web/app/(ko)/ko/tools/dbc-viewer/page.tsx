import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, ExampleShot, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { DbcViewerTool } from "@/components/tool/DbcViewerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "DBC 파일 뷰어 — CAN 프레임 해석, DBC를 Excel로 변환";

export const metadata: Metadata = {
  alternates: toolAlternates("dbc-viewer", "ko"),
  title: TITLE,
  description:
    "CAN DBC 파일을 설치 없이 브라우저에서 엽니다. 메시지와 신호, 비트 위치를 보고, 프레임을 물리값으로 해석하고, Excel·CSV로 저장하세요. 파일은 업로드되지 않습니다.",
  openGraph: { url: "/ko/tools/dbc-viewer/",
    images: ["/og/dbc-viewer.png"], siteName: "TestBench.tools", locale: "ko_KR", title: TITLE, description: "DBC 파일의 메시지와 신호를 보고, CAN 프레임을 해석하고, Excel로 저장하세요. 업로드 없음.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "DBC 파일은 어떻게 여나요?",
    a: "이 페이지 위쪽에서 파일을 선택하면 됩니다. DBC는 텍스트 파일이며, 이 페이지가 메시지와 신호, 값 이름, 설명을 표로 정리해 보여 줍니다. CANdb++나 CANoe를 설치할 필요가 없습니다.",
  },
  {
    q: "DBC 파일이란 무엇인가요?",
    a: "CAN 버스의 바이트가 무엇을 뜻하는지 적어 둔 데이터베이스입니다. 메시지마다 어떤 신호가 어느 비트에 있는지, 계수와 오프셋, 단위가 무엇인지 들어 있습니다. BO_로 시작하는 줄이 메시지, SG_로 시작하는 줄이 신호입니다.",
  },
  {
    q: "DBC를 Excel로 바꾸려면요?",
    a: "파일을 연 뒤 “전체를 Excel로 저장”을 누르세요. 신호마다 한 행이고, 메시지 이름, 시작 비트, 길이, 바이트 순서, 계수, 오프셋, 범위, 단위, 값 이름, 수신 노드, 설명이 열로 들어갑니다.",
  },
  {
    q: "파일이 서버로 올라가나요?",
    a: "아니요. 브라우저가 내 컴퓨터에서 직접 읽습니다. 이 사이트에는 파일을 받는 기능이 없습니다.",
  },
  {
    q: "Motorola 신호의 시작 비트가 다른 프로그램과 다릅니다.",
    a: "DBC 파일에서 Motorola 신호의 시작 비트는 최상위 비트(MSB)입니다. 최하위 비트로 표시하는 프로그램도 있어 같은 신호의 숫자가 다를 수 있습니다. 이 페이지의 비트 표에서 실제 위치를 확인하세요.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "DBC 파일 뷰어", description: metadata.description!, slug: "dbc-viewer", faqs: FAQS, locale: "ko" })} />
      <ToolShell slug="dbc-viewer" locale="ko">
        <DbcViewerTool />
        <AdSlot id="ko-dbc-viewer-results" />

        <AnswerBox>
          CAN DBC 파일을 열어 메시지와 신호를 읽기 쉬운 표로 보여 줍니다. 프레임을
          붙여 넣으면 각 신호를 물리값으로 해석하고, 데이터베이스 전체를 Excel이나
          CSV로 저장합니다. 파일은 내 컴퓨터 밖으로 나가지 않습니다.
        </AnswerBox>

        <Section title="결과 예시">
          <ExampleShot src="/examples/dbc-viewer-ko.webp" width={1690} height={1865} alt="브라우저에서 연 DBC 파일: EngineData 메시지의 해석된 신호와 프레임 안의 비트 위치">
            내장 예제에서 프레임 하나를 해석한 결과입니다. 2000 rpm, 150 Nm, 90 °C이고, 아래에는 각 신호가 8바이트 안에서 차지하는 자리가 보입니다.
          </ExampleShot>
        </Section>

        <Section title="프레임 해석하기">
          <p>
            식별자와 데이터 바이트를 16진수로 붙여 넣으세요. candump나 트레이스
            창에서 복사한 형식도 읽습니다. 멀티플렉스 메시지에서는 그 프레임에
            없는 신호를 흐리게 표시합니다. 예제 파일로 해 보면:
          </p>
          <DataWell>
            100#401F2C0137820005
            <br />
            EngineSpeed{"        "}비트 0–15, Intel: 0x1F40 = 8000 × 0.25 = <span className="text-ok">2000 rpm</span>
            <br />
            CoolantTemperature{" "}바이트 5: 0x82 = 130 × 1 − 40 = <span className="text-ok">90 degC</span>
          </DataWell>
        </Section>

        <Section title="Intel과 Motorola 바이트 순서">
          <p>
            값이 이상하게 나오는 원인은 대부분 바이트 순서입니다. Intel 신호는 가장
            낮은 비트에서 시작해 다음 바이트로 올라가고, Motorola 신호는 가장 높은
            비트에서 시작해 다음 바이트의 비트 7로 이어집니다. DBC 줄에서는 @ 뒤의
            숫자로 구분합니다.
          </p>
          <DataWell>
            SG_ EngineSpeed : 0|16<span className="text-ok">@1+</span> (0.25,0) …{"  "}1 = Intel, + = 부호 없음
            <br />
            SG_ WheelFrontLeft : 7|16<span className="text-ok">@0+</span> (0.01,0) …{"  "}0 = Motorola
          </DataWell>
        </Section>

        <AdSlot id="ko-dbc-viewer-content" />

        <Section title="읽는 내용과 검증">
          <p>
            표준·확장 식별자, CAN FD 길이, 멀티플렉싱(SG_MUL_VAL_ 포함), 값 이름,
            설명, float 신호, 주기, J1939 표시, 32자를 넘는 긴 이름을 읽습니다. 한글
            설명은 UTF-8과 한글 Windows(CP949)로 저장된 파일을 모두 읽습니다. 해석하지 못한 줄은
            목록으로 알려 주고 나머지는 그대로 엽니다.
          </p>
          <p>
            공개된 DBC 파일 187개를 독립 프로그램 cantools와 비교했습니다. 해석한 값
            116,552개에서 차이가 없었습니다.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools locale="ko" slugs={["blf-to-csv", "can-frame-decoder", "can-bit-timing"]} />
      </ToolShell>
    </>
  );
}
