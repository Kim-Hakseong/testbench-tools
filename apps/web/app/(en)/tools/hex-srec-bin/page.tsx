import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { HexSrecBinTool } from "@/components/tool/HexSrecBinTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
  alternates: toolAlternates("hex-srec-bin", "en"),
  title: "Intel HEX · S-Record ↔ BIN Converter — firmware images",
  description:
    "Free online firmware image converter: Intel HEX or Motorola S-Record to raw binary and back, with checksum validation and segment map. 100% in your browser.",
  openGraph: { url: "/tools/hex-srec-bin/",
    images: ["/og/hex-srec-bin.png"], siteName: "TestBench.tools", title: "Intel HEX · S-Record ↔ BIN Converter — firmware images", description: "Convert firmware between Intel HEX, S-Record and raw binary with checksum validation.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "How does the tool tell Intel HEX from S-Record apart?",
    a: "By the first character: Intel HEX records start with ':' and S-Records with 'S'. Both formats carry per-line checksums, and every line is verified — a single flipped character is reported with its line number instead of producing a silently corrupted binary.",
  },
  {
    q: "What happens to address gaps when converting to BIN?",
    a: "A raw binary has no address information, so gaps between segments are filled with 0xFF — the value erased flash reads as, which flashing tools expect. You can set another value. The segment map shows exactly which ranges contained real data before you download.",
  },
  {
    q: "Why do I need a base address for BIN → HEX/SREC?",
    a: "A .bin file starts at byte 0 with no notion of where it lives in the MCU's memory map. HEX and SREC embed absolute addresses, so you must supply the flash base — 0x08000000 for STM32 on-chip flash is a common example — and the records are generated from there.",
  },
  {
    q: "My HEX file becomes a BIN of several hundred megabytes. Why?",
    a: "Because it also holds a few bytes far away from the program, such as option bytes or a configuration area, and a binary has to fill everything in between. An STM32 file with flash at 0x08000000 and option bytes at 0x1FFF7800 would need 384 MB. Set “From address” and “To address” to the flash, or save each segment as its own file. Above 256 MB the tool refuses instead of freezing the tab.",
  },
  {
    q: "How do I convert S19 to Intel HEX or the other way?",
    a: "Open the file and choose the output format. The addresses and the entry point are kept; nothing goes through a binary in between.",
  },
  {
    q: "How do I merge a bootloader and an application?",
    a: "Drop both files. Their segments go into one image, which you can save as HEX, S-Record or BIN. If the two overlap with different contents, the tool says how many bytes are affected.",
  },
  {
    q: "A checksum is wrong after I edited a line. How do I fix it?",
    a: "The message names the line, the checksum found and the right one. “Correct all checksums” recalculates every line. Do this only if you changed the file on purpose: otherwise the wrong checksum means that the data is damaged.",
  },
  {
    q: "Which record types are handled?",
    a: "Intel HEX: data (00), EOF (01), extended segment (02), extended linear (04) and start-address records (03/05). S-Record: S0 header, S1/S2/S3 data with 16/24/32-bit addresses, S5 and S6 counts, and S7/S8/S9 entry records. Generation picks the shortest S-Record address that fits, or the one you choose.",
  },
  {
    q: "Is my firmware uploaded?",
    a: "No. Parsing and generation run entirely in your browser — firmware never leaves your machine.",
  },
];

const PY_SNIPPET = `# Verify an Intel HEX record checksum by hand
line = ":10010000214601360121470136007EFE09D2190140"
data = bytes.fromhex(line[1:])
assert sum(data) & 0xFF == 0     # all bytes incl. checksum sum to zero

count, addr, rtype = data[0], int.from_bytes(data[1:3], "big"), data[3]
assert (count, addr, rtype) == (16, 0x0100, 0)   # 16 data bytes @ 0x0100`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "Intel HEX · S-Record ↔ BIN Converter", description: metadata.description!, slug: "hex-srec-bin", faqs: FAQS })} />
      <ToolShell slug="hex-srec-bin">
        <HexSrecBinTool />
        <AdSlot id="hex-srec-bin-results" />

        <AnswerBox>
          This tool converts firmware images between the three formats
          toolchains emit and flashers expect: Intel HEX, Motorola S-Record
          and raw binary, in any direction, and can write a C array. Paste or
          open a HEX/SREC file to get a validated segment map and a .bin
          download (gaps filled with 0xFF); or take a .bin, give it a base
          address, and generate proper HEX or SREC records — every checksum
          computed for you. Several files are merged, and an address range can
          be cut out or moved.
        </AnswerBox>

        <Section title="How it works">
          <p>
            Both text formats encode address + data + checksum per line. Intel
            HEX keeps 16-bit addresses per record and adds extended-linear
            records for the upper 16 bits; S-Records widen the address field
            itself (S1/S2/S3 for 16/24/32-bit). The parser validates every
            line&apos;s checksum and length, resolves the addressing scheme,
            merges touching byte runs into segments, and either flattens them
            into a binary or re-emits them as records — the same round trip
            your toolchain&apos;s objcopy performs.
          </p>
        </Section>

        <Section title="Worked example">
          <DataWell>
            :10010000214601360121470136007EFE09D2190140
            <br />
            → 16 bytes at 0x0100, checksum <span className="text-ok">0x40 valid</span>
            <br />
            :00000001FF → end of file · output: one segment of 16 bytes, 0x0100–0x010F
          </DataWell>
        </Section>

        <AdSlot id="hex-srec-bin-content" />

        <Section title="Parameters">
          <ParamsTable
            rows={[
              { name: "Intel HEX records", value: "00 · 01 · 02 · 04 · 03/05" },
              { name: "S-Records", value: "S0 · S1/S2/S3 · S5/S6 · S7/S8/S9" },
              { name: "Checksums", value: "verified per line", note: "line number on failure" },
              { name: "Gap fill", value: "0xFF, or your value", note: "erased-flash value" },
              { name: "Output", value: "BIN · Intel HEX · S-Record · C array", note: "8 to 64 bytes per line" },
              { name: "Address range", value: "from … to, new start", note: "cut out or move a part" },
              { name: "CRC-32", value: "of the binary", note: "gaps filled as set" },
              { name: "BIN base address", value: "user-supplied hex", note: "e.g. 0x08000000" },
            ]}
          />
        </Section>

        <Section title="Python reference">
          <CodeSnippet language="Python" code={PY_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["hex-file-compare", "hex-file-viewer", "custom-crc"]} />
      </ToolShell>
    </>
  );
}
