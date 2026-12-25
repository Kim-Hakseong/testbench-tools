import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { EndiannessTool } from "@/components/tool/EndiannessTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "エンディアン変換ツール — リトル・ビッグエンディアン";

export const metadata: Metadata = {
  alternates: toolAlternates("endianness-converter", "ja"),
  title: TITLE,
  description:
    "リトルエンディアンとビッグエンディアンをオンラインで変換。2・4・8 バイトの HEX を入力すると、バイトを入れ替えた結果と、整数・浮動小数点として読んだ値を同時に表示。数値からバイト列への変換も可能。",
  openGraph: {
    url: "/ja/tools/endianness-converter/", images: ["/og/endianness-converter.png"], siteName: "TestBench.tools", locale: "ja_JP", title: TITLE, type: "website",
    description: "リトルエンディアンとビッグエンディアンの相互変換。整数・浮動小数点の値も同時に表示。",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "複数の値が並んだダンプを変換するには？",
    a: "全体を逆順にすると値の順番まで入れ替わってしまいます。1 つの値が 32 ビットなら「32 ビットごとにバイト逆順」の結果を使ってください。下の表では、値のサイズと型を選ぶと 1 つずつ数値で表示します。",
  },
  {
    q: "浮動小数点（float）も変換できますか？",
    a: "できます。4 バイトは float32、8 バイトは float64 として読んだ値が表に出ます。00 00 80 3F はリトルエンディアンの float32 で 1 です。4.6e-41 のような極端に小さい値になったら、並び順が逆です。",
  },
  {
    q: "10 進数をリトルエンディアンのバイト列にするには？",
    a: "入力を「数値」に切り替え、uint16・int32・float32 などの型を選んで値を入力します。一番上の結果がリトルエンディアン、一番下がビッグエンディアンです。",
  },
  {
    q: "ビットの順番も変わりますか？",
    a: "変わりません。エンディアンはバイトの並び順のことで、1 バイトの中のビット順はそのままです。",
  },
  {
    q: "入力したデータは送信されますか？",
    a: "送信されません。計算はすべてブラウザ内で行います。",
  },
];

const C_SNIPPET = `#include <stdint.h>

uint16_t swap16(uint16_t v) { return (uint16_t)((v >> 8) | (v << 8)); }

uint32_t swap32(uint32_t v)
{
    return (v >> 24) | ((v >> 8) & 0x0000FF00u) | ((v << 8) & 0x00FF0000u) | (v << 24);
}

/* リトルエンディアンの 4 バイトを読む（CPU のエンディアンに依存しない） */
uint32_t read_le32(const uint8_t *p)
{
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}`;

const PY_SNIPPET = `# Python
import struct
int.from_bytes(bytes.fromhex("78563412"), "little")      # 305419896
struct.unpack("<f", bytes.fromhex("0000803F"))[0]        # 1.0
struct.pack("<h", -2).hex(" ")                           # fe ff

# Excel: A1 に入れた 8 桁の HEX を 4 バイト単位で逆順にする
=MID(A1,7,2)&MID(A1,5,2)&MID(A1,3,2)&MID(A1,1,2)`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "エンディアン変換ツール", description: metadata.description!, slug: "endianness-converter", faqs: FAQS, locale: "ja" })} />
      <ToolShell slug="endianness-converter" locale="ja">
        <EndiannessTool />
        <AdSlot id="ja-endianness-converter-results" />

        <AnswerBox>
          HEX のバイト列を入力すると、全体を逆順にした結果、16 ビット単位のバイトスワップ、ワードスワップをまとめて表示します。同じバイト列をビッグエンディアン・リトルエンディアンの整数や浮動小数点として読んだ値も並べて確認できます。入力を「数値」に切り替えると、10 進数や実数をバイト列に変換します。
        </AnswerBox>

        <Section title="エンディアンとは">
          <p>
            複数バイトの値を、どのバイトから順に並べるかの決まりです。上位バイトから並べるのがビッグエンディアン、下位バイトから並べるのがリトルエンディアンです。x86 の
            PC やほとんどの Arm マイコンはリトルエンディアン、TCP/IP のヘッダや Modbus のレジスタはビッグエンディアンです。
          </p>
          <DataWell>
            値 0x12345678（4 バイト）
            <br />
            ビッグエンディアン&nbsp;: 12 34 56 78
            <br />
            リトルエンディアン&nbsp;: <span className="text-ok">78 56 34 12</span>
          </DataWell>
        </Section>

        <Section title="リトルエンディアンの HEX を 10 進数に直す手順">
          <p>
            バイトを逆に並べ直してから、普通に 10 進数へ変換します。
            <code>2C 01 00 00</code> は <code>0x0000012C</code> なので 300 です。符号付きの場合は、並べ直した値の最上位ビットを見ます。<code>FE FF</code> は{" "}
            <code>0xFFFE</code> で最上位ビットが 1 なので、int16 では 65534 − 65536 = −2
            になります。
          </p>
        </Section>

        <Section title="4 通りの並び順（ワードスワップ）">
          <p>
            Modbus では 16 ビットのレジスタ内は上位バイトが先ですが、32 ビットの値を 2 つのレジスタに分けるとき、どちらのワードを先にするかは機器によって異なります。値がおかしいときは、全体の逆順ではなくワードの入れ替えで直ることがよくあります。表の
            4 列を見比べて、妥当な値になる並びを選んでください。
          </p>
          <ParamsTable
            locale="ja"
            rows={[
              { name: "ABCD", value: "ビッグエンディアン", note: "ネットワークバイトオーダー" },
              { name: "DCBA", value: "リトルエンディアン", note: "x86・Arm のメモリダンプ" },
              { name: "CDAB", value: "ワードスワップ", note: "下位ワードが先の PLC・計測器" },
              { name: "BADC", value: "バイトスワップ", note: "16 ビットごとに上下バイトが逆" },
            ]}
          />
        </Section>

        <AdSlot id="ja-endianness-converter-content" />

        <Section title="C 言語でのエンディアン変換">
          <p>
            受信バッファから値を取り出すときは、ポインタのキャストではなく{" "}
            <code>read_le32</code> のようにシフトで組み立てると、CPU のエンディアンにもアライメントにも左右されません。
          </p>
          <CodeSnippet language="C" code={C_SNIPPET} />
        </Section>

        <Section title="Python と Excel での変換">
          <CodeSnippet language="Python / Excel" code={PY_SNIPPET} />
        </Section>

        <Faq items={FAQS} title="よくある質問" />
        <RelatedTools locale="ja" slugs={["custom-crc", "ieee-754-float", "modbus-frame-decoder"]} />
      </ToolShell>
    </>
  );
}
