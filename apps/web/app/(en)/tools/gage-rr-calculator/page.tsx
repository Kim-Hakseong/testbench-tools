import type { Metadata } from "next";
import Link from "next/link";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, ExampleShot, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { GageRrTool } from "@/components/tool/GageRrTool";
import { GageRrWorkbook } from "@/components/tool/GageRrWorkbook";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternatesKoDe } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "Gage R&R Calculator Online — ANOVA for many tests at once";

export const metadata: Metadata = {
  alternates: toolAlternatesKoDe("gage-rr-calculator", "en"),
  title: TITLE,
  description:
    "Free Gage R&R calculator: paste one log and judge hundreds of tests at once. ANOVA with % tolerance and ndc, plus Cg/Cgk, linearity, stability and kappa. No upload.",
  openGraph: { url: "/tools/gage-rr-calculator/",
    images: ["/og/gage-rr-calculator.png"], siteName: "TestBench.tools", title: TITLE, description: "Paste one log, judge hundreds of tests at once. ANOVA, % tolerance, ndc, Cg/Cgk, kappa. No upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "How do I run a Gage R&R on automated test equipment?",
    a: "Take about ten units that differ from each other. Test every unit two or three times on every station, and put the unit back into the fixture each time. Export the log with one row per run and one column per test, and paste it above. The column with the station takes the place of the operator. With a single station, choose “only one”: the page then reports the repeatability.",
  },
  {
    q: "What is an acceptable Gage R&R?",
    a: "The usual rule: up to 10 % is good, 10 to 30 % is marginal and depends on what a wrong decision costs, above 30 % is not acceptable. You can change both numbers under Rules, because some customers ask for others.",
  },
  {
    q: "% tolerance or % study variation: which one counts?",
    a: "For a pass/fail test, the % of tolerance: it compares the measuring error with your limits. The % of study variation compares it with the differences between the units in the study. If the units are nearly alike, it looks bad even on a good station, and so does ndc. This page judges by the tolerance when there are limits. You can change that under Rules.",
  },
  {
    q: "ANOVA or average and range?",
    a: "ANOVA. It uses every reading, and it finds an interaction, that is, an operator or station that measures only certain parts differently. The page shows the average-and-range result below it, because older reports use it.",
  },
  {
    q: "What does pooling the interaction mean?",
    a: "The analysis first checks whether part and operator influence each other. If that cannot be shown (p above 0.05), the interaction is added to the repeatability and the table is calculated without it. You can keep or pool it always, and look at both tables for every test.",
  },
  {
    q: "Is my data uploaded?",
    a: "No. The browser reads and calculates everything on your own device. The site has no upload endpoint.",
  },
  {
    q: "What does it not do?",
    a: "It needs a balanced study: every operator measures every part equally often. If a reading is missing, the page names the place instead of guessing. Nested studies, for tests that destroy the part, are not included, and neither are confidence limits for the total Gage R&R.",
  },
  {
    q: "Are the results the same as in Minitab?",
    a: "We compared 43 values from the crossed example that Minitab publishes, and they agree to the last printed digit. We have not run Minitab itself. The other checks used statsmodels, SciPy and scikit-learn.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "Gage R&R Calculator", description: metadata.description!, slug: "gage-rr-calculator", faqs: FAQS })} />
      <ToolShell slug="gage-rr-calculator">
        <GageRrTool />
        <AdSlot id="gage-rr-calculator-results" />

        <AnswerBox>
          A Gage R&R study shows how much of what you measure comes from the
          measurement itself. Several operators or test stations measure the same
          parts several times. This page splits the variation into repeatability,
          operator and part, compares the measuring error with your tolerance,
          and ranks all tests from bad to good. A functional tester with 200
          limits takes one paste, not 200 studies.
        </AnswerBox>
        <p className="mt-3 text-[15px]">
          <Link href="/ko/tools/gage-rr-calculator/" hrefLang="ko" lang="ko" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">한국어</Link>
          {" · "}
          <Link href="/de/tools/gage-rr-calculator/" hrefLang="de" lang="de" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">Deutsch</Link>
        </p>

        <Section title="Example result">
          <ExampleShot src="/examples/gage-rr-calculator.webp" width={1690} height={1484} alt="Gage R&R result for 24 tests: 9 OK, 10 marginal, 5 not OK, with a bar chart of the ten worst tests">
            The built-in example: 10 parts, 3 stations, 3 trials, 24 tests. Five tests are measured too poorly for their limits, LED brightness worst with 44.9 % of the tolerance.
          </ExampleShot>
        </Section>

        <Section title="How to prepare the data">
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>One row per run, one column per test.</strong> The first columns hold the part, the operator or station and, if you like, the trial. The page recognises common names, also German, Korean, Japanese and Chinese ones. If it guesses wrong, choose the columns yourself.</li>
            <li><strong>Limits</strong> can stand in rows named LSL, USL and Unit above the column names, or you type them under Limits. One limit is enough: the tolerance is then twice the distance from the mean to that limit.</li>
            <li><strong>One row per reading</strong> works too, with a column for the name of the test. Many test executives export it like this.</li>
            <li>CSV, text and .xlsx files open directly. Decimal commas are fine.</li>
          </ul>
        </Section>

        <Section title="Which study, and when">
          <ParamsTable
            rows={[
              { name: "Type 1 (Cg, Cgk)", value: "1 part, 25–50 readings", note: "First. Is the station repeatable and correct enough at one known value?" },
              { name: "Gage R&R", value: "10 parts, 2–3 operators, 2–3 trials", note: "The main study: can you trust pass and fail?" },
              { name: "Linearity and bias", value: "5 or more reference parts, 10 or more readings each", note: "Is the error the same at both ends of the range?" },
              { name: "Stability", value: "1 part, 2–5 readings per day, 20 or more days", note: "Does it stay that way?" },
              { name: "Pass/fail agreement", value: "20–50 parts, 2–3 people, 2–3 trials", note: "For visual checks and go/no-go gauges" },
            ]}
          />
        </Section>

        <AdSlot id="gage-rr-calculator-content" />

        <Section title="Guard bands from the same study">
          <p>
            A unit exactly on the limit passes half of the time. If you move the test limits inwards by 1.645
            standard deviations of the measuring error, such a unit is passed by mistake in at most 5 % of the tests.
            The page calculates these limits for every test and puts them into the CSV file. The price is
            that some good units near the limit fail.
          </p>
        </Section>

        <Section title="The same calculation as an Excel workbook" id="workbook">
          <p>
            Free, for up to 100 tests, without macros, and every formula is open. Use it where a browser tool is not allowed or
            where the study has to stay in one file. It was checked in LibreOffice, not yet in Microsoft Excel. After
            opening the example in Excel, look at the sheet Summary: it must show 9 OK, 10 marginal and 5 not OK.
          </p>
          <GageRrWorkbook names={["Empty workbook", "With example data", "How it was checked"]} />
        </Section>

        <Section title="How the results were checked">
          <p>
            We generated 6,000 tests in 600 study layouts (2 to 15 parts, 1 to 5 operators, 2 to 6 trials), calculated them with
            statsmodels in Python as well, and compared about 190,000 values. The other studies on this page were
            compared with SciPy, statsmodels and scikit-learn in 1,200 cases. In the final version nothing
            differed by more than rounding. Smaller sets of the same kind run as an automatic test in our{" "}
            <a href="https://github.com/Kim-Hakseong/testbench-tools" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">public source code</a>.
          </p>
          <p className="text-[13px] text-mute">
            Check your customer’s own rules before you hand in a report. Minitab is a trademark of Minitab, LLC. This site is
            not connected with it or with AIAG.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["measurement-accuracy", "two-point-calibration", "csv-waveform-plotter"]} />
      </ToolShell>
    </>
  );
}
