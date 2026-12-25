import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { HexCompareTool } from "@/components/tool/HexCompareTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "HEX 파일 비교 — Intel HEX, S19, BIN 펌웨어 비교";

export const metadata: Metadata = {
  alternates: toolAlternates("hex-file-compare", "ko"),
  title: TITLE,
  description:
    "HEX 파일 두 개를 온라인에서 비교합니다. Intel HEX, S19, BIN을 서로 섞어도 되고, 줄 단위가 아니라 주소 단위로 바뀐 바이트만 보여 줍니다. 설치도 업로드도 없습니다.",
  openGraph: {
    url: "/ko/tools/hex-file-compare/", images: ["/og/hex-file-compare.png"], siteName: "TestBench.tools", locale: "ko_KR", title: TITLE, type: "website",
    description: "Intel HEX, S19, BIN 펌웨어 두 개를 주소 기준으로 비교합니다. 업로드 없음.",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "HEX 파일 두 개를 어떻게 비교하나요?",
    a: "양쪽에 파일을 하나씩 열거나, 한쪽에 두 개를 한꺼번에 놓으세요. 값이 다른 주소 구간이 목록으로 나오고, 줄을 누르면 두 파일의 바이트가 위아래로 표시됩니다.",
  },
  {
    q: "HEX와 BIN, S19도 서로 비교되나요?",
    a: "됩니다. BIN은 시작 주소를 직접 넣을 수 있습니다. STM32라면 보통 08000000입니다.",
  },
  {
    q: "같은 소스로 빌드했는데 왜 다른가요?",
    a: "대부분 빌드 날짜, 버전 문자열, 빌드 ID 때문이며 정해진 주소에 짧게 나타납니다. 한 지점부터 끝까지 계속 다르면 그 위치에서 코드 길이가 달라져 뒤쪽이 모두 밀린 것입니다.",
  },
  {
    q: "펌웨어가 아닌 일반 파일도 비교되나요?",
    a: "네. Intel HEX나 S-Record가 아닌 파일은 처음부터 바이트 단위로 비교합니다.",
  },
  {
    q: "파일이 서버로 전송되나요?",
    a: "아니요. 두 파일 모두 브라우저가 PC에서 직접 읽습니다. 네트워크를 끊고 써도 됩니다.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "HEX 파일 비교", description: metadata.description!, slug: "hex-file-compare", faqs: FAQS, locale: "ko" })} />
      <ToolShell slug="hex-file-compare" locale="ko">
        <HexCompareTool />
        <AdSlot id="ko-hex-file-compare-results" />

        <AnswerBox>
          펌웨어 파일 두 개를 주소별로 비교합니다. Intel HEX, 모토로라 S-Record, BIN 중
          어떤 조합이든 됩니다. 줄 길이나 레코드 순서, 파일 형식이 달라도 같은 주소에
          같은 바이트를 쓰면 같은 파일로 봅니다.
        </AnswerBox>

        <Section title="텍스트 비교로는 안 되는 이유">
          <p>
            HEX 파일은 만드는 도구마다 모양이 다릅니다. 한 줄이 16바이트일 수도 32바이트일
            수도 있고, 섹션 순서가 바뀌거나 한쪽은 HEX, 다른 쪽은 S19일 때도 있습니다.
            이런 파일을 텍스트로 비교하면 내용이 같아도 모든 줄이 다르다고 나옵니다. 여기서는
            먼저 두 파일을 읽어 체크섬을 모두 확인하고, 그다음 주소마다 어떤 값이 들어가는지를
            비교합니다.
          </p>
        </Section>

        <Section title="예제">
          <p>
            “예제 보기”를 누르면 같은 프로그램의 두 버전이 열립니다. 1.1은 Intel HEX, 1.2는
            줄이 더 긴 S19입니다. 똑같은 줄은 하나도 없지만 실제로 다른 것은 15바이트뿐입니다.
          </p>
          <DataWell>
            0x08000044&nbsp;&nbsp;1바이트&nbsp;&nbsp;01 → 02 (버전 번호)
            <br />
            0x080000A8&nbsp;&nbsp;2바이트&nbsp;&nbsp;E8 03 → 10 27 (1000 → 10000)
            <br />
            0x08000140&nbsp;&nbsp;8바이트&nbsp;&nbsp;B에만 있음 (끝에 추가된 코드)
            <br />
            0x0800F800&nbsp;&nbsp;4바이트&nbsp;&nbsp;A에만 있음 (새 파일에서 빠진 설정값)
          </DataWell>
        </Section>

        <Section title="칩에 들어 있는 펌웨어 확인하기">
          <p>
            프로그래머로 플래시를 읽어 저장한 뒤 빌드한 HEX 파일과 비교하세요. 읽어 낸
            파일에는 비어 있는 플래시(0xFF)까지 들어 있지만 HEX 파일에는 없습니다. 그래서
            한쪽에만 있는 주소는 0xFF로 놓고 비교합니다. 어느 주소가 파일에 실제로 들어
            있는지 보려면 이 옵션을 끄세요.
          </p>
          <p>
            BIN 파일에는 주소가 없습니다. 상대 파일의 시작 주소에 맞추거나 직접 입력한
            주소에 놓습니다. 갑자기 전부 다르다고 나오면 대개 이 주소가 틀린 것입니다.
          </p>
        </Section>

        <AdSlot id="ko-hex-file-compare-content" />

        <Faq items={FAQS} />
        <RelatedTools locale="ko" slugs={["hex-srec-bin", "hex-file-viewer", "custom-crc"]} />
      </ToolShell>
    </>
  );
}
