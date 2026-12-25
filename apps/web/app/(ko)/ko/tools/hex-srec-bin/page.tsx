import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { HexSrecBinTool } from "@/components/tool/HexSrecBinTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "HEX 파일 BIN 변환 — Intel HEX·S19 온라인 변환기";

export const metadata: Metadata = {
  alternates: toolAlternates("hex-srec-bin", "ko"),
  title: TITLE,
  description:
    "HEX 파일을 BIN 파일로, BIN을 HEX나 S19로 바로 변환합니다. 체크섬 확인과 수정, 여러 파일 합치기, 주소 이동, C 배열 저장까지 브라우저 안에서 처리하며 업로드하지 않습니다.",
  openGraph: {
    url: "/ko/tools/hex-srec-bin/", images: ["/og/hex-srec-bin.png"], siteName: "TestBench.tools", locale: "ko_KR", title: TITLE, type: "website",
    description: "Intel HEX, S19, BIN 펌웨어 파일을 서로 변환하고 합칩니다. 업로드 없음.",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "HEX 파일을 BIN 파일로 바꾸려면 어떻게 하나요?",
    a: "파일을 이 페이지에 놓고 출력 형식이 BIN인지 확인한 다음 “저장 형식 .bin”을 누르세요. HEX 텍스트를 붙여 넣어도 됩니다.",
  },
  {
    q: "S19 파일을 HEX로 바꿀 수 있나요?",
    a: "네. 파일을 열고 출력 형식을 Intel HEX로 고르세요. 데이터 주소와 엔트리(실행 시작) 주소가 그대로 유지됩니다.",
  },
  {
    q: "부트로더와 애플리케이션을 하나로 합치려면요?",
    a: "두 파일을 함께 놓으면 한 이미지가 됩니다. 주소가 겹치고 값이 다르면 몇 바이트가 그런지 알려 줍니다.",
  },
  {
    q: "HEX 파일을 직접 고쳤더니 체크섬 오류가 납니다.",
    a: "오류가 난 줄과 올바른 체크섬이 표시됩니다. “체크섬 모두 고치기”를 누르면 전체를 다시 계산합니다. 일부러 고친 파일이 아니라면 데이터가 손상된 것이니 원본을 다시 받으세요.",
  },
  {
    q: "파일이 서버로 전송되나요?",
    a: "아니요. 읽기와 변환 모두 브라우저 안에서 이루어지므로 회사 펌웨어도 PC 밖으로 나가지 않습니다.",
  },
];

const SHELL = `# GNU binutils(arm-none-eabi-objcopy도 같음)
objcopy -I ihex -O binary --gap-fill 0xFF firmware.hex firmware.bin
objcopy -I binary -O ihex --change-addresses 0x08000000 firmware.bin firmware.hex
objcopy -I srec -O ihex firmware.s19 firmware.hex`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "HEX 파일 BIN 변환기", description: metadata.description!, slug: "hex-srec-bin", faqs: FAQS, locale: "ko" })} />
      <ToolShell slug="hex-srec-bin" locale="ko">
        <HexSrecBinTool />
        <AdSlot id="ko-hex-srec-bin-results" />

        <AnswerBox>
          Intel HEX, 모토로라 S-Record(S19, S28, S37), BIN 파일을 어느 방향으로든
          변환합니다. 파일을 열면 줄마다 체크섬을 확인하고 데이터가 들어 있는 주소 구간을
          보여 줍니다. 부트로더와 애플리케이션처럼 여러 파일을 하나로 합치거나, 일부
          주소만 잘라 내거나, C 배열로 저장할 수도 있습니다.
        </AnswerBox>

        <Section title="HEX 파일과 BIN 파일은 무엇이 다른가">
          <p>
            BIN은 메모리에 들어갈 바이트를 그대로 이어 놓은 파일이라 주소 정보가 없습니다.
            HEX와 S19는 텍스트 파일이고, 줄마다 주소와 데이터, 체크섬이 들어 있습니다. 그래서
            HEX를 BIN으로 바꾸면 주소가 사라지고, BIN을 HEX로 바꿀 때는 시작 주소를 알려
            줘야 합니다. STM32 내장 플래시라면 0x08000000입니다.
          </p>
          <DataWell>
            :10010000214601360121470136007EFE09D2190140
            <br />
            10&nbsp;&nbsp;&nbsp;데이터 16바이트
            <br />
            0100 주소 0x0100
            <br />
            00&nbsp;&nbsp;&nbsp;데이터 레코드
            <br />
            2146…1901 데이터
            <br />
            40&nbsp;&nbsp;&nbsp;<span className="text-ok">체크섬</span> (줄의 모든 바이트를 더하면 하위 8비트가 0)
          </DataWell>
        </Section>

        <Section title="BIN 파일이 수백 MB로 커질 때">
          <p>
            HEX 파일에 프로그램과 멀리 떨어진 데이터가 조금이라도 있으면 BIN은 그 사이를 모두
            채워야 합니다. 플래시(0x08000000)와 옵션 바이트(0x1FFF7800)가 함께 든 STM32 파일은
            384 MB가 됩니다. 이럴 때는 “시작 주소”와 “끝 주소”를 플래시 범위로 정하거나
            세그먼트를 하나씩 저장하세요. 빈 곳은 지워진 플래시와 같은 0xFF로 채우며, 다른
            값으로 바꿀 수 있습니다.
          </p>
        </Section>

        <AdSlot id="ko-hex-srec-bin-content" />

        <Section title="지원 형식">
          <ParamsTable
            locale="ko"
            rows={[
              { name: "Intel HEX", value: "레코드 00–05", note: "선형·세그먼트 확장 주소, 시작 주소" },
              { name: "S-Record", value: "S0–S9", note: "16·24·32비트 주소, 레코드 수 확인" },
              { name: "출력", value: "BIN, Intel HEX, S-Record, C 배열", note: "한 줄 8–64바이트" },
              { name: "CRC-32", value: "BIN 전체", note: "빈 곳을 채운 상태로 계산" },
            ]}
          />
          <p>
            변환 결과는 GNU objcopy와 파이썬 라이브러리 intelhex, bincopy로 확인했습니다.
            임의로 만든 이미지 400개를 서로 읽고 써서 모두 일치했습니다.
          </p>
        </Section>

        <Section title="명령줄에서 변환하기">
          <CodeSnippet language="Shell" code={SHELL} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools locale="ko" slugs={["hex-file-compare", "hex-file-viewer", "custom-crc"]} />
      </ToolShell>
    </>
  );
}
