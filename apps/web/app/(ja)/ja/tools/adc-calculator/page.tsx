import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { AdcResolutions } from "@/components/tool/AdcResolutions";
import { AdcTool } from "@/components/tool/AdcTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "AD 変換 計算ツール — 分解能・電圧・AD 値";

export const metadata: Metadata = {
  alternates: toolAlternates("adc-calculator", "ja"),
  title: TITLE,
  description:
    "AD 変換値と電圧をオンラインで相互換算。8～24 ビットの分解能（1 LSB）、2ᴺ と 2ᴺ−1 の選択、分圧抵抗、差動入力の 2 の補数、有効ビット数 ENOB まで計算できます。",
  openGraph: {
    url: "/ja/tools/adc-calculator/", images: ["/og/adc-calculator.png"], siteName: "TestBench.tools", locale: "ja_JP", title: TITLE, type: "website",
    description: "AD 変換値と電圧の換算、分解能（1 LSB）の計算。分圧抵抗や 2 の補数にも対応。",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "5 V の信号を 3.3 V の AD 入力で測るには？",
    a: "抵抗で分圧します。「ADC 前段の分圧抵抗またはアンプ」に R1 と R2 を入力すると、分圧前の電圧で結果を表示します。R1 = 10 kΩ、R2 = 20 kΩ なら 5 V が 3.33 V になり、3.3 V をわずかに超えるので、R1 を少し大きくしてください。",
  },
  {
    q: "差動入力やマイナスの電圧はどう計算しますか？",
    a: "「−Vref … +Vref、2 の補数」を選び、読み出した値を HEX のまま入力します。16 ビット、±4.096 V の場合、1 LSB は 4.096 ÷ 2¹⁵ = 125 µV で、0xFF38 は −200、つまり −25 mV です。",
  },
  {
    q: "分解能と精度は同じですか？",
    a: "違います。分解能は区別できる最小の電圧差で、精度は基準電圧の誤差、オフセット、ゲイン誤差、非直線性などで決まります。このツールは理想的な変換だけを計算します。",
  },
  {
    q: "平均化で分解能は上がりますか？",
    a: "1 LSB 程度のノイズが乗っていれば上がります。4 倍のサンプルを平均するごとに、およそ 1 ビットです。ノイズがまったくない場合は、何回平均しても同じ値のままです。",
  },
  {
    q: "入力した値は送信されますか？",
    a: "送信されません。計算はすべてブラウザ内で行います。",
  },
];

const C_SNIPPET = `#include <stdint.h>

/* AD 値 → mV。12 ビット、Vref = 3300 mV。+2048 は四捨五入 */
uint32_t adc_to_mv(uint32_t code)
{
    return (code * 3300u + 2048u) >> 12;      /* 2048 -> 1650 mV */
}

/* 16 ビット、2 の補数、±4.096 V（1 LSB = 125 µV） */
int32_t adc_to_uv(uint16_t raw)
{
    return (int32_t)(int16_t)raw * 125;       /* 0xFF38 -> -25000 µV */
}`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "AD 変換 計算ツール", description: metadata.description!, slug: "adc-calculator", faqs: FAQS, locale: "ja" })} />
      <ToolShell slug="adc-calculator" locale="ja">
        <AdcTool topIsVref={false} />
        <AdSlot id="ja-adc-calculator-results" />

        <AnswerBox>
          AD 変換値から電圧、電圧から AD 変換値を計算し、1 LSB の大きさと、その値になる入力電圧の範囲を表示します。最初の設定は 12 ビット、基準電圧 3.3 V です。分圧抵抗やアンプを通した電圧、差動入力の 2 の補数出力も扱えます。
        </AnswerBox>

        <Section title="計算式">
          <p>
            N ビットの AD コンバータは、0 V から基準電圧 Vref までを 2ᴺ 段階に分けます。1 段階の電圧が分解能（1 LSB）です。
          </p>
          <DataWell>
            分解能 = Vref ÷ 2ᴺ
            <br />
            電圧&nbsp;&nbsp; = AD 値 × Vref ÷ 2ᴺ
            <br />
            <br />
            10 ビット、5 V&nbsp;&nbsp;&nbsp;: 5 ÷ 1024 = <span className="text-ok">4.8828 mV</span>
            <br />
            12 ビット、3.3 V : 3.3 ÷ 4096 = <span className="text-ok">0.80566 mV</span>
            <br />
            12 ビット、3.3 V で AD 値 2048 : 2048 × 3.3 ÷ 4096 = <span className="text-ok">1.65 V</span>
          </DataWell>
        </Section>

        <Section title="2ᴺ で割るか、2ᴺ − 1 で割るか">
          <p>
            データシートやサンプルコードには両方の式があります。2ᴺ で割る式では、最大値（12 ビットなら 4095）は Vref より 1 LSB 低い電圧を表します。2ᴺ − 1 で割る式では、最大値がちょうど Vref になります。差は最大でも 1 LSB で、12 ビット以上では誤差に埋もれる大きさですが、手計算とプログラムの結果が最後の桁で合わない原因の多くはこれです。「LSB サイズ」で切り替えられます。
          </p>
          <AdcResolutions locale="ja" />
        </Section>

        <Section title="量子化誤差と有効ビット数">
          <p>
            理想的な AD 変換でも、入力は最も近い段階に丸められるため最大 ±1/2 LSB の量子化誤差が残ります。フルスケールの正弦波に対する SNR はこの誤差だけで決まり、6.02 × N + 1.76 dB
            が上限です。実際のコンバータではノイズとひずみが加わるので、測定した SINAD から{" "}
            <code>ENOB = (SINAD − 1.76) ÷ 6.02</code> で有効ビット数を求めます。12 ビットで
            SINAD が 68 dB なら、有効なのは約 11 ビットです。
          </p>
        </Section>

        <AdSlot id="ja-adc-calculator-content" />

        <Section title="C 言語での換算">
          <CodeSnippet language="C" code={C_SNIPPET} />
        </Section>

        <Faq items={FAQS} title="よくある質問" />
        <RelatedTools locale="ja" slugs={["voltage-divider", "pt100-calculator", "4-20ma-scaling"]} />
      </ToolShell>
    </>
  );
}
