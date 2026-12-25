import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CrcModels } from "@/components/tool/CrcModels";
import { CustomCrcTool } from "@/components/tool/CustomCrcTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "CRC 計算ツール — CRC-16 Modbus・CCITT、CRC-8、CRC-32";

export const metadata: Metadata = {
  alternates: toolAlternates("custom-crc", "ja"),
  title: TITLE,
  description:
    "CRC をオンラインで計算。Modbus RTU の CRC-16、CCITT、XMODEM、CRC-8、CRC-32 など 51 種類のモデルと任意の生成多項式に対応。HEX・テキスト・ファイルを入力でき、C 言語のコードも出力します。",
  openGraph: {
    url: "/ja/tools/custom-crc/", images: ["/og/custom-crc.png"], siteName: "TestBench.tools", locale: "ja_JP", title: TITLE, type: "website",
    description: "Modbus RTU の CRC-16、CCITT、CRC-8、CRC-32 など 51 種類と任意の多項式で CRC を計算。",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "CRC-16 の計算結果が機器と合いません。なぜですか？",
    a: "初期値、ビット反転、最終 XOR のいずれかが違うか、2 バイトの順序が逆になっている場合がほとんどです。リトルエンディアンとビッグエンディアンの両方の値と比べてみてください。",
  },
  {
    q: "CRC-CCITT と XMODEM の違いは何ですか？",
    a: "多項式はどちらも 0x1021 で、初期値が違います。XMODEM は 0x0000、一般に CCITT-FALSE と呼ばれるものは 0xFFFF です。文字列 123456789 の結果はそれぞれ 0x31C3 と 0x29B1 です。",
  },
  {
    q: "どの CRC が使われているか分からないときは？",
    a: "CRC が正しいと分かっているフレームがあれば、CRC Identifier（英語ページ）で一覧の全モデルを試せます。フレームが 2 つ以上あると、偶然の一致を除けます。",
  },
  {
    q: "ファイルの CRC も計算できますか？",
    a: "できます。ファイルを選ぶかドロップしてください。CRC-32 だけでなく、どのモデルでも計算できます。ファームウェアの HEX ファイルは、先に BIN へ変換してから計算してください。",
  },
  {
    q: "入力したデータは送信されますか？",
    a: "送信されません。ファイルも含めて、すべてブラウザ内で計算します。",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "CRC 計算ツール", description: metadata.description!, slug: "custom-crc", faqs: FAQS, locale: "ja" })} />
      <ToolShell slug="custom-crc" locale="ja">
        <CustomCrcTool start="CRC-16/MODBUS" />
        <AdSlot id="ja-custom-crc-results" />

        <AnswerBox>
          HEX またはテキストを入力すると、その場で CRC を計算します。最初は Modbus RTU
          の CRC-16 に設定されています。一覧から CCITT、XMODEM、CRC-8、CRC-32、CRC-64 など
          51 種類のモデルを選べるほか、ビット幅・生成多項式・初期値・ビット反転・最終 XOR を自由に設定できます。ファイル全体の CRC も計算でき、設定どおりの C コードを出力します。
        </AnswerBox>

        <Section title="計算例: Modbus RTU">
          <p>
            スレーブ 1 の保持レジスタ 0 番から 10 個を読み出す要求です。CRC の 2 バイトを除いた部分を入力します。
          </p>
          <DataWell>
            入力: 01 03 00 00 00 0A
            <br />
            CRC-16/MODBUS: 0xCDC5
            <br />
            送信フレーム: 01 03 00 00 00 0A <span className="text-ok">C5 CD</span>
          </DataWell>
          <p>
            Modbus は下位バイトから送るので、フレームには「バイト (リトルエンディアン)」の値をそのまま付けます。受信フレームを確認するときは CRC まで含めて入力してください。誤りがなければ結果は 0x0000 になります。
          </p>
        </Section>

        <Section title="CRC を決める 5 つのパラメータ">
          <p>
            「CRC-16」という名前だけでは計算方法は決まりません。同じ多項式でも、初期値やビット反転が違えば結果は変わります。機器の値と合わないときは、次の 5 つを仕様書と照合してください。
          </p>
          <ParamsTable
            locale="ja"
            rows={[
              { name: "ビット幅", value: "1～64", note: "CRC の長さ" },
              { name: "生成多項式", value: "HEX", note: "最上位の 1 は省略して書く。例: 0x1021" },
              { name: "初期値 (Init)", value: "HEX", note: "0x0000 か 0xFFFF が多い" },
              { name: "RefIn / RefOut", value: "オン・オフ", note: "入力バイト／結果のビット順を反転" },
              { name: "XorOut", value: "HEX", note: "最後に XOR する値" },
            ]}
          />
          <p>
            仕様書やサンプルコードに 0xA001 や 0xEDB88320 とある場合、それは多項式のビットを反転した表記（右シフト用）です。このツールでは 0x8005、0x04C11DB7 を入力し、RefIn と
            RefOut をオンにします。反転した値を入力すると、その旨を表示します。
          </p>
        </Section>

        <AdSlot id="ja-custom-crc-content" />

        <Section title="対応モデルとチェック値">
          <p>
            チェック値は ASCII 文字列 <code>123456789</code> の CRC です。自作のコードがこの値を返せば、パラメータは正しく実装されています。名称と値は RevEng カタログに従い、サイトの更新のたびに自動テストで照合しています。
          </p>
          <CrcModels locale="ja" />
        </Section>

        <Faq items={FAQS} title="よくある質問" />
        <RelatedTools locale="ja" slugs={["crc-identifier", "hex-srec-bin", "endianness-converter"]} />
      </ToolShell>
    </>
  );
}
