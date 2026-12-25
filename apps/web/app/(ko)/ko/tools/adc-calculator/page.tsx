import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { AdcResolutions } from "@/components/tool/AdcResolutions";
import { AdcTool } from "@/components/tool/AdcTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
  title: "ADC 계산기 — 카운트 ↔ 전압, LSB 크기",
  description:
    "8~24비트 ADC 카운트를 전압으로, 전압을 카운트로 변환하고 LSB 크기를 계산. count/(2^N−1) 규약 명시. 100% 브라우저 내 계산.",
  alternates: toolAlternates("adc-calculator", "ko"),
  openGraph: { url: "/ko/tools/adc-calculator/", images: ["/og/adc-calculator.png"], siteName: "TestBench.tools", title: "ADC 계산기 — 카운트 ↔ 전압, LSB 크기", description: "8~24비트 ADC 카운트를 전압으로, 전압을 카운트로 변환하고 LSB 크기를 계산. count/(2^N−1) 규약 명시. 100% 브라우저 내 계산.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "어떤 변환 규약을 사용하나요?",
    a: "“LSB 크기”에서 고를 수 있습니다. 처음 설정은 count / (2^N − 1)로, 모든 비트가 1인 코드가 정확히 Vref가 됩니다. 데이터시트에는 count / 2^N(풀스케일 = Vref × (1 − 1/2^N))도 많이 나옵니다. 두 방식의 차이는 풀스케일에서 1 LSB이니 값을 비교할 때 먼저 확인하세요.",
  },
  {
    q: "차동 입력이나 음전압은 어떻게 계산하나요?",
    a: "입력 범위에서 “−Vref … +Vref, 2의 보수”를 고르고 읽은 값을 16진수 그대로 넣으세요. 16비트, ±4.096 V라면 1 LSB는 4.096 / 2^15 = 125 µV이고, 0xFF38은 −200이므로 −25 mV입니다.",
  },
  {
    q: "분압 저항을 거친 전압도 계산되나요?",
    a: "네. “ADC 앞단의 분압 저항 또는 증폭기”에 R1과 R2를 넣으면 분압하기 전의 전압으로 결과를 보여 줍니다. 30 kΩ과 10 kΩ이라면 핀에서 1.65 V일 때 입력은 6.6 V입니다.",
  },
  {
    q: "LSB는 몇 볼트인가요?",
    a: "이 규약에서 1 LSB = Vref / (2^N − 1)입니다. 12비트, 3.3V 기준으로 3.3 / 4095 ≈ 0.805861mV — 컨버터가 구분할 수 있는 최소 전압 변화입니다.",
  },
  {
    q: "카운트 2048이 왜 정확히 3.3V의 절반이 아닌가요?",
    a: "4095의 절반은 2047.5로 정수 코드가 아닙니다. 코드 2048은 중간보다 살짝 위라서 2048/4095 × 3.3 = 1.650403V가 됩니다.",
  },
  {
    q: "ADC 오차도 반영되나요?",
    a: "아니요 — 이상적인 전달 함수만 계산합니다. 오프셋, 게인 오차, INL/DNL, 기준전압 드리프트는 데이터시트를 참고하세요.",
  },
  {
    q: "데이터가 업로드되나요?",
    a: "아니요. 모든 계산은 브라우저 안에서 실행됩니다.",
  },
];

const C_SNIPPET = `/* 이상적 ADC 전달 함수, 규약: ratio = count / (2^N - 1) */
float adc_to_voltage(unsigned count, unsigned bits, float vref)
{
    unsigned max_code = (1u << bits) - 1u;
    return (float)count * vref / (float)max_code;
}
/* 12-bit, 3.3 V: 4095 -> 3.3000 V, 2048 -> 1.650403 V
 * LSB = 3.3 / 4095 = 0.805861 mV */`;

export default function Page() {
  return (
    <>
      <JsonLd
        data={toolJsonLd({
          name: "ADC 계산기",
          description: metadata.description!,
          slug: "adc-calculator",
          faqs: FAQS,
          locale: "ko",
        })}
      />
      <ToolShell slug="adc-calculator" locale="ko">
        <AdcTool />
        <AdSlot id="ko-adc-calculator-results" />

        <AnswerBox>
          이 툴은 ADC 카운트를 입력 전압으로, 전압을 카운트로 변환하고 LSB 크기와 그
          코드가 나오는 전압 범위를 알려줍니다. <code>count / (2ᴺ − 1)</code>과{" "}
          <code>count / 2ᴺ</code> 가운데 데이터시트에 맞는 식을 고를 수 있습니다. 계산값이
          데이터시트와 1 LSB 어긋나는 원인은 대개 이 차이입니다. 2의 보수 출력, 분압 저항,
          유효 비트 수(ENOB)도 계산합니다.
        </AnswerBox>

        <Section title="동작 원리">
          <p>
            이상적인 N비트 ADC는 기준전압을 균등한 단계로 나눕니다. 이 규약에서
            최상위 코드(<code>2ᴺ − 1</code>)가 정확히 Vref를 읽으므로{" "}
            <code>V = count × Vref / (2ᴺ − 1)</code>, 1 LSB는{" "}
            <code>Vref / (2ᴺ − 1)</code>입니다. 역방향은 가장 가까운 코드로
            반올림한 뒤 유효 범위로 클램프합니다 — 실제 컨버터가 레일에서
            하는 동작과 같습니다.
          </p>
        </Section>

        <Section title="계산 예제">
          <DataWell>
            12비트 ADC · Vref 3.3 V
            <br />
            count 4095 → <span className="text-ok">3.3000 V</span> (풀 스케일)
            <br />
            count 2048 → 1.650403 V
            <br />
            LSB = 3.3 / 4095 = 0.805861 mV
          </DataWell>
        </Section>

        <Section title="비트 수별 분해능">
          <p>
            분해능(1 LSB)은 구분할 수 있는 가장 작은 전압 차이입니다. 마지막 열은 이상적인
            컨버터의 신호 대 잡음비로 6.02 × N + 1.76 dB이며, 실제 부품은 이보다 낮습니다.
          </p>
          <AdcResolutions locale="ko" />
        </Section>

        <AdSlot id="ko-adc-calculator-content" />

        <Section title="파라미터">
          <ParamsTable
            locale="ko"
            rows={[
              { name: "분해능", value: "8–24비트, 32비트" },
              { name: "계산식", value: "count / (2ᴺ − 1) 또는 count / 2ᴺ" },
              { name: "출력 코드", value: "2진수, 2의 보수, 오프셋 바이너리" },
              { name: "LSB", value: "Vref / (2ᴺ − 1) 또는 Vref / 2ᴺ" },
              { name: "역방향", value: "반올림 또는 내림 후 클램프", note: "0 … 2ᴺ − 1" },
            ]}
          />
        </Section>

        <Section title="C 구현">
          <CodeSnippet language="C" code={C_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools locale="ko" slugs={["plc-analog-scaling", "pt100-calculator", "4-20ma-scaling"]} />
      </ToolShell>
    </>
  );
}
