import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { CrcModels } from "@/components/tool/CrcModels";
import { CrcTool } from "@/components/tool/CrcTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/crc-8/" },
  title: "CRC-8 Calculator — SAE J1850, AUTOSAR, SMBus, MAXIM",
  description:
    "Free online CRC-8 calculator for hex or ASCII data: SAE J1850, AUTOSAR (0x2F), SMBus, Maxim 1-Wire, Sensirion, ROHC and more, with the check value of each. In your browser.",
  openGraph: { url: "/tools/crc-8/",
    images: ["/og/crc-8.png"], siteName: "TestBench.tools", title: "CRC-8 Calculator — SAE J1850, AUTOSAR, SMBus, MAXIM", description: "CRC-8 in 14 variants over hex or ASCII data: SAE J1850, AUTOSAR, SMBus, Maxim 1-Wire, Sensirion and others.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Which CRC-8 variants does this page compute?",
    a: "Fourteen, chosen in the list: plain CRC-8 (polynomial 0x07, used by the SMBus PEC), MAXIM (0x31 reflected, for 1-Wire devices such as the DS18B20), SAE J1850 (0x1D) and AUTOSAR (0x2F) from cars, NRSC-5 as Sensirion sensors use it, and nine others. The table below lists the parameters and check value of each.",
  },
  {
    q: "What is the difference between CRC-8 SAE J1850 and SAE J1850 ZERO?",
    a: "Only the start value and the final XOR: 0xFF for both in SAE J1850, 0x00 for both in the ZERO variant, which the catalogue lists as CRC-8/GSM-A. Over 123456789 they give 0x4B and 0x37. AUTOSAR E2E profile 1 uses the ZERO variant.",
  },
  {
    q: "Which CRC-8 do Sensirion sensors use?",
    a: "Polynomial 0x31, start value 0xFF, no reflection: CRC-8/NRSC-5 in the list. The data sheets give an example to check with: the bytes BE EF have the CRC 0x92.",
  },
  {
    q: "My sensor datasheet says poly 0x31 but my result doesn't match — why?",
    a: "Reflection is the usual culprit: CRC-8/MAXIM processes bits LSB-first, which is equivalent to using the reversed polynomial 0x8C in code. If your implementation shifts left with 0x31 without reflecting, you compute a different (also valid, but incompatible) CRC. The Custom CRC tool lets you match any parameter set exactly.",
  },
  {
    q: "When is an 8-bit CRC enough?",
    a: "For short frames — a handful of bytes on a sensor bus — CRC-8 detects all single- and double-bit errors and any burst up to 8 bits, at the cost of a single byte. Longer frames or noisier links usually step up to CRC-16.",
  },
  {
    q: "How can I verify this calculator?",
    a: "Type 123456789 in ASCII mode: plain CRC-8 must give 0xF4 and CRC-8/MAXIM 0xA1. Both values are pinned in this site's automated test suite.",
  },
  {
    q: "Is my data uploaded?",
    a: "No. Everything is computed locally in your browser.",
  },
];

const C_SNIPPET = `#include <stdint.h>
#include <stddef.h>

/* CRC-8/MAXIM (Dallas 1-Wire): poly 0x31 reflected -> 0x8C,
 * init 0x00, refin/refout. "123456789" -> 0xA1 */
uint8_t crc8_maxim(const uint8_t *data, size_t len)
{
    uint8_t crc = 0x00;
    for (size_t i = 0; i < len; i++) {
        crc ^= data[i];
        for (int b = 0; b < 8; b++)
            crc = (crc & 1) ? (crc >> 1) ^ 0x8C : crc >> 1;
    }
    return crc;
}`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "CRC-8 Calculator", description: metadata.description!, slug: "crc-8", faqs: FAQS })} />
      <ToolShell slug="crc-8">
        <CrcTool presetNames={["CRC-8", "CRC-8/MAXIM", "CRC-8/SAE-J1850", "CRC-8/GSM-A", "CRC-8/AUTOSAR", "CRC-8/NRSC-5", "CRC-8/ROHC", "CRC-8/I-432-1", "CRC-8/OPENSAFETY", "CRC-8/DVB-S2", "CRC-8/BLUETOOTH", "CRC-8/TECH-3250", "CRC-8/CDMA2000", "CRC-8/WCDMA"]} />
        <AdSlot id="crc-8-results" />

        <AnswerBox>
          This tool computes 8-bit CRCs over hex bytes or ASCII text in 14
          models: plain CRC-8 (polynomial <code>0x07</code>), MAXIM for 1-Wire
          sensors, SAE J1850 and AUTOSAR for cars, the CRC of Sensirion sensors
          and others. If you do not know which one your device uses, compute the
          CRC of a message you trust and go through the list until it fits.
        </AnswerBox>

        <Section title="How it works">
          <p>
            Like every CRC, an 8-bit CRC is the remainder of dividing the
            message by a generator polynomial over GF(2) — just with an 8-bit
            register. Plain CRC-8 feeds bits most-significant first with
            polynomial <code>0x07</code> and a zero initial register.
            CRC-8/MAXIM reflects input and output, so practical code keeps the
            register reversed and shifts right with the mirrored polynomial{" "}
            <code>0x8C</code>: XOR the byte in, then eight shift-and-XOR steps.
          </p>
          <p>
            One byte of check data is a deliberate trade-off: it catches all
            single- and double-bit errors and 8-bit bursts on short sensor
            frames while adding minimal overhead — exactly the regime of 1-Wire
            scratchpads, SMBus PEC-style links and small register protocols.
          </p>
        </Section>

        <Section title="Worked example">
          <DataWell>
            input (ASCII): 123456789
            <br />
            CRC-8 (0x07)&nbsp;&nbsp;&nbsp;&nbsp;: <span className="text-ok">0xF4</span>
            <br />
            CRC-8/MAXIM: 0xA1&nbsp;&nbsp;(poly 0x31 reflected = 0x8C)
          </DataWell>
        </Section>

        <AdSlot id="crc-8-content" />

        <Section title="Parameters">
          <CrcModels width={8} />
        </Section>

        <Section title="C implementation">
          <CodeSnippet language="C" code={C_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["autosar-e2e", "custom-crc", "crc-identifier"]} />
      </ToolShell>
    </>
  );
}
