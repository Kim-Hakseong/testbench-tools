import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { EndiannessTool } from "@/components/tool/EndiannessTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "엔디안 변환기 — 리틀엔디안 ↔ 빅엔디안";

export const metadata: Metadata = {
  alternates: toolAlternates("endianness-converter", "ko"),
  title: TITLE,
  description:
    "리틀엔디안과 빅엔디안을 온라인에서 바로 변환합니다. HEX 바이트를 넣으면 바이트 순서를 바꾼 결과와 정수·부동소수점으로 읽은 값이 한 번에 나오고, 숫자를 바이트로 바꿀 수도 있습니다.",
  openGraph: {
    url: "/ko/tools/endianness-converter/", images: ["/og/endianness-converter.png"], siteName: "TestBench.tools", locale: "ko_KR", title: TITLE, type: "website",
    description: "리틀엔디안·빅엔디안 변환과 워드 스왑, 정수·부동소수점 값을 한 번에 확인하세요.",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "여러 개의 값이 이어진 덤프는 어떻게 변환하나요?",
    a: "전체를 뒤집으면 값의 순서까지 바뀝니다. 값 하나가 32비트라면 “32비트 값마다 바이트 역순” 결과를 쓰세요. 아래 표에서 값의 크기와 형식을 고르면 하나씩 숫자로 풀어 줍니다.",
  },
  {
    q: "실수(float)도 변환되나요?",
    a: "네. 4바이트는 float32, 8바이트는 float64로 읽은 값이 표에 나옵니다. 00 00 80 3F는 리틀엔디안 float32로 1입니다. 4.6e-41처럼 터무니없이 작은 값이 나오면 순서가 반대인 것입니다.",
  },
  {
    q: "10진수를 리틀엔디안 바이트로 바꾸려면요?",
    a: "입력을 “숫자”로 바꾸고 uint16, int32, float32 같은 형식을 고른 뒤 값을 넣으세요. 맨 위의 큰 결과가 리틀엔디안, 맨 아래가 빅엔디안입니다.",
  },
  {
    q: "비트 순서도 바뀌나요?",
    a: "아니요. 엔디안은 바이트의 순서입니다. 한 바이트 안의 비트 순서는 그대로입니다.",
  },
  {
    q: "입력한 데이터가 서버로 전송되나요?",
    a: "아니요. 모든 계산은 브라우저 안에서 이루어집니다.",
  },
];

const C_SNIPPET = `#include <stdint.h>

uint16_t swap16(uint16_t v) { return (uint16_t)((v >> 8) | (v << 8)); }

uint32_t swap32(uint32_t v)
{
    return (v >> 24) | ((v >> 8) & 0x0000FF00u) | ((v << 8) & 0x00FF0000u) | (v << 24);
}

/* 수신 버퍼에서 읽을 때는 CPU의 엔디안과 상관없는 이 방법이 안전합니다 */
uint32_t read_le32(const uint8_t *p)
{
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "엔디안 변환기", description: metadata.description!, slug: "endianness-converter", faqs: FAQS, locale: "ko" })} />
      <ToolShell slug="endianness-converter" locale="ko">
        <EndiannessTool />
        <AdSlot id="ko-endianness-converter-results" />

        <AnswerBox>
          HEX 바이트를 넣으면 순서를 뒤집은 결과, 16비트 단위 바이트 스왑, 워드 스왑을 모두
          보여 주고, 같은 바이트를 빅엔디안과 리틀엔디안 정수·실수로 읽은 값도 함께
          표시합니다. “숫자”로 바꾸면 10진수나 실수를 바이트로 변환합니다.
        </AnswerBox>

        <Section title="빅엔디안과 리틀엔디안의 차이">
          <p>
            여러 바이트로 된 값을 어느 바이트부터 저장하거나 보내느냐의 차이입니다. 빅엔디안은
            가장 큰 자리(상위 바이트)부터, 리틀엔디안은 가장 작은 자리(하위 바이트)부터 놓습니다.
            x86 PC와 대부분의 ARM MCU는 리틀엔디안이고, TCP/IP와 Modbus 레지스터는
            빅엔디안입니다.
          </p>
          <DataWell>
            값 0x12345678
            <br />
            빅엔디안&nbsp;&nbsp;&nbsp;: 12 34 56 78
            <br />
            리틀엔디안: <span className="text-ok">78 56 34 12</span>
          </DataWell>
        </Section>

        <Section title="리틀엔디안 HEX를 10진수로 바꾸기">
          <p>
            바이트를 거꾸로 적은 다음 평소처럼 변환하면 됩니다. <code>2C 01 00 00</code>은{" "}
            <code>0x0000012C</code>이므로 300입니다. 부호 있는 정수라면 뒤집은 값의 최상위
            비트를 봅니다. <code>FE FF</code>는 <code>0xFFFE</code>이고 최상위 비트가 1이므로
            int16으로는 65534 − 65536 = −2입니다.
          </p>
        </Section>

        <Section title="Modbus와 PLC의 워드 순서">
          <p>
            Modbus는 16비트 레지스터 안에서는 상위 바이트를 먼저 보냅니다. 32비트 정수나
            실수는 레지스터 두 개에 나눠 담는데, 어느 레지스터가 먼저인지는 장비마다 다릅니다.
            그래서 값이 이상할 때는 바이트 전체를 뒤집는 것이 아니라 두 워드를 바꿔야 하는
            경우가 많습니다. 아래 표의 CDAB가 그 순서입니다. 네 가지 순서 가운데 말이 되는
            값이 나오는 것을 고르세요.
          </p>
          <ParamsTable
            locale="ko"
            rows={[
              { name: "ABCD", value: "빅엔디안", note: "네트워크 순서" },
              { name: "DCBA", value: "리틀엔디안", note: "x86, ARM 메모리 덤프" },
              { name: "CDAB", value: "워드 스왑", note: "하위 워드가 먼저인 PLC, 계측기" },
              { name: "BADC", value: "바이트 스왑", note: "16비트마다 바이트가 뒤바뀐 경우" },
            ]}
          />
        </Section>

        <AdSlot id="ko-endianness-converter-content" />

        <Section title="C 코드">
          <CodeSnippet language="C" code={C_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools locale="ko" slugs={["custom-crc", "ieee-754-float", "modbus-frame-decoder"]} />
      </ToolShell>
    </>
  );
}
