import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { FmecaDefinitions } from "@/components/tool/FmecaDefinitions";
import { FmecaTool } from "@/components/tool/FmecaTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "FMECA Worksheet — MIL-STD-1629A criticality Cm and Cr";
const DESCRIPTION =
  "Free FMECA worksheet: MIL-STD-1629A columns, failure mode and item criticality numbers, criticality matrix, CSV and Excel. Failure rates from an MTBF prediction. No upload.";

export const metadata: Metadata = {
  alternates: toolAlternates("fmeca-worksheet", "en"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { url: "/tools/fmeca-worksheet/",
    images: ["/og/fmeca-worksheet.png"], siteName: "TestBench.tools", title: TITLE, description: DESCRIPTION, type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Is my worksheet or file uploaded?",
    a: "No. The worksheet is edited, calculated and exported by your own browser, and a file you open is read there too. Nothing from it is sent or stored; the only thing this site counts is that the tool was used. The worksheet is not kept when you leave the page, so export it first.",
  },
  {
    q: "How are Cm and Cr calculated?",
    a: "The failure mode criticality number is Cm = β · α · λp · t (MIL-STD-1629A Task 102, 3.2.1.6). The item criticality number Cr is the sum of the Cm of one item under one severity classification and mission phase (3.2.1.7). The tool takes λp in failures per million hours and t in hours.",
  },
  {
    q: "Is MIL-STD-1629A still in force?",
    a: "No. The US Department of Defense cancelled it on 4 August 1998 (Notice 3), without a military replacement. Its worksheets and criticality numbers are still widely asked for. Check which standard your customer or project requires.",
  },
  {
    q: "Where do α and β come from?",
    a: "From you. α is the share of the part’s failures that happen in this mode, taken from failure rate source data or from test and operating data; β is your judgement of how likely the effect then is. The tool has no built-in table of failure mode ratios and does not guess them.",
  },
  {
    q: "Does it calculate AIAG-VDA action priority?",
    a: "No. The AIAG-VDA action priority tables are copyrighted and are not used here. An optional RPN = S × O × D with your own ranks can be switched on; it is not part of MIL-STD-1629A.",
  },
  {
    q: "Can I bring failure rates from an MTBF prediction?",
    a: "Yes. Import your BOM in the MTBF calculator, save the project and add that JSON file here: each BOM line becomes a row with its MIL-HDBK-217F failure rate as λp. Then add the failure modes, α, β, severity and operating time.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "FMECA Worksheet", description: DESCRIPTION, slug: "fmeca-worksheet", faqs: FAQS })} />
      <ToolShell slug="fmeca-worksheet">
        <FmecaTool />
        <AdSlot id="fmeca-worksheet-results" />

        <AnswerBox>
          A FMECA lists how each item can fail, what each failure does and how
          serious it is, and then ranks the failure modes by criticality. This
          worksheet has the columns of MIL-STD-1629A, a public US government
          standard (cancelled in 1998 and still widely used): from the failure
          rate, the failure mode ratio, the effect probability and the operating
          time it works out Cm for each failure mode and Cr for each item, and
          draws the criticality matrix.
        </AnswerBox>

        <Section title="Cm and Cr">
          <ParamsTable
            rows={[
              { name: "Cm", value: "β · α · λp · t", note: "one failure mode; Task 102, 3.2.1.6, p. 102-4" },
              { name: "Cr", value: "Σ Cm", note: "one item, severity and mission phase; 3.2.1.7, pp. 102-4 to 102-5" },
              { name: "β", value: "0 to 1", note: "probability of the effect, given the mode; 3.2.1.2" },
              { name: "α", value: "0 to 1", note: "share of the failures in this mode; 3.2.1.3, p. 102-3" },
              { name: "λp", value: "per 10⁶ h", note: "part failure rate; 3.2.1.4, p. 102-4" },
              { name: "t", value: "hours", note: "operating time in the mission phase; 3.2.1.5, p. 102-4" },
            ]}
          />
          <p>
            A row without all four of β, α, λp and t has no Cm, and a Cr that
            leaves such a mode out is shown with “≥”. With “× 10⁶” ticked the
            numbers are multiplied by a million, as Appendix A of the standard
            writes them; the exported columns say so.
          </p>
        </Section>

        <Section title="Worked example">
          <p>
            The loaded example is the one in Appendix A of the standard (paragraph
            50.6, pp. A-4 to A-6 of the 1980 text). A part has a base rate of 0.10
            per million hours with πA = 1.5, πE = 40 and πQ = 1.2, so λp = 7.2.
            With β = 0.5 and t = 1 h, two modes in category II have α = 0.3 and
            0.2, and one in category IV has α = 0.5.
          </p>
          <DataWell>
            Cm × 10⁶ = <span className="text-ok">1.08</span> and <span className="text-ok">0.72</span> · Cr(II) × 10⁶ = <span className="text-ok">1.8</span>
          </DataWell>
        </Section>

        <AdSlot id="fmeca-worksheet-content" />

        <Section title="Severity, β and occurrence levels">
          <FmecaDefinitions />
          <p>
            The occurrence levels are for the qualitative approach, when there is
            no failure rate. You pick the level: the standard says how a level
            “may be defined” and does not say where a value on a boundary falls,
            so none is assigned from a number.
          </p>
        </Section>

        <Section title="Worksheet columns and files">
          <p>
            The columns are those of the FMEA worksheet (Task 101, Figure 101.3)
            and the criticality worksheet (Task 102, Figure 102.1, p. 102-6).
            CSV and Excel export writes them with English headings and adds Cm,
            Cr and RPN; importing such a file gives the same cells back. A sheet
            of your own is read when its first rows include a heading for the item
            or the failure mode, and columns that are not recognised are named.
          </p>
          <p>
            The criticality matrix (Task 102, 4, p. 102-5 and Figure 102.2) puts
            severity across, category I on the right, and either the item
            criticality number Cr, one line for each power of ten, or the
            occurrence level of each failure mode upwards.
          </p>
        </Section>

        <Section title="Source and what is left out">
          <p>
            MIL-STD-1629A, “Procedures for Performing a Failure Mode, Effects and
            Criticality Analysis”, 24 November 1980, with Notices 1 (1983) and 2
            (1984), read from the copy published by NASA Kennedy Space Center at
            extapps.ksc.nasa.gov on 30 December 2026.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Task 103 (maintainability information), Task 104 (damage modes) and Task 105 (the plan) are not covered.</li>
            <li>No failure mode ratio tables, and no AIAG-VDA action priority tables.</li>
            <li>The tool adds and multiplies what you enter. It does not find failure modes or judge their effects.</li>
          </ul>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["mtbf-calculator", "reliability-block-diagram", "derating-check"]} />
      </ToolShell>
    </>
  );
}
