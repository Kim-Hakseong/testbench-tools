import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { CrcModels } from "@/components/tool/CrcModels";
import { CustomCrcTool } from "@/components/tool/CustomCrcTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "CRC 계산기 — CRC-16 Modbus·CCITT, CRC-8, CRC-32";

export const metadata: Metadata = {
  alternates: toolAlternates("custom-crc", "ko"),
  title: TITLE,
  description:
    "온라인 CRC 계산기: Modbus RTU CRC-16, CCITT, XMODEM, CRC-8, CRC-32 등 51가지 모델을 HEX나 ASCII 입력으로 바로 계산합니다. 다항식을 직접 정할 수도 있고, 전송 바이트 순서도 보여 줍니다.",
  openGraph: { url: "/ko/tools/custom-crc/",
    images: ["/og/custom-crc.png"], siteName: "TestBench.tools", locale: "ko_KR", title: TITLE, description: "Modbus RTU CRC-16, CCITT, CRC-8, CRC-32 등 51가지 모델과 직접 정한 다항식으로 CRC를 계산하세요.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Modbus RTU CRC는 어떻게 계산하나요?",
    a: "“프리셋 불러오기”에서 CRC-16/MODBUS를 고르고 슬레이브 주소부터 데이터 끝까지 HEX로 넣으세요. 프레임에는 “바이트 (리틀엔디안)” 값을 그대로 붙입니다. Modbus는 하위 바이트를 먼저 보내기 때문입니다. 예를 들어 01 03 00 00 00 0A의 CRC는 0xCDC5이고, 전송 순서는 C5 CD입니다.",
  },
  {
    q: "CRC-16 계산 결과가 장비와 다릅니다. 왜 그런가요?",
    a: "CRC-16이라는 이름만으로는 계산 방법이 정해지지 않습니다. 다항식이 같아도 초기값, 비트 반전, 최종 XOR이 다르면 결과가 달라집니다. 바이트 순서가 뒤바뀐 경우도 많으니 리틀엔디안과 빅엔디안 값을 모두 비교해 보세요.",
  },
  {
    q: "어떤 CRC를 쓰는지 모를 때는요?",
    a: "올바른 CRC가 붙은 프레임이 하나 있으면 CRC Identifier 툴에 넣어 보세요. 목록의 모델을 모두 대입해 맞는 것을 찾습니다. 프레임이 두 개 이상이면 우연히 맞는 모델이 걸러집니다.",
  },
  {
    q: "XMODEM과 CCITT-FALSE는 무엇이 다른가요?",
    a: "다항식은 둘 다 0x1021이고 초기값만 다릅니다. XMODEM은 0x0000, CCITT-FALSE는 0xFFFF입니다. 문자열 123456789의 결과는 각각 0x31C3과 0x29B1입니다.",
  },
  {
    q: "파일의 CRC도 계산할 수 있나요?",
    a: "네. 파일을 고르거나 놓으면 CRC-32뿐 아니라 목록의 어떤 모델로도 계산합니다. 펌웨어 HEX 파일은 텍스트 형식이므로 먼저 BIN으로 바꾼 뒤 계산하세요.",
  },
  {
    q: "입력한 데이터가 서버로 전송되나요?",
    a: "아니요. 모든 계산은 브라우저 안에서 이루어집니다.",
  },
];

const C_SNIPPET = `#include <stdint.h>
#include <stddef.h>

/* Modbus RTU CRC-16: 다항식 0x8005(반전하면 0xA001), 초기값 0xFFFF */
uint16_t modbus_crc16(const uint8_t *data, size_t len)
{
    uint16_t crc = 0xFFFF;
    for (size_t i = 0; i < len; i++) {
        crc ^= data[i];
        for (int b = 0; b < 8; b++)
            crc = (crc & 1) ? (uint16_t)((crc >> 1) ^ 0xA001) : (uint16_t)(crc >> 1);
    }
    return crc;   /* 01 03 00 00 00 0A -> 0xCDC5 */
}

/* 프레임 끝에 붙일 때는 하위 바이트가 먼저
 * frame[n]     = crc & 0xFF;   (C5)
 * frame[n + 1] = crc >> 8;     (CD) */`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "CRC 계산기", description: metadata.description!, slug: "custom-crc", faqs: FAQS, locale: "ko" })} />
      <ToolShell slug="custom-crc" locale="ko">
        <CustomCrcTool start="CRC-16/MODBUS" />
        <AdSlot id="ko-custom-crc-results" />

        <AnswerBox>
          HEX나 ASCII 데이터를 넣으면 CRC를 바로 계산합니다. 처음에는 Modbus RTU의
          CRC-16으로 설정되어 있고, 목록에서 CCITT, XMODEM, CRC-8, CRC-32 등 51가지
          모델을 고르거나 폭·다항식·초기값·반전·최종 XOR을 직접 정할 수 있습니다.
        </AnswerBox>

        <Section title="Modbus RTU 예제">
          <p>
            1번 슬레이브의 홀딩 레지스터 0번부터 10개를 읽는 요청입니다. CRC 두
            바이트를 뺀 나머지를 입력합니다.
          </p>
          <DataWell>
            입력: 01 03 00 00 00 0A
            <br />
            CRC-16/MODBUS: 0xCDC5
            <br />
            보낼 프레임: 01 03 00 00 00 0A <span className="text-ok">C5 CD</span>
          </DataWell>
          <p>
            받은 프레임을 확인할 때는 CRC까지 포함해 통째로 넣어 보세요. 오류가
            없으면 CRC-16/MODBUS 결과가 0x0000이 됩니다.
          </p>
        </Section>

        <Section title="다섯 가지 값이 CRC를 정합니다">
          <p>
            <strong className="font-medium text-ink">폭</strong>은 CRC의 비트 수,{" "}
            <strong className="font-medium text-ink">다항식</strong>은 나누는 수입니다.{" "}
            <strong className="font-medium text-ink">초기값</strong>은 레지스터의 시작
            값이고, <strong className="font-medium text-ink">RefIn/RefOut</strong>은
            입력 바이트와 결과의 비트 순서를 뒤집을지, <strong className="font-medium text-ink">XorOut</strong>은
            마지막에 XOR할 값을 정합니다. 문서에 다항식이 0xA001처럼 적혀 있으면 이미
            비트를 뒤집은 값이므로, 여기에는 0x8005를 넣고 RefIn과 RefOut을 켜세요.
            뒤집은 값을 그대로 넣으면 툴이 알려 줍니다.
          </p>
        </Section>

        <AdSlot id="ko-custom-crc-content" />

        <Section title="CRC 모델과 확인값">
          <p>
            확인값은 ASCII 문자열 <code>123456789</code>의 CRC입니다. 직접 만든 코드가
            이 값을 내면 모델이 맞는 것입니다. 이름과 값은 RevEng 카탈로그를 따랐고,
            이 사이트의 자동 시험이 매번 비교합니다.
          </p>
          <CrcModels locale="ko" />
        </Section>

        <Section title="C 코드 (Modbus RTU)">
          <CodeSnippet language="C" code={C_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools locale="ko" slugs={["crc-identifier", "modbus-frame-decoder", "autosar-e2e"]} />
      </ToolShell>
    </>
  );
}
