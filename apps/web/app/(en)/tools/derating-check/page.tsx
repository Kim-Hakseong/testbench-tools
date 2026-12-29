import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { DeratingLimits } from "@/components/tool/DeratingLimits";
import { DeratingTool } from "@/components/tool/DeratingTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "Derating Check — screen a BOM against NASA EEE-INST-002";
const DESCRIPTION =
  "Free component derating check: import a BOM, enter ratings and stresses, see each line against NASA EEE-INST-002 limits with table and page. No upload.";

export const metadata: Metadata = {
  alternates: toolAlternates("derating-check", "en"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { url: "/tools/derating-check/",
    images: ["/og/derating-check.png"], siteName: "TestBench.tools", title: TITLE, description: DESCRIPTION, type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Is my file uploaded?",
    a: "No. The BOM or worksheet is read and checked by your own browser. Nothing from it is sent or stored; the only thing this site counts is that the tool was used. The list is not kept when you leave the page.",
  },
  {
    q: "Does a pass mean my design is derated correctly?",
    a: "No. This is a screening aid against one document, NASA EEE-INST-002. It checks the figures you type against that document's derating tables. It does not know your circuit, transients, thermal paths or radiation environment, and your project may use another standard or an approved plan of its own.",
  },
  {
    q: "Which edition of the document are the limits from?",
    a: "EEE-INST-002 (NASA/TP-2003-212242), May 2003, with Addendum 1 of April 2008, as published by NASA Goddard at nepp.nasa.gov, downloaded on 30 December 2026. The addendum changes no derating figure. Check that site for a later revision.",
  },
  {
    q: "Can I use it for commercial parts?",
    a: "As a screen, with care. The tables name military styles and are written for space flight hardware. For a commercial part the tool starts from the nearest row: resistors use the “Others” row, ICs the plastic encapsulated table. Aluminium electrolytic capacitors and LEDs have no row at all and are not screened.",
  },
  {
    q: "How do I enter ratings for a large BOM?",
    a: "Import the BOM, download the worksheet, fill the rated and applied columns in a spreadsheet and import the worksheet again. Capacitor voltages, resistor power and fuse ratings written in the BOM text are filled in and marked, so that you can check them.",
  },
  {
    q: "Can I check a BOM I already imported in the MTBF calculator?",
    a: "Yes. The MTBF calculator has a “Derating check” tab that uses the same list.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "Derating Check", description: DESCRIPTION, slug: "derating-check", faqs: FAQS })} />
      <ToolShell slug="derating-check">
        <DeratingTool />
        <AdSlot id="derating-check-results" />

        <AnswerBox>
          Derating means running a part below its rating so that it lasts longer.
          This tool screens a parts list against the derating limits of one
          public document, NASA EEE-INST-002: for every line it shows the applied
          value, the share of the rating, the limit, the margin and the table and
          page the limit comes from. It is a screening aid, not a design approval.
        </AnswerBox>

        <Section title="Worked example">
          <p>
            A 47 µF, 16 V solid tantalum capacitor with 12 V across it in a 50 °C
            ambient, and a 10 kΩ, 1/10 W chip resistor with 3.3 V across it.
          </p>
          <DataWell>
            Tantalum: limit 0.50 × 16 V = 8 V · applied 12 V = 75 % of rated · <span className="text-err">over</span> · Section C1, Table 4
            <br />
            Resistor: P = 1.089 mW · limit 0.5 × 0.1 W = 50 mW below T1 = 70 °C · <span className="text-ok">ok</span> · voltage limit √(0.05 W × 10 kΩ) = 22.36 V · Section R2, Table 4
          </DataWell>
        </Section>

        <AdSlot id="derating-check-content" />

        <Section title="The limits, with table and page">
          <p>
            Page numbers are the ones printed at the foot of each section of the
            document. Each figure was copied twice, the second time without sight
            of the first, and the two copies are compared by a test.
          </p>
          <DeratingLimits />
        </Section>

        <Section title="Where the document can be read two ways">
          <ul className="list-disc space-y-2 pl-5">
            <li>Solid tantalum between 70 and 110 °C: the table states a straight-line slope for wet slug only, so 0.30 is used anywhere above 70 °C.</li>
            <li>Fuse temperature: “an additional derating of 0.2%/°C” is taken as 0.2 percentage points off the factor, the stricter reading.</li>
            <li>Connector voltage: the table says the lower of the two figures, its note says either is acceptable. The lower is used.</li>
            <li>Plastic power devices: the 110 °C / 40 °C note is applied on top of the table’s junction limit.</li>
            <li>Relay temperatures between two printed ranges (such as 84 to 85 °C) take the lower factor.</li>
            <li>Switches above 85 °C: the reduced factor is applied to every switch but thermostatic ones.</li>
            <li>Bidirectional voltage suppressors: their junction temperature row carries no 125 °C / 40 °C note, so none is added.</li>
          </ul>
        </Section>

        <Section title="What is left out">
          <ul className="list-disc space-y-2 pl-5">
            <li>NTC thermistors: the rule that limits the “dissipation constant” to “a maximum increase of 50 times” could not be read with certainty. Only the 100 °C case limit is checked, and such a line is never shown as complete.</li>
            <li>Solid tantalum series resistance (note 4: ohms per volt) is shown as a reminder and not checked.</li>
            <li>Inductor current: the magnetics table gives no current limit.</li>
            <li>No table in the document, so not screened: aluminium electrolytic, mica and variable capacitors, LEDs and other optoelectronics, varistors, solid-state relays, ferrite beads, batteries, motors and circuit boards.</li>
            <li>Radiation derating, the case-by-case derating of high power hybrids, pulse ratings, and magnet wire current density (given for information only).</li>
          </ul>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["mtbf-calculator", "reliability-block-diagram", "weibull-analysis"]} />
      </ToolShell>
    </>
  );
}
