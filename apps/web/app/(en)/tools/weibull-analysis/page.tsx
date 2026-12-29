import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { WeibullTool } from "@/components/tool/WeibullTool";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "Weibull Analysis Online — fit failure data, plot, B10 life";
const DESCRIPTION =
  "Free Weibull analysis of your own failure data with suspensions: β and η by maximum likelihood or rank regression, probability plot, B10 life, bounds. No upload.";

export const metadata: Metadata = {
  alternates: toolAlternates("weibull-analysis", "en"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { url: "/tools/weibull-analysis/",
    images: ["/og/weibull-analysis.png"], siteName: "TestBench.tools", title: TITLE, description: DESCRIPTION, type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Is my data uploaded?",
    a: "No. What you paste or open is read, calculated and plotted by your own browser. Nothing from it is sent or stored; the only thing this site counts is that the tool was used.",
  },
  {
    q: "How do I enter units that have not failed?",
    a: "As suspensions: write S after the time, such as “500 S 10” for ten units still working at 500 hours, or add a plus sign, “500+”. Leaving them out makes the life look shorter than it is. A CSV with a header such as time,censored,qty is read too, with 1 meaning censored.",
  },
  {
    q: "Maximum likelihood or rank regression?",
    a: "Maximum likelihood uses the suspension times themselves and is the method of the NIST handbook; its β tends to be high with few failures. Median rank regression fits a straight line to the plotted points and is common with small samples; X on Y treats time as the uncertain quantity. The tool shows all three side by side.",
  },
  {
    q: "What do β and η mean?",
    a: "η is the time by which 63.2 % of units have failed. β is the slope on Weibull paper: below 1 the failure rate falls with age, at 1 it is constant (the exponential case), above 1 it rises, as with wear-out.",
  },
  {
    q: "Why do other programs give slightly different numbers?",
    a: "Usually the method differs: X on Y or Y on X, Bernard’s approximation or the exact median rank, the order of a failure and a suspension at the same time (here the failure comes first), or bounds by likelihood ratio instead of the Fisher matrix. Check those settings before comparing.",
  },
  {
    q: "Which data does it not handle?",
    a: "Failures known only to lie between two inspections, left censoring and mixtures of failure modes are not modelled. If units fail for different reasons, analyse one reason at a time and enter the others as suspensions. Up to 20,000 units.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "Weibull Analysis", description: DESCRIPTION, slug: "weibull-analysis", faqs: FAQS })} />
      <ToolShell slug="weibull-analysis">
        <WeibullTool />
        <AdSlot id="weibull-analysis-results" />

        <AnswerBox>
          Weibull analysis fits a life distribution to the times at which your units
          failed, together with the times at which others were still working. It
          gives the shape β and the scale η, and from them the B10 life, the
          reliability at any time and a probability plot that shows whether the
          fit is believable.
        </AnswerBox>

        <Section title="How the estimates are made">
          <p>
            The two parameter distribution is{" "}
            <code>F(t) = 1 − exp(−(t/η)^β)</code>. Maximum likelihood solves for
            the β and η that make your failures and suspensions most probable.
            Confidence bounds come from the Fisher matrix, taken as normal on the
            logarithm of each quantity.
          </p>
          <p>
            Rank regression places every failure at Johnson’s adjusted rank, which
            moves up to make room for suspensions, turns the rank into a
            probability with Bernard’s median rank{" "}
            <code>F = (i − 0.3) / (n + 0.4)</code>, and fits a line to{" "}
            <code>ln(−ln(1 − F))</code> against <code>ln t</code>.
          </p>
          <p>
            The three parameter fit adds a failure-free time γ before which nothing
            fails. It is looked for between 0 and the first failure; where the fit
            only improves towards that first failure, no estimate is given.
          </p>
        </Section>

        <Section title="Worked example">
          <p>
            The loaded example is from the NIST/SEMATECH e-Handbook, section
            8.4.1.3: failures at 54, 187, 216, 240, 244, 335, 361, 373, 375 and
            386 hours, and ten units removed unfailed at 500 hours.
          </p>
          <DataWell>
            β = <span className="text-ok">1.7208</span> · η = <span className="text-ok">606.528 h</span> · log L = −75.135 · AIC 154.27 (lognormal 154.39)
          </DataWell>
        </Section>

        <AdSlot id="weibull-analysis-content" />

        <Section title="Parameters">
          <ParamsTable
            rows={[
              { name: "β", value: "shape", note: "slope on Weibull paper" },
              { name: "η", value: "scale, in your time unit", note: "63.2 % have failed" },
              { name: "γ", value: "failure-free time", note: "three parameter fit only" },
              { name: "B10", value: "γ + η (−ln 0.9)^(1/β)", note: "10 % have failed" },
              { name: "R(t)", value: "exp(−((t − γ)/η)^β)", note: "still working at t" },
            ]}
          />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["mtbf-calculator", "reliability-block-diagram", "gage-rr-calculator"]} />
      </ToolShell>
    </>
  );
}
