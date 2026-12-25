import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { AdcResolutions } from "@/components/tool/AdcResolutions";
import { AdcTool } from "@/components/tool/AdcTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
  title: "ADC Calculator — counts ↔ voltage, LSB size",
  description:
    "Free online ADC calculator: convert ADC counts to voltage and back for 8–24 bit converters, with LSB size. Uses the count/(2^N−1) convention. 100% in your browser.",
  alternates: toolAlternates("adc-calculator", "en"),
  openGraph: { url: "/tools/adc-calculator/", images: ["/og/adc-calculator.png"], siteName: "TestBench.tools", title: "ADC Calculator — counts ↔ voltage, LSB size", description: "Free online ADC calculator: convert ADC counts to voltage and back for 8–24 bit converters, with LSB size. Uses the count/(2^N−1) convention. 100% in your browser.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Which conversion convention does this calculator use?",
    a: "You choose it under “LSB size”. The setting at the start is ratio = count / (2^N − 1), i.e. the all-ones code corresponds exactly to Vref. Many datasheets instead use count / 2^N, where full scale is Vref × (1 − 1/2^N). The difference is one LSB at full scale — check your converter's datasheet, and mind the convention when comparing numbers.",
  },
  {
    q: "What is an LSB in volts?",
    a: "One least-significant-bit step equals Vref / (2^N − 1) under the convention set at the start, or Vref / 2^N under the other one. For a 12-bit ADC at 3.3 V that is 3.3 / 4095 ≈ 0.805861 mV — the smallest voltage change the converter can represent.",
  },
  {
    q: "Why does count 2048 not give exactly half of 3.3 V?",
    a: "Half of 4095 is 2047.5, which is not an integer code. Code 2048 is therefore just above mid-scale: 2048/4095 × 3.3 = 1.650403 V rather than 1.65 V exactly.",
  },
  {
    q: "Does this account for ADC error sources?",
    a: "No — it computes the ideal transfer function only. Offset, gain error, INL/DNL and reference drift add on top; consult the datasheet for those terms.",
  },
  {
    q: "How do I convert the code of a differential or ±Vref ADC?",
    a: "Choose “−Vref … +Vref, two's complement” or “offset binary” as the datasheet says, and enter the raw bits in hex or the signed number. A 16-bit converter with ±4.096 V and an LSB of Vref / 2^15 gives 125 µV per step, and the code 0xFF38 is −200, that is −25 mV.",
  },
  {
    q: "How do I include a voltage divider?",
    a: "Open “Voltage divider or amplifier before the ADC” and enter both resistors. With 30 kΩ and 10 kΩ, 1.65 V at the pin is 6.6 V at the input. The result, the LSB and the input range of the code then refer to the voltage before the divider.",
  },
  {
    q: "What is ENOB?",
    a: "The number of bits an ideal converter would need for the noise and distortion you measure: ENOB = (SINAD − 1.76 dB) / 6.02 dB. A 12-bit converter with a SINAD of 68 dB has 11 effective bits; the lowest bit is lost in noise.",
  },
  {
    q: "Is my data uploaded?",
    a: "No. Everything runs locally in your browser.",
  },
];

const C_SNIPPET = `/* Ideal ADC transfer, convention: ratio = count / (2^N - 1) */
float adc_to_voltage(unsigned count, unsigned bits, float vref)
{
    unsigned max_code = (1u << bits) - 1u;
    return (float)count * vref / (float)max_code;
}
/* 12-bit, 3.3 V: 4095 -> 3.3000 V, 2048 -> 1.650403 V
 * LSB = 3.3 / 4095 = 0.805861 mV */`;

export default function Page() {
  return (
    <>
      <JsonLd
        data={toolJsonLd({
          name: "ADC Calculator",
          description: metadata.description!,
          slug: "adc-calculator",
          faqs: FAQS,
        })}
      />
      <ToolShell slug="adc-calculator">
        <AdcTool />
        <AdSlot id="adc-calculator-results" />

        <AnswerBox>
          This tool converts ADC counts to input voltage and back for 8- to
          32-bit converters, and reports the LSB size and the range of input
          voltages behind a code. It starts with the{" "}
          <code>count / (2ᴺ − 1)</code> convention and can use{" "}
          <code>count / 2ᴺ</code> instead, since mixing the two is the classic
          source of one-LSB disagreements between calculated and datasheet
          values. Bipolar codes, rounding down, an input divider and ENOB are
          covered as well.
        </AnswerBox>

        <Section title="How it works">
          <p>
            An ideal N-bit ADC divides its reference voltage into equal steps.
            Under the convention used here the top code (all ones,{" "}
            <code>2ᴺ − 1</code>) reads exactly Vref, so{" "}
            <code>V = count × Vref / (2ᴺ − 1)</code> and one LSB is{" "}
            <code>Vref / (2ᴺ − 1)</code>. The reverse direction rounds to the
            nearest code and clamps into the valid range, which is what a real
            converter does at the rails.
          </p>
        </Section>

        <Section title="Worked example">
          <DataWell>
            12-bit ADC · Vref 3.3 V
            <br />
            count 4095 → <span className="text-ok">3.3000 V</span> (full scale)
            <br />
            count 2048 → 1.650403 V
            <br />
            LSB = 3.3 / 4095 = 0.805861 mV
          </DataWell>
        </Section>

        <Section title="Resolution table: LSB for 8 to 24 bits">
          <p>
            The two conventions differ by half a percent at 8 bits and by
            nothing you could measure at 16 bits. The last column is the
            signal-to-noise ratio of an ideal converter, 6.02 · N + 1.76 dB: a
            real one stays below it.
          </p>
          <AdcResolutions />
        </Section>

        <AdSlot id="adc-calculator-content" />

        <Section title="Parameters">
          <ParamsTable
            rows={[
              { name: "Resolution", value: "8 to 24 bit, 32 bit" },
              { name: "Convention", value: "count / (2ᴺ − 1) or count / 2ᴺ", note: "full scale = all-ones code, or one step above it" },
              { name: "Output code", value: "binary, two's complement, offset binary", note: "0…Vref or −Vref…+Vref" },
              { name: "LSB", value: "Vref / (2ᴺ − 1) or Vref / 2ᴺ", note: "bipolar: 2ᴺ⁻¹ instead of 2ᴺ" },
              { name: "Reverse", value: "round or down, then clamp", note: "0 … 2ᴺ − 1" },
            ]}
          />
        </Section>

        <Section title="C implementation">
          <CodeSnippet language="C" code={C_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["plc-analog-scaling", "voltage-divider", "pt100-calculator"]} />
      </ToolShell>
    </>
  );
}
