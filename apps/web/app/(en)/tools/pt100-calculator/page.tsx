import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { Pt100Tool } from "@/components/tool/Pt100Tool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
  title: "PT100 / PT1000 Calculator & Resistance Table (IEC 60751)",
  description:
    "Free online PT100/PT1000 RTD calculator: convert resistance to temperature and back with the IEC 60751 Callendar-Van Dusen formula, plus PT100 and PT1000 resistance tables — 10 °C steps across 0–200 °C and the full 0–850 °C range. 100% in your browser.",
  alternates: toolAlternates("pt100-calculator", "en"),
  openGraph: { url: "/tools/pt100-calculator/", images: ["/og/pt100-calculator.png"], siteName: "TestBench.tools", title: "PT100 / PT1000 Calculator & Resistance Table (IEC 60751)", description: "Free online PT100/PT1000 RTD calculator: convert resistance to temperature and back with the IEC 60751 Callendar-Van Dusen formula, plus PT100 and PT1000 resistance tables — 10 °C steps across 0–200 °C and the full 0–850 °C range. 100% in your browser.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Which equation and coefficients are used?",
    a: "The IEC 60751 Callendar-Van Dusen equation. For T ≥ 0 °C: R(T) = R0·(1 + A·T + B·T²), with A = 3.9083×10⁻³ and B = −5.775×10⁻⁷. Below 0 °C the term C·(T − 100)·T³ is added, with C = −4.183×10⁻¹². Temperature from resistance is the exact quadratic inverse above 0 °C and an iteration below, not a lookup-table approximation.",
  },
  {
    q: "Does it work below 0 °C?",
    a: "Yes, down to −200 °C, the lower end of IEC 60751. A PT100 reads 80.306 Ω at −50 °C and 60.256 Ω at −100 °C. Below −200 °C and above 850 °C the standard gives no values, so such inputs are refused rather than silently extrapolated.",
  },
  {
    q: "How accurate is a PT100?",
    a: "IEC 60751 allows ±(0.15 + 0.002·|t|) °C for class A and ±(0.3 + 0.005·|t|) °C for class B. At 100 °C that is ±0.35 °C and ±0.8 °C. The calculator shows both for the temperature you enter. Wiring and the measuring device come on top.",
  },
  {
    q: "What is the difference between PT100 and PT1000?",
    a: "Only R0, the resistance at 0 °C: 100 Ω versus 1000 Ω. The temperature coefficients are identical, so a PT1000 reads exactly ten times the resistance of a PT100 at every temperature — 1385.055 Ω instead of 138.5055 Ω at 100 °C.",
  },
  {
    q: "What resistance does a PT1000 read at 25 °C?",
    a: "1097.347 Ω — and a PT100 reads 109.735 Ω at the same temperature. Both come from the same equation: 1000·(1 + 3.9083×10⁻³·25 − 5.775×10⁻⁷·25²). The table on this page lists the common points from 0 to 850 °C.",
  },
  {
    q: "What is the resistance of a PT100 at 30 °C per IEC 60751?",
    a: "111.673 Ω, and a PT1000 reads 1116.729 Ω. Both are 100·(1 + 3.9083×10⁻³·30 − 5.775×10⁻⁷·30²) scaled by R0. The 10 °C-step table on this page covers 0 to 200 °C for lookups like this; the calculator above takes any temperature in between.",
  },
  {
    q: "Where do the numbers in a PT1000 resistance table come from?",
    a: "They are not measured values — every published table is the Callendar-Van Dusen equation evaluated at fixed temperature steps. That is why a PT1000 table is the PT100 table times ten, and why this page computes the points instead of shipping a lookup file: the calculator above gives any temperature between the rows.",
  },
  {
    q: "My meter shows 108.5 Ω on a PT100 — what temperature is that?",
    a: "21.8189 °C. A handy field rule: near room temperature a PT100 changes by roughly 0.39 Ω per °C, so 108.5 Ω sits about 22 °C above the 100 Ω ice point — the exact quadratic confirms it.",
  },
  {
    q: "Is my data uploaded?",
    a: "No. The equation is evaluated locally in your browser.",
  },
];

const PY_SNIPPET = `# IEC 60751 Callendar-Van Dusen, T >= 0 °C
A, B = 3.9083e-3, -5.775e-7

def rtd_resistance(t, r0=100.0):
    return r0 * (1 + A*t + B*t*t)

def rtd_temperature(r, r0=100.0):
    return (-A + ((A*A - 4*B*(1 - r/r0)) ** 0.5)) / (2*B)

assert abs(rtd_resistance(100) - 138.5055) < 1e-3
assert abs(rtd_temperature(108.5) - 21.8189) < 1e-3`;

export default function Page() {
  return (
    <>
      <JsonLd
        data={toolJsonLd({
          name: "PT100 / PT1000 Calculator",
          description: metadata.description!,
          slug: "pt100-calculator",
          faqs: FAQS,
        })}
      />
      <ToolShell slug="pt100-calculator">
        <Pt100Tool />
        <AdSlot id="pt100-calculator-results" />

        <AnswerBox>
          This tool converts platinum RTD resistance to temperature and back
          for PT100 and PT1000 sensors, using the IEC 60751 Callendar-Van Dusen
          equation over −200…850 °C, and lists the resistance table both sensors
          follow. Reference points: 100 °C ↔ 138.5055 Ω on a PT100 and
          1385.055 Ω on a PT1000; a measured 108.5 Ω ↔ 21.8189 °C.
        </AnswerBox>

        <Section title="How it works">
          <p>
            Platinum resistance rises almost — but not exactly — linearly with
            temperature. IEC 60751 captures the curvature with{" "}
            <code>R(T) = R0·(1 + A·T + B·T²)</code> for T ≥ 0 °C, where{" "}
            <code>A = 3.9083×10⁻³</code> and <code>B = −5.775×10⁻⁷</code>.
            Because that is a quadratic in T, the reverse direction there has a
            closed-form solution via the quadratic formula — this calculator
            uses it directly, so resistance → temperature → resistance
            round-trips to within 10⁻⁵ Ω.
          </p>
          <p>
            Below 0 °C the standard adds a fourth-degree term with the
            coefficient <code>C = −4.183×10⁻¹²</code>. It has no closed-form
            inverse, so the temperature is found by iteration there, to far
            below a millikelvin. Inputs outside −200…850 °C are refused.
          </p>
        </Section>

        <Section title="Worked example">
          <DataWell>
            PT100 · T = 100 °C
            <br />
            R = 100 × (1 + 3.9083×10⁻³·100 − 5.775×10⁻⁷·100²)
            <br />
            &nbsp;&nbsp;= <span className="text-ok">138.5055 Ω</span>
            <br />
            <br />
            measured R = 108.5 Ω → T = <span className="text-ok">21.8189 °C</span>
          </DataWell>
          <p>
            A PT1000 runs through the identical steps with R0 = 1000 Ω — the
            coefficients never change, only the scale:
          </p>
          <DataWell>
            PT1000 · T = 100 °C
            <br />
            R = 1000 × (1 + 3.9083×10⁻³·100 − 5.775×10⁻⁷·100²)
            <br />
            &nbsp;&nbsp;= <span className="text-ok">1385.055 Ω</span>
            <br />
            <br />
            measured R = 1200 Ω → T = <span className="text-ok">51.566 °C</span>
          </DataWell>
        </Section>

        <Section title="PT100 / PT1000 resistance table">
          <p>
            The rows below are the Callendar-Van Dusen equation evaluated at
            common temperatures — the same numbers the calculator above returns,
            rounded to three decimals. Because R0 is the only difference between
            the two sensors, the PT1000 column is exactly ten times the PT100
            column at every temperature; a PT1000 therefore also changes about
            3.9 Ω per °C near room temperature against a PT100&apos;s 0.39 Ω.
            That ratio is why 2-wire wiring hurts a PT1000 far less: one ohm of
            lead resistance is an error of roughly 2.6 °C on a PT100 but only
            0.26 °C on a PT1000.
          </p>
          <ParamsTable
            rows={[
              { name: "0 °C", value: "1000.000 Ω", note: "PT100 · 100.000 Ω" },
              { name: "10 °C", value: "1039.025 Ω", note: "PT100 · 103.903 Ω" },
              { name: "20 °C", value: "1077.935 Ω", note: "PT100 · 107.794 Ω" },
              { name: "25 °C", value: "1097.347 Ω", note: "PT100 · 109.735 Ω" },
              { name: "50 °C", value: "1193.971 Ω", note: "PT100 · 119.397 Ω" },
              { name: "100 °C", value: "1385.055 Ω", note: "PT100 · 138.506 Ω" },
              { name: "150 °C", value: "1573.251 Ω", note: "PT100 · 157.325 Ω" },
              { name: "200 °C", value: "1758.560 Ω", note: "PT100 · 175.856 Ω" },
              { name: "250 °C", value: "1940.981 Ω", note: "PT100 · 194.098 Ω" },
              { name: "300 °C", value: "2120.515 Ω", note: "PT100 · 212.052 Ω" },
              { name: "400 °C", value: "2470.920 Ω", note: "PT100 · 247.092 Ω" },
              { name: "500 °C", value: "2809.775 Ω", note: "PT100 · 280.978 Ω" },
              { name: "600 °C", value: "3137.080 Ω", note: "PT100 · 313.708 Ω" },
              { name: "700 °C", value: "3452.835 Ω", note: "PT100 · 345.284 Ω" },
              { name: "800 °C", value: "3757.040 Ω", note: "PT100 · 375.704 Ω" },
              { name: "850 °C", value: "3904.811 Ω", note: "PT100 · 390.481 Ω" },
            ]}
          />
          <p>
            The spacing between rows narrows as temperature rises: a PT1000
            gains 39.025 Ω over the first 10 °C but only 29.323 Ω between 840
            and 850 °C. That shrinkage is the B·T² term, and it is what a
            straight-line approximation throws away — invert a pure{" "}
            <code>R = R0(1 + A·T)</code> line and a sensor actually sitting at
            400 °C (2470.920 Ω) reads back as about 376 °C, some 24 °C low.
            For values below 0 °C use the calculator above: that branch of
            IEC 60751 adds a C coefficient.
          </p>
        </Section>

        <Section title="PT100 resistance at 10 °C steps (0–200 °C)">
          <p>
            The table above jumps in 50 and 100 °C strides once it clears
            100 °C, which is the wrong grain for the band most PT100 sensors
            actually sit in. Below is the same IEC 60751 equation at every
            10 °C from 0 to 200 °C, PT100 first — so a reading taken at, say,
            30 °C resolves to <code>111.673 Ω</code> without interpolating
            between rows.
          </p>
          <ParamsTable
            rows={[
              { name: "0 °C", value: "100.000 Ω", note: "PT1000 · 1000.000 Ω" },
              { name: "10 °C", value: "103.903 Ω", note: "PT1000 · 1039.025 Ω" },
              { name: "20 °C", value: "107.794 Ω", note: "PT1000 · 1077.935 Ω" },
              { name: "30 °C", value: "111.673 Ω", note: "PT1000 · 1116.729 Ω" },
              { name: "40 °C", value: "115.541 Ω", note: "PT1000 · 1155.408 Ω" },
              { name: "50 °C", value: "119.397 Ω", note: "PT1000 · 1193.971 Ω" },
              { name: "60 °C", value: "123.242 Ω", note: "PT1000 · 1232.419 Ω" },
              { name: "70 °C", value: "127.075 Ω", note: "PT1000 · 1270.751 Ω" },
              { name: "80 °C", value: "130.897 Ω", note: "PT1000 · 1308.968 Ω" },
              { name: "90 °C", value: "134.707 Ω", note: "PT1000 · 1347.069 Ω" },
              { name: "100 °C", value: "138.506 Ω", note: "PT1000 · 1385.055 Ω" },
              { name: "110 °C", value: "142.293 Ω", note: "PT1000 · 1422.925 Ω" },
              { name: "120 °C", value: "146.068 Ω", note: "PT1000 · 1460.680 Ω" },
              { name: "130 °C", value: "149.832 Ω", note: "PT1000 · 1498.316 Ω" },
              { name: "140 °C", value: "153.584 Ω", note: "PT1000 · 1535.843 Ω" },
              { name: "150 °C", value: "157.325 Ω", note: "PT1000 · 1573.251 Ω" },
              { name: "160 °C", value: "161.054 Ω", note: "PT1000 · 1610.544 Ω" },
              { name: "170 °C", value: "164.772 Ω", note: "PT1000 · 1647.721 Ω" },
              { name: "180 °C", value: "168.478 Ω", note: "PT1000 · 1684.783 Ω" },
              { name: "190 °C", value: "172.173 Ω", note: "PT1000 · 1721.729 Ω" },
              { name: "200 °C", value: "175.856 Ω", note: "PT1000 · 1758.560 Ω" },
            ]}
          />
          <p>
            Read down the PT100 column and the per-decade step falls from
            3.903 Ω over the first 10 °C to 3.683 Ω over the last — a 5.6 %
            drop in sensitivity across the range, which is the whole reason the
            standard carries a B·T² term instead of a single slope. The rows at
            20, 50, 100, 150 and 200 °C are the same values as in the 0–850 °C
            table above; they are listed twice on purpose so each table stands
            on its own.
          </p>
        </Section>

        <AdSlot id="pt100-calculator-content" />

        <Section title="Parameters">
          <ParamsTable
            rows={[
              { name: "Standard", value: "IEC 60751", note: "Callendar-Van Dusen" },
              { name: "A", value: "3.9083 × 10⁻³ °C⁻¹" },
              { name: "B", value: "−5.775 × 10⁻⁷ °C⁻²" },
              { name: "R0", value: "100 Ω (PT100) / 1000 Ω (PT1000)" },
              { name: "C", value: "−4.183 × 10⁻¹² °C⁻⁴", note: "below 0 °C only" },
              { name: "Range", value: "−200 … 850 °C" },
            ]}
          />
        </Section>

        <Section title="Python implementation">
          <CodeSnippet language="Python" code={PY_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["thermocouple-calculator", "adc-calculator", "4-20ma-scaling"]} />
      </ToolShell>
    </>
  );
}
