import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { HexCompareTool } from "@/components/tool/HexCompareTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "Hex File Compare Online — Intel HEX, S19 and BIN";

export const metadata: Metadata = {
  alternates: toolAlternates("hex-file-compare", "en"),
  title: TITLE,
  description:
    "Compare two firmware files online: Intel HEX, Motorola S19 or BIN, in any combination, by address instead of line by line. Shows changed, added and missing bytes. No upload.",
  openGraph: {
    url: "/tools/hex-file-compare/", images: ["/og/hex-file-compare.png"], siteName: "TestBench.tools", title: TITLE, type: "website",
    description: "Compare two firmware files by address: Intel HEX, S19 or BIN, in any combination. Shows only bytes that really differ. No upload.",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "How do I compare two Intel HEX files?",
    a: "Open one on each side, or drop both on one side at once. The list shows each address range with different bytes; click a row to see the bytes of both files. If the files hold the same data in different records, the tool says so.",
  },
  {
    q: "Can I compare a HEX file with a BIN or S19 file?",
    a: "Yes, in any combination. A BIN file has no addresses, so it is placed at the lowest address of the other file. Type another base address if the binary was read from elsewhere, for example 08000000 for the start of the STM32 flash.",
  },
  {
    q: "Does the chip hold this firmware?",
    a: "Read the flash back with your programmer, save it as HEX or BIN and compare it with the file you built. Leave “Bytes missing in one file count as 0xFF” switched on, because the read-back also contains the empty flash. What remains are real differences: often serial numbers, settings or a CRC written after the build.",
  },
  {
    q: "Two builds of the same source differ. Why?",
    a: "Usually by a build date, a version string or a build ID that the linker writes. These are short ranges at fixed addresses. Differences that begin at one address and continue to the end mean that code grew or shrank there and everything behind it moved.",
  },
  {
    q: "Can it compare any two files?",
    a: "Yes. A file that is neither Intel HEX nor S-Record is compared byte by byte from its beginning.",
  },
  {
    q: "Is my firmware uploaded?",
    a: "No. Both files are read in your browser and stay on your computer. You can disconnect from the network before opening them.",
  },
];

const SHELL = `# The same with GNU objcopy and cmp: turn both into binaries, then compare
objcopy -I ihex -O binary --gap-fill 0xFF old.hex old.bin
objcopy -I srec -O binary --gap-fill 0xFF new.s19 new.bin
cmp -l old.bin new.bin | head      # offset from the first byte, old and new value (octal)

# or with the Python package intelhex, HEX only
hexdiff.py old.hex new.hex`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "Hex File Compare", description: metadata.description!, slug: "hex-file-compare", faqs: FAQS })} />
      <ToolShell slug="hex-file-compare">
        <HexCompareTool />
        <AdSlot id="hex-file-compare-results" />

        <AnswerBox>
          This tool compares two firmware files by address. Each file may be Intel
          HEX, Motorola S-Record or a raw binary. It lists the address ranges
          where the bytes differ and shows both versions of the bytes side by
          side. Line length, record order and format play no part: two files
          that program the same bytes count as equal.
        </AnswerBox>

        <Section title="Why a text comparison is not enough">
          <p>
            A HEX file is a list of records, and each tool cuts its records
            differently. The same program can come with 16 or 32 bytes per line,
            with its sections in another order, or as S19 from one tool and HEX
            from another. A text diff then marks every line. The other way round
            it hides things: one inserted instruction moves everything behind it,
            and the text shows changed checksums, not where the change begins.
          </p>
          <p>
            This page first reads both files into memory maps, checks every
            checksum, and then compares what stands at each address.
          </p>
        </Section>

        <Section title="Worked example">
          <p>
            “Show an example” loads two builds of a small program, version 1.1 as
            Intel HEX and version 1.2 as S19 with longer lines. No line of one
            file appears in the other, and yet only 15 bytes differ:
          </p>
          <DataWell>
            0x08000044 … 0x08000044&nbsp;&nbsp;1 byte&nbsp;&nbsp;&nbsp;01 → 02&nbsp;&nbsp;(version number)
            <br />
            0x080000A8 … 0x080000A9&nbsp;&nbsp;2 bytes&nbsp;&nbsp;E8 03 → 10 27&nbsp;&nbsp;(1000 → 10000)
            <br />
            0x08000140 … 0x08000147&nbsp;&nbsp;8 bytes&nbsp;&nbsp;only in B&nbsp;&nbsp;(code added at the end)
            <br />
            0x0800F800 … 0x0800F803&nbsp;&nbsp;4 bytes&nbsp;&nbsp;only in A&nbsp;&nbsp;(settings, missing in the new file)
          </DataWell>
        </Section>

        <Section title="Bytes that only one file has">
          <p>
            A HEX file leaves out what the linker did not fill, while a file read
            back from the chip covers the whole flash and holds 0xFF there. With
            “Bytes missing in one file count as 0xFF” the two are equal, which
            answers the usual question of whether the chip holds this firmware.
            Switch it off to see every address that only one of the files
            contains, for example to check that a section is present at all.
          </p>
          <p>
            A binary carries no addresses. It is placed at the start of the other
            file, or at the base address you type. If the whole list is red, the
            base address is usually wrong.
          </p>
        </Section>

        <AdSlot id="hex-file-compare-content" />

        <Section title="What is read">
          <ParamsTable
            rows={[
              { name: "Intel HEX", value: "records 00 to 05", note: ".hex .ihex .h86 · every checksum checked" },
              { name: "S-Record", value: "S0 to S9", note: ".s19 .s28 .s37 .srec .mot · every checksum checked" },
              { name: "Binary", value: "any other file", note: "base address by hand" },
              { name: "One row of the list", value: "changes up to 8 bytes apart", note: "the number of bytes counts only those that differ" },
              { name: "CSV", value: "address range, kind, bytes of both files", note: "up to 64 bytes for each range" },
            ]}
          />
          <p>
            Reading and comparing were checked against two independent programs,
            intelhex and bincopy, and GNU objcopy: 400 random images with gaps,
            data across 64 KB borders and addresses up to 0xFFFFFFFF, in both
            formats, and 300 comparisons byte by byte.
          </p>
        </Section>

        <Section title="On the command line">
          <CodeSnippet language="Shell" code={SHELL} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["hex-srec-bin", "hex-file-viewer", "custom-crc"]} />
      </ToolShell>
    </>
  );
}
