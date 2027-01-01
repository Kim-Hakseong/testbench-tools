import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, ExampleShot, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { BatchInterest } from "@/components/tool/BatchInterest";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { StdfViewerTool } from "@/components/tool/StdfViewerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "STDF Viewer — open STDF files online, convert to CSV or Excel";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/stdf-viewer/" },
  title: TITLE,
  description:
    "Free online STDF viewer: open semiconductor test data (STDF V4, also gzipped), see yield, bins, wafer map and Cpk per test, convert it to CSV or Excel. No upload.",
  openGraph: { url: "/tools/stdf-viewer/",
    images: ["/og/stdf-viewer.png"], siteName: "TestBench.tools", title: TITLE, description: "Yield, bins, wafer map and Cpk from an STDF file, and conversion to CSV or Excel, in your browser. No upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "How do I open an STDF file?",
    a: "Choose it at the top of this page. STDF is a binary format, so a text editor or Excel cannot show it. The page reads the records and shows yield, bins, the wafer map and the statistics of each test.",
  },
  {
    q: "How do I convert STDF to CSV or Excel?",
    a: "Open the file, choose “Every part with all its results” and press Excel or CSV. Each part is a row, each test a column, and the two rows under the heading hold the limits. The second choice gives one row for each test with its limits, failures, mean, deviation and Cpk.",
  },
  {
    q: "Is my test data uploaded?",
    a: "No. Yield and limits are among the most confidential data a fab has. The browser reads the file on your own computer, and the site has no endpoint that takes files. To check this, disconnect from the network before you open the file.",
  },
  {
    q: "How is Cpk calculated here?",
    a: "As the distance from the mean to the nearer limit, divided by three sample standard deviations, over all values of the test in the file. Failing parts and parts tested again are included. For a test with one limit, only that side counts.",
  },
  {
    q: "What happens to parts that were tested twice?",
    a: "Each run is a row of its own in the table and counts in the yield, marked in the column “Retest” if the tester flagged it. The wafer map shows the last result of a die.",
  },
  {
    q: "Which values are shown when a test is scaled, for example in mV?",
    a: "The value as it is stored, in the unit the file names. The scaling exponents of STDF are only a hint for display and are not applied.",
  },
];

const PY_SNIPPET = `# Many lots at once, with the open-source pystdf library
#   pip install pystdf
# writes one CSV-like line for each record
stdf2text lot.stdf > lot.txt
grep '^PTR' lot.txt | cut -d'|' -f2,4,7,8      # test number, site, value, name`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "STDF Viewer & CSV Converter", description: metadata.description!, slug: "stdf-viewer", faqs: FAQS })} />
      <ToolShell slug="stdf-viewer">
        <StdfViewerTool />
        <BatchInterest slug="stdf-viewer" />
        <AdSlot id="stdf-viewer-results" />

        <AnswerBox>
          STDF, the Standard Test Data Format, is what testers from Teradyne,
          Advantest and others write for every lot: each part, each test, each
          measured value. This page opens such a file in the browser, shows what
          failed and where on the wafer, and turns the results into a table for
          Excel or a CSV. Nothing is uploaded.
        </AnswerBox>

        <Section title="Example result">
          <ExampleShot src="/examples/stdf-viewer.webp" width={1690} height={2548} alt="STDF lot opened in the browser: 93.5 % yield, bins, a wafer map, ten tests with Cpk and a histogram">
            The built-in sample lot, made up: 757 of 810 parts passed. The wafer map shows where the failures sit, the histogram where test 3001 crosses its upper limit.
          </ExampleShot>
        </Section>

        <Section title="Where the yield went">
          <p>
            Open the sample lot to see how it works: two wafers of a made-up
            voltage regulator. The bins list says how many parts were lost to
            what. In the list of tests, choose “Most failures first”; the
            histogram below shows whether a test fails because its values
            wander towards a limit or because a few parts are far off.
          </p>
          <p>
            The wafer map answers the next question. Failures around the edge,
            in one corner or in a repeating pattern have different causes. In
            the sample, the second wafer loses parts in one corner, all in the
            bin for accuracy.
          </p>
        </Section>

        <Section title="Reading Cpk">
          <p>
            Cpk says how much room there is between the spread of the values and
            the nearer limit. A Cpk of 1.33 means the limit is four standard
            deviations away from the mean, 1.0 means three. Sort by the lowest
            Cpk to find tests that pass today but have little margin. It assumes
            values that spread like a bell curve; with outliers or two groups of
            values, trust the histogram instead.
          </p>
        </Section>

        <AdSlot id="stdf-viewer-content" />

        <Section title="What it reads">
          <ParamsTable
            rows={[
              { name: "Version", value: "STDF V4", note: "little-endian and big-endian, plain or gzipped" },
              { name: "Results", value: "PTR · MPR · FTR", note: "a test with several pins gets one column for each pin" },
              { name: "Lot and parts", value: "MIR · PIR · PRR · HBR · SBR", note: "several sites in parallel" },
              { name: "Wafers", value: "WIR · WCR · WRR", note: "the map follows the directions given in WCR" },
              { name: "Counted only", value: "GDR · BPS · EPS and others", note: "not shown" },
              { name: "Not read", value: "STDF V3 · scan records of V4-2007 · ATDF", note: "the page says so for another version" },
            ]}
          />
          <p>
            Checked against pystdf, an independent open-source reader: three
            public lots and ten made-up files, 246,607 results without a
            difference. The public lots come from one type of tester; files from
            other testers were not available for a test.
          </p>
        </Section>

        <Section title="On the command line">
          <CodeSnippet language="Shell" code={PY_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["csv-waveform-plotter", "measurement-accuracy", "mdb-viewer"]} />
      </ToolShell>
    </>
  );
}
