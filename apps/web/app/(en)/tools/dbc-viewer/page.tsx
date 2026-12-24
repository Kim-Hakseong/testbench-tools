import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, ExampleShot, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { DbcViewerTool } from "@/components/tool/DbcViewerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "DBC File Viewer — decode CAN frames, convert DBC to Excel";

export const metadata: Metadata = {
  alternates: toolAlternates("dbc-viewer", "en"),
  title: TITLE,
  description:
    "Free online DBC viewer: open a CAN database, browse messages and signals, decode a frame to physical values, and convert the DBC to Excel or CSV. No upload.",
  openGraph: { url: "/tools/dbc-viewer/",
    images: ["/og/dbc-viewer.png"], siteName: "TestBench.tools", title: TITLE, description: "Browse a CAN database, decode frames, convert DBC to Excel or CSV in your browser. No upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "How do I open a DBC file without CANdb++?",
    a: "Choose it at the top of this page. A DBC file is plain text, and the page turns it into a list of messages with their signals, value names and comments. Nothing has to be installed.",
  },
  {
    q: "How do I convert a DBC file to Excel?",
    a: "Open the file and press “Save all as Excel”. The workbook has one row for each signal, with the message it belongs to, start bit, length, byte order, factor, offset, limits, unit, value names, receivers and comments.",
  },
  {
    q: "Is the file uploaded?",
    a: "No. It is read by the browser on your own computer, and the site has no endpoint that takes files.",
  },
  {
    q: "What does the start bit mean for Motorola signals?",
    a: "In a DBC file it is the most significant bit of the signal, counted with bit 7 at the left end of each byte. Some tools count Motorola signals from the least significant bit instead, so the same signal can carry another number there. The grid on this page shows the bits themselves.",
  },
  {
    q: "Why does my J1939 message match although the identifier differs?",
    a: "A J1939 identifier also holds a priority and the address of the sender. If the DBC marks a message as J1939, the page compares the parameter group number (PGN) when no message has exactly this identifier.",
  },
  {
    q: "Can it change a DBC file?",
    a: "No, it only reads. To edit one, use CANdb++ or a text editor.",
  },
];

const PY_SNIPPET = `# Decode in a script, with the open-source cantools library
#   pip install cantools
import cantools

db = cantools.database.load_file("vehicle.dbc")
print(db.decode_message(0x100, bytes.fromhex("401F2C0137820005")))`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "DBC File Viewer & Decoder", description: metadata.description!, slug: "dbc-viewer", faqs: FAQS })} />
      <ToolShell slug="dbc-viewer">
        <DbcViewerTool />
        <AdSlot id="dbc-viewer-results" />

        <AnswerBox>
          A DBC file says what the bytes on a CAN bus mean: which signals a
          message carries, where their bits are, and how to turn them into volts,
          degrees or revolutions. This page shows all of that in readable form,
          decodes a frame you paste, and saves the whole database as an Excel or
          CSV table.
        </AnswerBox>

        <Section title="Example result">
          <ExampleShot src="/examples/dbc-viewer.webp" width={1690} height={1863} alt="DBC file opened in the browser: the message EngineData with its decoded signals and a map of their bits in the frame">
            The built-in sample with one frame decoded: 2000 rpm, 150 Nm, 90 °C, and below it the place of every signal in the eight bytes.
          </ExampleShot>
        </Section>

        <Section title="Decoding a frame">
          <p>
            Paste an identifier and the data bytes in hexadecimal, for instance
            from candump or a trace window. The page finds the message, lists
            each signal with its physical value, and dims those that a
            multiplexed frame does not contain. With the sample file:
          </p>
          <DataWell>
            100#401F2C0137820005
            <br />
            EngineSpeed{"        "}bits 0–15, Intel: 0x1F40 = 8000 × 0.25 = <span className="text-ok">2000 rpm</span>
            <br />
            CoolantTemperature{" "}byte 5: 0x82 = 130 × 1 − 40 = <span className="text-ok">90 degC</span>
          </DataWell>
        </Section>

        <Section title="Intel and Motorola byte order">
          <p>
            Most wrong values come from the byte order. An Intel signal starts at
            its lowest bit and grows into the next higher byte. A Motorola signal
            starts at its highest bit and continues at bit 7 of the next byte.
            In the DBC line the digit behind the @ tells which one it is:
          </p>
          <DataWell>
            SG_ EngineSpeed : 0|16<span className="text-ok">@1+</span> (0.25,0) [0|16383.75] &quot;rpm&quot;{"  "}1 = Intel, + = unsigned
            <br />
            SG_ WheelFrontLeft : 7|16<span className="text-ok">@0+</span> (0.01,0) [0|655.35] &quot;km/h&quot;{"  "}0 = Motorola
          </DataWell>
          <p>
            The grid under the signal list shows where each signal lies. Two
            signals that claim the same bit, a common copy-and-paste mistake,
            are easy to see there: one of them is cut short.
          </p>
        </Section>

        <AdSlot id="dbc-viewer-content" />

        <Section title="What it reads">
          <ParamsTable
            rows={[
              { name: "Messages and signals", value: "BO_ · SG_", note: "standard, extended and CAN FD lengths" },
              { name: "Multiplexing", value: "M · m0 · m0M · SG_MUL_VAL_", note: "also switches that depend on other switches" },
              { name: "Texts", value: "CM_ · VAL_ · VAL_TABLE_", note: "Windows code page or UTF-8" },
              { name: "Number types", value: "integer · float32 · float64", note: "SIG_VALTYPE_" },
              { name: "Attributes", value: "cycle time, J1939 format, long names", note: "others are read past" },
              { name: "Lines with errors", value: "listed and left out", note: "the rest of the file still opens" },
            ]}
          />
          <p>
            Checked against cantools, an independent open-source library, with
            187 public DBC files: 29,933 signals had the same definition apart
            from explained cases, and 116,552 decoded values had no difference.
          </p>
        </Section>

        <Section title="In a script">
          <CodeSnippet language="Python" code={PY_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["blf-to-csv", "can-frame-decoder", "can-bit-timing"]} />
      </ToolShell>
    </>
  );
}
