import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { EndiannessTool } from "@/components/tool/EndiannessTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
  alternates: toolAlternates("endianness-converter", "en"),
  title: "Endianness Converter — byte swap 16/32/64-bit, word swap",
  description:
    "Free online endianness converter: full byte reversal, 16-bit byte swap and 32-bit word swap for any hex value. See every reordering at once. 100% in your browser.",
  openGraph: { url: "/tools/endianness-converter/",
    images: ["/og/endianness-converter.png"], siteName: "TestBench.tools", title: "Endianness Converter — byte swap 16/32/64-bit, word swap", description: "Full byte reversal, 16-bit byte swap and 32-bit word swap for any hex value.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "What is endianness in one sentence?",
    a: "It is the order in which a multi-byte value's bytes are stored or transmitted: big-endian puts the most significant byte first (0x12345678 → 12 34 56 78), little-endian puts the least significant byte first (78 56 34 12).",
  },
  {
    q: "Which swap do I need — byte reversal, byte swap, or word swap?",
    a: "Full byte reversal converts between big- and little-endian of the whole value. 'Byte swap within 16-bit words' fixes data that passed through a system treating memory as 16-bit units (common with Modbus registers). 'Word swap' reorders the two 16-bit halves of a 32-bit value — the CDAB arrangement many PLCs use. This tool shows all three so you can pattern-match against what your device produces.",
  },
  {
    q: "Why do Modbus 32-bit values often need a word swap rather than a byte swap?",
    a: "Modbus transfers data as 16-bit registers, and each register travels big-endian. Vendors disagree only about the order of the two registers, so mismatches show up as swapped 16-bit halves (CDAB) rather than fully reversed bytes.",
  },
  {
    q: "How can I tell my capture is byte-swapped?",
    a: "Numbers look wildly wrong but not random — e.g. an expected small integer decodes as a huge one, and ASCII text appears with characters pairwise exchanged ('eHll o'). Run the bytes through the three transforms here and see which one produces sensible values.",
  },
  {
    q: "How do I convert little-endian hex to decimal?",
    a: "Paste the bytes in the order you see them. The table below the tool reads them in every order at once: 78 56 34 12 is 305419896 as a little-endian uint32 and 2018915346 as a big-endian one. Signed integers and floating point are in the same table.",
  },
  {
    q: "How do I convert a decimal number to little-endian bytes?",
    a: "Switch the input to Number, choose the type, for example int16 or float32, and type the value. The large result is the little-endian byte sequence, and the last one is big-endian. -2 as int16 gives FE FF and FF FE.",
  },
  {
    q: "I have a dump of many values. Which result do I use?",
    a: "Not the full reversal: that also turns the order of the values round. Use “Each 32-bit value reversed” or the 16- or 64-bit line, whichever is the size of one value. The table then lists every value with its number.",
  },
  {
    q: "Is my data uploaded?",
    a: "No. All transforms run locally in your browser.",
  },
];

const C_SNIPPET = `#include <stdint.h>

uint16_t swap16(uint16_t v) { return (v >> 8) | (v << 8); }

uint32_t swap32(uint32_t v)
{
    return ((v & 0x000000FFu) << 24) | ((v & 0x0000FF00u) << 8) |
           ((v & 0x00FF0000u) >> 8)  | ((v & 0xFF000000u) >> 24);
}

/* 32-bit word swap (ABCD -> CDAB), the classic Modbus fix: */
uint32_t wordswap32(uint32_t v) { return (v >> 16) | (v << 16); }`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "Endianness Converter", description: metadata.description!, slug: "endianness-converter", faqs: FAQS })} />
      <ToolShell slug="endianness-converter">
        <EndiannessTool />
        <AdSlot id="endianness-converter-results" />

        <AnswerBox>
          This tool reorders the bytes of a hex value every way that occurs in
          practice: full byte reversal (big ↔ little endian), byte swap inside
          each 16-bit word, and 16-bit word swap inside each 32-bit group.
          Paste the bytes you captured and compare the three outputs against
          what you expected — the matching transform tells you exactly how the
          producing system stores data. Below, the same bytes are read as
          integers and floating point in every order, and a number can be
          entered instead of bytes.
        </AnswerBox>

        <Section title="How it works">
          <p>
            A multi-byte value has no inherent byte order — 0x12345678 can sit
            in memory as <code>12 34 56 78</code> (big-endian, network order)
            or <code>78 56 34 12</code> (little-endian, x86 and most MCUs).
            Protocols and file formats each pick a convention, and every
            boundary between conventions is a chance for corruption. The three
            transforms here cover the real-world cases: full reversal for
            endianness conversion, adjacent-byte swap for 16-bit-oriented
            transports, and 16-bit word swap for the register-pair orderings
            PLC vendors use.
          </p>
        </Section>

        <Section title="Worked example">
          <DataWell>
            input&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;: 12 34 56 78
            <br />
            byte-reversed&nbsp;&nbsp;&nbsp;: <span className="text-ok">78 56 34 12</span>&nbsp;&nbsp;(big ↔ little)
            <br />
            16-bit byte swap: 34 12 78 56
            <br />
            word swap&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;: 56 78 12 34&nbsp;&nbsp;(ABCD → CDAB)
          </DataWell>
        </Section>

        <Section title="Little-endian hex to decimal, by hand">
          <p>
            Write the bytes in reverse, then convert as usual. The bytes{" "}
            <code>2C 01 00 00</code> become <code>0x0000012C</code>, which is 300.
            For a signed value, look at the top bit of the reversed number:{" "}
            <code>FE FF</code> becomes <code>0xFFFE</code>, the top bit is set, so
            the int16 value is 65534 − 65536 = −2.
          </p>
          <DataWell>
            bytes 00 00 80 3F
            <br />
            little-endian float32&nbsp;: <span className="text-ok">1</span>&nbsp;&nbsp;(0x3F800000)
            <br />
            big-endian float32&nbsp;&nbsp;&nbsp;: 4.6006e-41&nbsp;&nbsp;(a tiny number like this means the order is wrong)
          </DataWell>
        </Section>

        <AdSlot id="endianness-converter-content" />

        <Section title="Parameters">
          <ParamsTable
            rows={[
              { name: "Byte reversal", value: "any length", note: "full endianness flip" },
              { name: "16-bit byte swap", value: "even byte counts", note: "AB CD → BA DC" },
              { name: "Word swap", value: "multiples of 4 bytes", note: "AB CD EF GH → EF GH AB CD" },
              { name: "Each value reversed", value: "32 or 64 bit", note: "for dumps with several values" },
              { name: "Input format", value: "hex bytes", note: "spaces / 0x prefixes accepted" },
              { name: "Number input", value: "int/uint 16, 32, 64 · float32, float64", note: "decimal, or 0x… for integers" },
            ]}
          />
        </Section>

        <Section title="C implementation">
          <CodeSnippet language="C" code={C_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["ieee-754-float", "twos-complement", "hex-to-ascii"]} />
      </ToolShell>
    </>
  );
}
