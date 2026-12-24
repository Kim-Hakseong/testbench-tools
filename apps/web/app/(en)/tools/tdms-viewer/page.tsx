import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { TdmsViewerTool } from "@/components/tool/TdmsViewerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/tdms-viewer/" },
  title: "TDMS Viewer — open TDMS files online, plot channels",
  description:
    "Free online NI TDMS viewer: open a .tdms file without LabVIEW, plot its channels and read units, timing and all properties. DAQmx files too. No upload.",
  openGraph: { url: "/tools/tdms-viewer/",
    images: ["/og/tdms-viewer.png"], siteName: "TestBench.tools", title: "TDMS Viewer — open TDMS files online, plot channels", description: "Plot the channels of a TDMS file and read its properties in your browser. No upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "What does this viewer show that the converter doesn't?",
    a: "A look inside: the groups and channels with their types and sample counts, a plot of each channel over its whole length, and the properties (units, timing, scaling) attached to file, group and channel. The converter writes the values to Excel or CSV.",
  },
  {
    q: "Where do TDMS properties come from?",
    a: "LabVIEW and other NI writers attach key-value properties at every level of the hierarchy — file title, group description, channel unit strings, waveform timing attributes like wf_increment. The viewer lists them verbatim next to the object they belong to.",
  },
  {
    q: "Why does my channel show fewer samples than the acquisition ran?",
    a: "TDMS appends data in segments as the writer flushes; an application killed mid-write leaves a truncated final segment. The parser keeps every complete value and drops only the partial tail, so the count reflects what is actually recoverable from the file.",
  },
  {
    q: "Which files are supported?",
    a: "Files from LabVIEW, DAQmx logging and DIAdem: numbers, booleans, texts, time stamps and complex values, interleaved or not, in both byte orders, and raw DAQmx data with its scaling applied. Extended-precision floats, fixed-point numbers and the older .tdm format are not read.",
  },
  {
    q: "Is my file uploaded?",
    a: "No. The browser reads it piece by piece on your own computer.",
  },
];

const PY_SNIPPET = `# The same inspection with NI's Python package (pip install nptdms)
from nptdms import TdmsFile

tdms = TdmsFile.read("run.tdms")
print(dict(tdms.properties))
for group in tdms.groups():
    for ch in group.channels():
        print(group.name, ch.name, len(ch), dict(ch.properties))`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "TDMS Viewer", description: metadata.description!, slug: "tdms-viewer", faqs: FAQS })} />
      <ToolShell slug="tdms-viewer">
        <TdmsViewerTool />
        <AdSlot id="tdms-viewer-results" />

        <AnswerBox>
          This tool opens an NI TDMS measurement file and shows what is inside
          without converting anything: the group and channel tree, each
          channel&apos;s data type and sample count, file/group/channel
          properties. Open a channel to see it plotted over its whole length,
          with its smallest, largest and mean value. The file is read piece by
          piece on your computer and never uploaded.
        </AnswerBox>

        <Section title="The three levels, and why it matters">
          <p>
            TDMS is a three-level model and nothing deeper: the file itself, the
            groups inside it, and the channels inside those. Every level carries
            its own key-value properties, which is the part people are usually
            looking for. A sample rate written once at group level applies to
            every channel under it; a unit string written at channel level
            applies to that channel alone. Reading a value without knowing which
            level its scaling came from is how a plot ends up off by a factor.
          </p>
          <p>
            Internally each object is addressed by a path, and the path is where
            the quoting rule lives:
          </p>
          <DataWell>
            /{"                    "}← the file
            <br />
            /&apos;group1&apos;{"           "}← a group
            <br />
            /&apos;group1&apos;/&apos;ch1&apos;{"     "}← a channel
            <br />
            /&apos;Bob&apos;&apos;s rig&apos;{"      "}← an apostrophe in a name is doubled
          </DataWell>
          <p>
            That last line catches people out when they parse TDMS by hand: a
            name containing an apostrophe is not escaped with a backslash, it is
            written twice. The viewer resolves the paths for you and shows the
            names as they were typed.
          </p>
        </Section>

        <Section title="What the properties tell you">
          <p>
            Properties are free-form — a writer can attach anything — but the
            ones worth hunting for fall into three groups.
          </p>
          <p>
            <strong>Timing.</strong> Waveform attributes describe when the
            samples happened rather than storing a timestamp per sample. A start
            time, an increment and sometimes an offset are enough to reconstruct
            the whole time axis, which is why a channel with a million samples
            can carry three timing properties and no time column.
          </p>
          <p>
            <strong>Scaling and units.</strong> A unit string, gain, offset or
            an explicit scaling entry tells you whether the numbers are already
            in engineering units or still raw counts. This is the information a
            plain CSV export throws away, and the most common reason a converted
            file is quietly wrong.
          </p>
          <p>
            <strong>Provenance.</strong> Operator, test name, hardware serial,
            acquisition settings — whatever the writer recorded. Useless to a
            parser and often the only way to work out which run a file is.
          </p>
          <p>
            Each point of the plot stands for an equal stretch of samples and
            shows the smallest and the largest value in it, so a single spike
            stays visible in a channel of a million samples.
          </p>
        </Section>

        <Section title="Reading a file that was cut short">
          <p>
            TDMS is appended segment by segment as the writer flushes, which is
            what makes it survivable: a process killed mid-acquisition leaves a
            file whose last segment is incomplete but whose earlier segments are
            perfectly good. The viewer keeps every complete value and drops only
            the partial tail, so the sample count you see is what is actually
            recoverable.
          </p>
          <p>
            If that count is lower than the acquisition should have produced,
            the file was truncated rather than misread. Compare it against the
            timing properties — start time plus increment times sample count
            gives the span that actually survived.
          </p>
        </Section>

        <Section title="Worked example">
          <DataWell>
            drop run.tdms →
            <br />
            file · title=&quot;bench run 14&quot; · operator=&quot;hk&quot;
            <br />
            group1 · 2 channels · wf_increment=0.001
            <br />
            ├ ch1 · f64 · 100 samples · unit_string=&quot;V&quot; · gain=1.5
            <br />
            │{"  "}first samples: 0, 0.5, 1, 1.5, …
            <br />
            └ ch2 · f64 · 100 samples · (no unit)
            <br />
            <br />
            ch1 is in volts and pre-scaled; ch2 declares nothing, so its
            <br />
            numbers are whatever the acquisition wrote — check before plotting.
          </DataWell>
        </Section>

        <AdSlot id="tdms-viewer-content" />

        <Section title="Parameters">
          <ParamsTable
            rows={[
              { name: "Input", value: ".tdms", note: "both byte orders, interleaved or not, DAQmx raw data" },
              { name: "Shown", value: "tree · types · counts · plot · min, max, mean · properties · first 10 samples" },
              { name: "Large files", value: "read piece by piece", note: "no upload, no full load" },
              { name: "Not read", value: "extended precision · fixed point · .tdm", note: "named, not guessed at" },
              { name: "Export", value: "→ TDMS to Excel and CSV", note: "linked below the tree" },
            ]}
          />
        </Section>

        <Section title="Python equivalent">
          <CodeSnippet language="Python" code={PY_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["tdms-to-csv", "csv-waveform-plotter", "hex-file-viewer"]} />
      </ToolShell>
    </>
  );
}
