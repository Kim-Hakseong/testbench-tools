import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { BatchInterest } from "@/components/tool/BatchInterest";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { TdmsToCsvTool } from "@/components/tool/TdmsToCsvTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
  alternates: toolAlternates("tdms-to-csv", "en"),
  title: "TDMS to Excel and CSV Converter — online, no upload",
  description:
    "Free online NI TDMS converter: open a .tdms file, pick channels and save them as Excel or CSV with a time column. Reads DAQmx files with their scaling. Nothing is uploaded.",
  openGraph: { url: "/tools/tdms-to-csv/",
    images: ["/og/tdms-to-csv.png"], siteName: "TestBench.tools", title: "TDMS to Excel and CSV Converter — online, no upload", description: "Free online NI TDMS converter: open a .tdms file, pick channels and save them as Excel or CSV with a time column. Reads DAQmx files with their scaling. Nothing is uploaded.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Is my TDMS file uploaded to a server?",
    a: "No. The browser reads the file on your own computer, piece by piece, and it never leaves your machine, so confidential measurement data stays confidential.",
  },
  {
    q: "How do I convert TDMS to Excel without LabVIEW?",
    a: "Open the file here, tick the channels and press Excel. The workbook has one sheet for each group and one with all properties of the file. A group with more than 1,048,575 samples goes on in a second sheet, because a sheet holds no more. Neither LabVIEW nor NI's add-in for Excel is needed.",
  },
  {
    q: "How large a file can it handle?",
    a: "The page notes where the samples of each channel are and reads them only when they are written out, so a file of several gigabytes opens as fast as a small one. The limit is the result: a CSV or workbook of many millions of values has to fit into the memory of the browser. Export fewer channels at a time then.",
  },
  {
    q: "Which TDMS features are supported?",
    a: "All of what LabVIEW, DAQmx logging and DIAdem usually write: integers, floats, booleans, texts, time stamps and complex numbers, interleaved or not, in both byte orders, and raw DAQmx data. The scalings stored with raw values are applied: linear, polynomial, table, thermocouple, RTD, thermistor, strain gauge, and sums of them. Not read: extended-precision floats, fixed-point numbers and the older .tdm format.",
  },
  {
    q: "What does the CSV look like?",
    a: "One column for each ticked channel, headed group/channel with its unit. A time column stands in front, and again before a channel that was sampled at another rate. Shorter channels end with empty cells. Values keep their full precision.",
  },
  {
    q: "Why do my channels show fewer samples than expected?",
    a: "A TDMS file appends data in segments; an application that crashed mid-write can leave a truncated final segment. The parser keeps every complete value and drops only the incomplete tail, so the sample count reflects what is actually recoverable.",
  },
];

const PY_SNIPPET = `# The same in a script, with the open-source library npTDMS:
#   pip install nptdms
from nptdms import TdmsFile

tdms = TdmsFile.read("measurement.tdms")
for group in tdms.groups():
    for channel in group.channels():
        print(group.name, channel.name, len(channel))
tdms["group1"].as_dataframe().to_csv("measurement.csv")`;

export default function Page() {
  return (
    <>
      <JsonLd
        data={toolJsonLd({
          name: "TDMS to Excel & CSV Converter",
          description: metadata.description!,
          slug: "tdms-to-csv",
          faqs: FAQS,
        })}
      />
      <ToolShell slug="tdms-to-csv">
        <TdmsToCsvTool />
        <BatchInterest slug="tdms-to-csv" />
        <AdSlot id="tdms-to-csv-results" />

        <AnswerBox>
          This tool converts NI TDMS measurement files to Excel or CSV in your
          browser: open a <code>.tdms</code> file, tick the channels you want
          and save them, with a time column calculated from the start time and
          sample interval in the file. Raw values from DAQmx are converted to
          physical units with the scaling the file holds. Nothing is uploaded.
        </AnswerBox>

        <Section title="How it works">
          <p>
            A TDMS file is a chain of segments. Each segment starts with a
            28-byte lead-in — the <code>TDSm</code> tag, a table-of-contents
            bitmask, version and two 64-bit lengths — followed by metadata
            (object paths like <code>/&apos;group&apos;/&apos;channel&apos;</code>, raw-data
            indexes and properties) and then the raw sample bytes,
            channel-after-channel. Because later segments may reuse the previous
            segment&apos;s raw index, a correct reader tracks object state across the
            whole chain.
          </p>
          <p>
            A file logged by NI-DAQmx holds the codes of the converter, not
            volts. The way back to volts, and on to degrees or strain, is written
            in the properties of the channel as a chain of scalings
            (<code>NI_Scale[0]_…</code>). A converter that skips them gives you
            numbers like 4602 instead of 2.81 A. This one follows the chain, and
            marks such channels as “scaled” in the list.
          </p>
        </Section>

        <Section title="Worked example">
          <DataWell>
            sample file: Motor (3 channels, 1 kHz) · Slow (2 channels, 2 Hz)
            <br />
            Time [s],Motor/Current [A],Motor/Voltage [V],Motor/Vibration [g]
            <br />
            8.001,1.7626953125,267.822265625,-0.003509521484375
            <br />
            8.002,2.808837890625,311.6455078125,0.01434326171875
            <br />
            stored as 16-bit codes, scaled with NI_Scale[0]_Linear_Slope
          </DataWell>
        </Section>

        <AdSlot id="tdms-to-csv-content" />

        <Section title="Parameters">
          <ParamsTable
            rows={[
              { name: "Input", value: ".tdms", note: "both byte orders, interleaved or not, DAQmx raw data" },
              { name: "Channel types", value: "int, uint, float, bool, text, time, complex" },
              { name: "Scalings", value: "linear, polynomial, table, thermocouple, RTD, thermistor, strain", note: "applied unless the file says it is scaled already" },
              { name: "Excel", value: "one sheet for each group, one for the properties", note: "dates as real Excel dates" },
              { name: "CSV", value: "one table, UTF-8", note: "decimal point or decimal comma" },
              { name: "Not read", value: "extended precision · fixed point · .tdm", note: "named by the page" },
            ]}
          />
          <p>
            Checked against npTDMS, an independent open-source reader: four
            public files, 107 from its own tests and 1,301 made for this page,
            about 110,000 values. The two agree except for the last digit of a
            time stamp and for type R and S thermocouples around 1150 °C, where
            they pick different ones of two overlapping formulas of NIST and
            differ by less than 0.01 °C.
          </p>
        </Section>

        <Section title="Python equivalent">
          <CodeSnippet language="Python" code={PY_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["tdms-viewer", "csv-waveform-plotter", "hex-file-viewer"]} />
      </ToolShell>
    </>
  );
}
