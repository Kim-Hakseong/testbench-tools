import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, ExampleShot, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { CanLogTool } from "@/components/tool/CanLogTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "BLF to CSV Converter — open Vector BLF and ASC logs online";

export const metadata: Metadata = {
  alternates: toolAlternates("blf-to-csv", "en"),
  title: TITLE,
  description:
    "Free online BLF to CSV and BLF to ASC converter: open Vector, PEAK and candump CAN logs without CANoe, decode the signals with your DBC file. No upload.",
  openGraph: { url: "/tools/blf-to-csv/",
    images: ["/og/blf-to-csv.png"], siteName: "TestBench.tools", title: TITLE, description: "Convert BLF, ASC, TRC and candump logs to CSV or ASC in your browser and decode them with a DBC file. No upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "How do I open a BLF file without CANoe or CANalyzer?",
    a: "Choose it at the top of this page. The page lists every identifier in the log with its number of frames, its period and its last data, and saves the log as CSV or ASC. Nothing has to be installed.",
  },
  {
    q: "How do I convert BLF to CSV with decoded signals?",
    a: "Drop the BLF file and its DBC file together, or add the DBC afterwards. Tick the signals you need and save. The CSV has a time column and one column for each signal, in physical units.",
  },
  {
    q: "Is my log uploaded?",
    a: "No. The browser reads both files on your own computer, and the site has no endpoint that takes files. You can check this by disconnecting from the network before you open the log.",
  },
  {
    q: "Can it convert ASC to BLF?",
    a: "No, it reads BLF but does not write it. CANoe, CANalyzer and most other tools read ASC as well.",
  },
  {
    q: "Which entries of the log are left out?",
    a: "The page reads CAN and CAN FD frames, remote frames and error frames. LIN, FlexRay, Ethernet, bus statistics and markers are counted and not shown.",
  },
  {
    q: "Why does the CSV have empty cells?",
    a: "With a row for every frame, only the signals of that frame have a value. Choose a fixed step to get a full table: each row then holds the last value of every signal.",
  },
];

const PY_SNIPPET = `# The same in a script, with the open-source libraries python-can and cantools
#   pip install python-can cantools
import can, cantools

db = cantools.database.load_file("vehicle.dbc")
for msg in can.LogReader("drive.blf"):
    try:
        print(msg.timestamp, db.decode_message(msg.arbitration_id, msg.data))
    except KeyError:
        pass  # not in the database`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "BLF to CSV & ASC Converter", description: metadata.description!, slug: "blf-to-csv", faqs: FAQS })} />
      <ToolShell slug="blf-to-csv">
        <CanLogTool />
        <AdSlot id="blf-to-csv-results" />

        <AnswerBox>
          BLF is the binary log format of Vector CANoe and CANalyzer. This page
          opens such a log in the browser, shows what is on the bus, and saves it
          as CSV or as the text format ASC. With a DBC file it writes the signals
          in physical units instead of raw bytes. ASC, PEAK TRC and candump logs
          work the same way.
        </AnswerBox>

        <Section title="Example result">
          <ExampleShot src="/examples/blf-to-csv.webp" width={1690} height={1285} alt="BLF log opened in the browser: five CAN messages with their periods, and the decoded signals of EngineData">
            The built-in sample log with its DBC file: 3,320 frames in 20 seconds, the period of every message, and the signals ready to save.
          </ExampleShot>
        </Section>

        <Section title="From a log to a table">
          <p>
            Try it with the sample log: 20 seconds of a made-up vehicle on two
            channels, with its database. Click an identifier to see the signals
            of that message with their last values, and tick those you want. A
            table with one row every 0.1 s then looks like this:
          </p>
          <DataWell>
            Time [s],EngineSpeed [rpm],Gear,CellVoltage4 [V]
            <br />
            0.1,796.5,neutral,
            <br />
            0.2,798.5,neutral,
            <br />
            0.3,798.5,neutral,3.709
          </DataWell>
          <p>
            The battery sends that cell voltage for the first time after 0.2 s,
            so the cell is empty until then. A value is never interpolated: each
            row holds the last one that was on the bus.
          </p>
        </Section>

        <Section title="Finding what is wrong on the bus">
          <p>
            The list of identifiers is useful even without a DBC file. A message
            that should come every 10 ms but has a longest gap of 200 ms was
            interrupted. An identifier with only one or two frames is often a
            wrong one. The number of error frames stands beside the file name.
          </p>
        </Section>

        <AdSlot id="blf-to-csv-content" />

        <Section title="Formats">
          <ParamsTable
            rows={[
              { name: "Vector BLF", value: "read", note: "packed and unpacked, CAN and CAN FD; a log that was cut off opens up to that point" },
              { name: "Vector ASC", value: "read · write", note: "hexadecimal or decimal, absolute or relative times" },
              { name: "PEAK TRC", value: "read", note: "versions 1.0 to 2.1" },
              { name: "candump (can-utils)", value: "read · write", note: "canplayer sends the written log again" },
              { name: "CSV", value: "write", note: "raw frames, or signals with a DBC file" },
              { name: "MF4 bus logs", value: "not here", note: "the MF4 viewer lists their frames" },
            ]}
          />
          <p>
            Checked against python-can, an independent open-source library: 42
            logs with 88,305 frames read the same, and the ASC and candump files
            this page writes read back the same. The real logs among them are
            small test files; most frames were made up. The ASC output was not
            tried in CANoe itself.
          </p>
        </Section>

        <Section title="In a script">
          <CodeSnippet language="Python" code={PY_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["dbc-viewer", "mf4-viewer", "csv-waveform-plotter"]} />
      </ToolShell>
    </>
  );
}
