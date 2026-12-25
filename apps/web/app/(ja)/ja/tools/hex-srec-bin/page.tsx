import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { HexSrecBinTool } from "@/components/tool/HexSrecBinTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "HEX・BIN 変換ツール — インテル HEX、S レコード対応";

export const metadata: Metadata = {
  alternates: toolAlternates("hex-srec-bin", "ja"),
  title: TITLE,
  description:
    "インテル HEX、モトローラ S レコード（S19・S37）、BIN ファイルをオンラインで相互変換。チェックサムの検査と修正、複数ファイルの結合、アドレス変更、C 配列出力に対応。アップロードはしません。",
  openGraph: {
    url: "/ja/tools/hex-srec-bin/", images: ["/og/hex-srec-bin.png"], siteName: "TestBench.tools", locale: "ja_JP", title: TITLE, type: "website",
    description: "インテル HEX、S レコード、BIN をブラウザ内で相互変換。ファイルは送信されません。",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "HEX ファイルを BIN に変換するには？",
    a: "ファイルをこのページにドロップし、出力形式が BIN になっていることを確認して保存します。HEX のテキストを貼り付けても変換できます。",
  },
  {
    q: "S レコード（S19）をインテル HEX に変換できますか？",
    a: "できます。ファイルを開いて出力形式に Intel HEX を選んでください。アドレスとエントリアドレス（実行開始番地）は保持されます。",
  },
  {
    q: "S1、S2、S3 の違いは何ですか？",
    a: "アドレスの長さです。S1 は 16 ビット、S2 は 24 ビット、S3 は 32 ビットで、終端はそれぞれ S9、S8、S7 になります。出力時は必要な最短のものを自動で選び、手動でも指定できます。",
  },
  {
    q: "複数の HEX ファイルを 1 つにまとめられますか？",
    a: "まとめてドロップすると 1 つのイメージになります。アドレスが重なっていて値が異なる場合は、そのバイト数を表示します。",
  },
  {
    q: "ファイルはサーバーに送信されますか？",
    a: "送信されません。読み込みも変換もブラウザ内で行います。",
  },
];

const SHELL = `# GNU binutils（arm-none-eabi-objcopy も同じ）
objcopy -I ihex -O binary --gap-fill 0xFF firmware.hex firmware.bin
objcopy -I binary -O ihex --change-addresses 0x08000000 firmware.bin firmware.hex
objcopy -I srec -O ihex firmware.s19 firmware.hex`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "HEX・BIN 変換ツール", description: metadata.description!, slug: "hex-srec-bin", faqs: FAQS, locale: "ja" })} />
      <ToolShell slug="hex-srec-bin" locale="ja">
        <HexSrecBinTool />
        <AdSlot id="ja-hex-srec-bin-results" />

        <AnswerBox>
          インテル HEX、モトローラ S レコード（S19・S28・S37）、BIN を相互に変換するツールです。ファイルを開くと全レコードのチェックサムを検査し、データのあるアドレス範囲を一覧表示します。ブートローダとアプリケーションの結合、一部のアドレスだけの切り出し、C 言語の配列としての保存もできます。
        </AnswerBox>

        <Section title="チェックサムの計算方法">
          <p>
            インテル HEX では、行のデータ長からデータの最後までをバイト単位で足し、下位 8
            ビットの 2 の補数をとります。S レコードでは同じく足した値の下位 8 ビットを反転（1 の補数）します。
          </p>
          <DataWell>
            :0100000055AA
            <br />
            01 + 00 + 00 + 00 + 55 = 56 → 100 − 56 = <span className="text-ok">AA</span>
            <br />
            <br />
            S104001000EB
            <br />
            04 + 00 + 10 + 00 = 14 → FF − 14 = <span className="text-ok">EB</span>
          </DataWell>
          <p>
            行を書き換えてチェックサムが合わなくなった場合は、該当行と正しい値が表示され、「チェックサムをすべて修正」で計算し直せます。書き換えた覚えのないファイルで不一致が出たときは、データが壊れています。元のファイルを入手し直してください。
          </p>
        </Section>

        <Section title="HEX から BIN に変換するときの注意">
          <p>
            BIN にはアドレスの情報がなく、離れた領域の間はすべて埋める必要があります。空き領域は消去済みフラッシュと同じ 0xFF で埋めますが、別の値も指定できます。フラッシュ（0x08000000）とオプションバイト（0x1FFF7800）の両方を含む STM32 の HEX ファイルをそのまま BIN にすると 384 MB になります。その場合は開始・終了アドレスをフラッシュの範囲に絞るか、セグメントごとに保存してください。
          </p>
          <p>
            逆に BIN から HEX や S レコードを作るときは、先頭のアドレスを入力します。STM32 の内蔵フラッシュなら 0x08000000 です。
          </p>
        </Section>

        <AdSlot id="ja-hex-srec-bin-content" />

        <Section title="対応形式">
          <ParamsTable
            locale="ja"
            rows={[
              { name: "インテル HEX", value: "レコードタイプ 00～05", note: "拡張リニア・拡張セグメントアドレス" },
              { name: "S レコード", value: "S0～S9", note: "16・24・32 ビットアドレス、レコード数も確認" },
              { name: "出力", value: "BIN、インテル HEX、S レコード、C 配列", note: "1 行 8～64 バイト" },
              { name: "CRC-32", value: "BIN 全体", note: "空き領域を埋めた状態で計算" },
            ]}
          />
          <p>
            変換結果は GNU objcopy、Python の intelhex と bincopy で確認しています。ランダムに作成した 400 個のイメージを相互に読み書きし、すべて一致しました。
          </p>
        </Section>

        <Section title="コマンドラインで変換する場合">
          <CodeSnippet language="Shell" code={SHELL} />
        </Section>

        <Faq items={FAQS} title="よくある質問" />
        <RelatedTools locale="ja" slugs={["hex-file-compare", "hex-file-viewer", "custom-crc"]} />
      </ToolShell>
    </>
  );
}
