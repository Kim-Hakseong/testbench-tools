import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { MtbfTool } from "@/components/tool/MtbfTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "MTBF Calculator — BOM import, MIL-HDBK-217F Notice 2";
const DESCRIPTION =
  "Free MTBF calculator for a whole BOM: import CSV or XLSX, MIL-HDBK-217F Notice 2 parts count and part stress, every factor and page, printable report. Files stay in your browser.";

export const metadata: Metadata = {
  alternates: toolAlternates("mtbf-calculator", "en"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { url: "/tools/mtbf-calculator/",
    images: ["/og/mtbf-calculator.png"], siteName: "TestBench.tools", title: TITLE, description: DESCRIPTION, type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Is my BOM uploaded?",
    a: "No. The file is read, calculated and turned into a report by your own browser. Nothing from it is sent or stored; the only thing this site counts is that the tool was used.",
  },
  {
    q: "Which BOM files can I import?",
    a: "CSV, TSV and XLSX, including the usual exports of KiCad, Altium and OrCAD. You check which column holds the reference, quantity, manufacturer part number, description, value and package before the lines are taken. There is no limit on the number of parts below 20,000 lines.",
  },
  {
    q: "How are part types chosen from a BOM?",
    a: "From the reference designator and the words of the line. The result is marked as estimated until you confirm it. A line whose type cannot be told stays unclassified: it is listed, counted in a warning and left out of the total, never dropped. Memories above 1M bits and FPGAs have no handbook figure and stay unclassified.",
  },
  {
    q: "Parts count or part stress?",
    a: "Parts count (Appendix A) needs only the part type, quality level and environment; the handbook assumes the temperature and stress. Part stress takes your temperatures and stress ratios and is the better figure when you have them. Each line can be moved from one to the other.",
  },
  {
    q: "Which revision of the handbook does this use?",
    a: "MIL-HDBK-217F of 2 December 1991 with Notice 1 (10 July 1992) and Notice 2 (28 February 1995). Notice 2 replaced the resistor, capacitor and connector sections, so results differ from tools that stop at revision F.",
  },
  {
    q: "Why does my hand calculation differ by a few percent?",
    a: "The handbook tables print two significant figures and its worked examples multiply those rounded values. This tool evaluates the equations and rounds only the display. The capacitor example on page 10-6 prints 0.049 failures per million hours; without intermediate rounding it is 0.0466.",
  },
  {
    q: "What is not included?",
    a: "Memories above 1M bits, CMOS above 60,000 gates with features below 0.8 µm in the parts count tables, hybrids and tubes. The surface mount board row of Appendix A is left out because its printed values contradict section 16.2; add the board as a part stress line. The total covers only the parts counted, so treat it as a lower bound if something is missing.",
  },
  {
    q: "How do I include the board and its solder joints?",
    a: "Add one board line per board. For surface mount boards the handbook takes only the device with the largest thermal strain, usually the largest package, and lets it stand for every joint on the board. For leaded parts, enter the number of plated through holes. A board with both kinds needs both lines.",
  },
  {
    q: "Is an MTBF of 100,000 hours a promise that a unit lasts 11 years?",
    a: "No. MTBF is the reciprocal of a constant failure rate. With an MTBF of 100,000 hours, about 63% of units would have failed by 100,000 hours of operation. It says nothing about wear-out.",
  },
  {
    q: "Can you prepare the report for me?",
    a: "Yes, as a paid job from US$149: a MIL-HDBK-217F Notice 2 prediction from your parts list, delivered as PDF with the project file. It is an engineering estimate, not a certification. The calculator itself stays free.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "MTBF Calculator", description: DESCRIPTION, slug: "mtbf-calculator", faqs: FAQS })} />
      <ToolShell slug="mtbf-calculator">
        <MtbfTool />
        <AdSlot id="mtbf-calculator-results" />

        <AnswerBox>
          This tool predicts the MTBF of an electronic assembly from its BOM or
          parts list with MIL-HDBK-217F Notice 2. Imported lines start with the
          parts count method, and any line can be worked by part stress. The
          failure rates are added, and MTBF is one million divided by the total
          in failures per million hours (FPMH).
        </AnswerBox>

        <Section title="From a BOM to a report">
          <p>
            Import the CSV or XLSX your CAD program writes, check the columns,
            then look through the estimated and unclassified lines. “Make report”
            gives a printable page with the assumptions, every line with its
            factors and handbook page, the ten largest contributors and what was
            left out; your browser’s print dialog saves it as PDF. “Save project”
            writes one JSON file to your disk that opens here again.
          </p>
          <p>
            Parts count is <code>λ = Σ N · λg · πQ</code>: a generic rate per part
            type and environment from Appendix A, times a quality factor. A film
            chip resistor in ground fixed has λg .016 (page A-7); of commercial
            quality (πQ 10) that is 0.16 FPMH.
          </p>
        </Section>

        <Section title="Part stress">
          <p>
            A resistor, for example, uses{" "}
            <code>λp = λb · πT · πP · πS · πQ · πE</code>. Microcircuits add die
            and package terms first:{" "}
            <code>λp = (C1 · πT + C2 · πE) · πQ · πL</code>. Every line shows the
            value of each factor and the handbook page it comes from, so a
            reviewer can check it.
          </p>
          <p>
            The method assumes a series system with constant failure rates: any
            listed part failing counts as a failure, and redundancy is not
            modelled.
          </p>
          <p>
            Surface mount solder joints are the exception to the product form.
            Section 16.2 estimates the thermal cycles to failure from the
            strain between board and package, and divides an expected number of
            failures by that life.
          </p>
        </Section>

        <Section title="Worked example">
          <p>The capacitor example on handbook page 10-6, type CQ at 50 °C, fixed ground.</p>
          <DataWell>
            λb .00051 · πT 1.57 · πC .685 (.015 µF) · πV 2.83 (S = .677) · πQ 3 · πE 10
            <br />
            λp = <span className="text-ok">0.0466 FPMH</span> (the handbook rounds each factor first and prints .049)
          </DataWell>
        </Section>

        <AdSlot id="mtbf-calculator-content" />

        <Section title="Parameters">
          <ParamsTable
            rows={[
              { name: "FPMH", value: "failures per 10⁶ hours", note: "1 FPMH = 1000 FIT" },
              { name: "πT", value: "a · exp(−b · (1/(T+273) − 1/298))", note: "junction, case or ambient temperature, as labelled" },
              { name: "πQ", value: "screening level", note: "commercial parts take the highest value" },
              { name: "πE", value: "14 environments, GB to CL", note: "ground benign to cannon launch" },
              { name: "MTBF", value: "10⁶ / Σ λp hours" },
            ]}
          />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["reliability-block-diagram", "fmeca-worksheet", "derating-check"]} />
      </ToolShell>
    </>
  );
}
