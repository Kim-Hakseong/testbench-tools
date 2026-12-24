import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, ExampleShot, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { MdfViewerTool } from "@/components/tool/MdfViewerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "MF4 Viewer — open MF4 and MDF files online, export to CSV";

export const metadata: Metadata = {
  alternates: toolAlternates("mf4-viewer", "en"),
  title: TITLE,
  description:
    "Free online MF4 viewer: open ASAM MDF measurement files (.mf4, .mdf, INCA .dat) without CANape or INCA, plot channels and convert them to CSV. No upload.",
  openGraph: { url: "/tools/mf4-viewer/",
    images: ["/og/mf4-viewer.png"], siteName: "TestBench.tools", title: TITLE, description: "Open MF4, MDF and INCA .dat files in your browser, plot channels, convert to CSV. No upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "How do I open an MF4 file without CANape or INCA?",
    a: "Choose the file at the top of this page. Its channels appear in a list; tick the ones you want to see. You need no installation, licence or account.",
  },
  {
    q: "Is my measurement uploaded?",
    a: "No. The browser reads the file on your own device, a piece at a time, and the site has no endpoint that takes files. You can check this: open the page, disconnect from the network, then open the file.",
  },
  {
    q: "How do I convert MF4 to CSV or Excel?",
    a: "Tick the channels, choose how the rows should be spaced, and press the save button. Excel opens the CSV directly. If your Excel uses decimal commas, as in German or French, choose “1,5 – columns split by semicolons” first.",
  },
  {
    q: "Why are there empty cells in the CSV?",
    a: "Channels in an MF4 file are recorded in groups, and each group has its own time stamps. With a row for every time stamp, a channel is empty wherever only another group was recorded. Choose a fixed step instead to get a full table: every row then holds the last recorded value of each channel.",
  },
  {
    q: "My MF4 only shows CAN_DataFrame channels. Where are the signals?",
    a: "The file is a bus log. It holds the raw frames, with their IDs and bytes, and not the signals in them. Turning bytes into signals takes the DBC file that belongs to that bus. The raw frames can be listed and exported here.",
  },
  {
    q: "Can it open INCA .dat files?",
    a: "Yes, if they are MDF inside, as INCA writes them. Many other programs also use the ending .dat for something else; the page tells you when a file is not MDF.",
  },
  {
    q: "I have an .mdf file from SQL Server. Does this open it?",
    a: "No. SQL Server databases use the same ending, but they have nothing to do with measurement data.",
  },
];

const PY_SNIPPET = `# Many files at once, with the open-source asammdf library
#   pip install asammdf
from pathlib import Path
from asammdf import MDF

for path in Path(".").glob("*.mf4"):
    with MDF(path) as mdf:
        # one table on a 10 ms raster, last value held
        mdf.to_dataframe(raster=0.01).to_csv(path.with_suffix(".csv"))`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "MF4 Viewer & CSV Converter", description: metadata.description!, slug: "mf4-viewer", faqs: FAQS })} />
      <ToolShell slug="mf4-viewer">
        <MdfViewerTool />
        <AdSlot id="mf4-viewer-results" />

        <AnswerBox>
          This page opens MF4 and older MDF files, the measurement format of
          CANape, INCA, vehicle data loggers and Simulink. It lists every
          channel with its unit, plots the ones you tick on a common time axis,
          and writes them to a CSV. The file stays on your computer and is only
          read, never changed.
        </AnswerBox>

        <Section title="Example result">
          <ExampleShot src="/examples/mf4-viewer.webp" width={1690} height={1007} alt="MF4 file opened in the browser: channel list on the left, plots of EngineSpeed and VehicleSpeed over ten minutes">
            The built-in sample: ten minutes of a made-up drive, 8 channels in 3 groups, with engine speed and vehicle speed on one time axis.
          </ExampleShot>
        </Section>

        <Section title="How to use it">
          <p>
            Drop the file on the panel, or open the sample first: ten minutes of
            a made-up drive, with channels at 20 ms, 100 ms and 1 s. Point at a
            channel in the list to see its comment. Tick a channel to plot it.
          </p>
          <p>
            Drag across a plot to look at that stretch more closely; all plots
            move together. Each plot draws the smallest and largest value of
            every screen column, so a single spike in a million samples stays
            visible. The figures above it (min, max, mean) count only the stretch
            on screen.
          </p>
        </Section>

        <Section title="Which rows the CSV should have">
          <p>
            An MF4 file is not one table. A fast group may be recorded every
            10 ms and a slow one every second, and their time stamps rarely
            coincide. There are two ways to make one table of them:
          </p>
          <ParamsTable
            rows={[
              { name: "Every time stamp", value: "nothing changed", note: "each recorded sample once; empty cells between slow samples" },
              { name: "Fixed step", value: "e.g. 0.1 s", note: "a full table; values between two samples are the earlier one, never an average" },
            ]}
          />
          <p>
            Use the first for anything that has to be exact, the second for a
            chart in Excel. A fixed step larger than the original one leaves
            samples out, including short peaks.
          </p>
        </Section>

        <AdSlot id="mf4-viewer-content" />

        <Section title="What it reads">
          <ParamsTable
            rows={[
              { name: "MDF 4.0 – 4.2", value: ".mf4", note: "compressed, unsorted and column-stored data too" },
              { name: "MDF 2 and 3", value: ".mdf · .dat", note: "older CANape and INCA files" },
              { name: "Conversions", value: "linear, rational, formula, tables, texts", note: "shown as physical values" },
              { name: "Unfinished files", value: "read as far as they go", note: "a logger that lost power leaves the file open" },
              { name: "Marked as invalid", value: "left empty", note: "the recorder flags samples it does not trust" },
              { name: "Not read", value: "MDF 4.3 compression (Zstandard, LZ4)", note: "the page says so; attachments and events are not shown" },
            ]}
          />
          <p>
            The reader was compared with asammdf, an independent open-source
            library, on 29 public files (most from CANedge loggers) and on 47
            made-up files in nine versions of the format. MDF 3 was tested on
            files written by asammdf, not on ones that came straight from INCA.
          </p>
        </Section>

        <Section title="Many files at once">
          <p>For a whole folder, a short script is quicker than any page:</p>
          <CodeSnippet language="Python" code={PY_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["tdms-viewer", "can-frame-decoder", "csv-waveform-plotter"]} />
      </ToolShell>
    </>
  );
}
