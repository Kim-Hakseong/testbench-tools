import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { RbdTool } from "@/components/tool/RbdTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "Reliability Block Diagram Calculator — availability, k of n";
const DESCRIPTION =
  "Free reliability block diagram tool: nest series, parallel and k-out-of-n blocks; get R(t), steady-state availability, downtime per year and every step. No upload.";

export const metadata: Metadata = {
  alternates: toolAlternates("reliability-block-diagram", "en"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { url: "/tools/reliability-block-diagram/",
    images: ["/og/reliability-block-diagram.png"], siteName: "TestBench.tools", title: TITLE, description: DESCRIPTION, type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Is my diagram or file uploaded?",
    a: "No. The diagram is calculated and drawn by your own browser, and a project file you open is read there too. Nothing from it is sent or stored; the only thing this site counts is that the tool was used. The diagram is not kept when you leave the page.",
  },
  {
    q: "What can a block be given as?",
    a: "An MTBF in hours, a failure rate per hour, per million hours or in FIT, or a fixed reliability between 0 and 1. A failure rate assumes a constant rate, so R(t) = e^(−λt). For availability the block also needs an MTTR; enter 0 only if repair really takes no time.",
  },
  {
    q: "Why is availability missing?",
    a: "Some block has no MTTR or is a fixed reliability, which says nothing about how often it fails and is repaired. The tool lists each such block with its path instead of assuming a value.",
  },
  {
    q: "What does equivalent MTBF mean?",
    a: "It is −t / ln R(t): the MTBF that one block with a constant failure rate would need to reach the same reliability at time t. For a pure series system it is the system MTBF. With redundancy the failure rate is not constant, the figure changes with t and it is not the mean time to first failure.",
  },
  {
    q: "What does the model leave out?",
    a: "Every block is assumed to fail and be repaired independently of the others. Shared repair crews, limited spares, standby units that are switched in, switching failures and common cause failures are not modelled, so real redundant systems can do worse than the figure shown.",
  },
  {
    q: "Can I use an MTBF prediction as a block?",
    a: "Yes. Save the project in the MTBF calculator and add that JSON file here: the board becomes one block with its predicted failure rate. Lines the prediction could not classify are not in the rate, and the tool says how many.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "Reliability Block Diagram", description: DESCRIPTION, slug: "reliability-block-diagram", faqs: FAQS })} />
      <ToolShell slug="reliability-block-diagram">
        <RbdTool />
        <AdSlot id="reliability-block-diagram-results" />

        <AnswerBox>
          A reliability block diagram shows which parts of a system must work for
          the system to work. Blocks in series are all needed, parallel blocks
          cover for each other, and a k-out-of-n group needs any k of its n. From
          each block’s failure rate and repair time the tool works out the
          reliability over a mission, the steady-state availability and the
          expected downtime per year.
        </AnswerBox>

        <Section title="How the groups are calculated">
          <p>
            Series: <code>R = R1 · R2 · … · Rn</code>. Parallel:{" "}
            <code>R = 1 − (1 − R1)(1 − R2)…(1 − Rn)</code>. A k-out-of-n group
            adds the probability of every way in which at least k units survive,
            and the units do not have to be equal. Availability uses the same
            three rules on each block’s <code>A = MTBF / (MTBF + MTTR)</code>.
          </p>
          <p>
            Unreliability and unavailability are carried separately, so a highly
            redundant system does not turn into a plain 1. “Calculation steps”
            under the tool lists the formula and the numbers of every block and
            group.
          </p>
        </Section>

        <Section title="Worked example">
          <p>
            The loaded example is in series: two power supplies of which one is
            enough (MTBF 100,000 h, MTTR 8 h), three controllers of which two are
            needed (50,000 h, 4 h) and one backplane (1,000,000 h, 24 h). The
            mission time is one year, 8760 h.
          </p>
          <DataWell>
            R(8760) = <span className="text-ok">0.916209</span> · A = <span className="text-ok">0.999976</span> · downtime 12.6 min per year · equivalent MTBF 100,101 h
            <br />
            Without the spare supply and controller: R(8760) = 0.6397 · downtime 2.31 h per year
          </DataWell>
        </Section>

        <AdSlot id="reliability-block-diagram-content" />

        <Section title="Parameters">
          <ParamsTable
            rows={[
              { name: "λ", value: "1 / MTBF", note: "constant failure rate" },
              { name: "R(t)", value: "exp(−λt)", note: "block still working at t" },
              { name: "A", value: "MTBF / (MTBF + MTTR)", note: "share of time in service" },
              { name: "Downtime", value: "(1 − A) × 8760 h", note: "expected, per year" },
              { name: "MTBF_eq", value: "−t / ln R(t)", note: "depends on t with redundancy" },
            ]}
          />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["mtbf-calculator", "weibull-analysis", "measurement-accuracy"]} />
      </ToolShell>
    </>
  );
}
