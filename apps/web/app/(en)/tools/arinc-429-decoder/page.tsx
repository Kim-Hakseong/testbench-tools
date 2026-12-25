import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { Arinc429Tool } from "@/components/tool/Arinc429Tool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/arinc-429-decoder/" },
  title: "ARINC 429 Word Decoder — label, SDI, SSM, BNR/BCD, parity",
  description:
    "Free ARINC 429 word decoder: octal label with both bit-order readings, SDI, SSM, BNR and BCD data and an odd-parity check, plus the SSM code table for BNR, BCD and discrete words and the BCD subfield map. 100% in your browser.",
  openGraph: { url: "/tools/arinc-429-decoder/",
    images: ["/og/arinc-429-decoder.png"], siteName: "TestBench.tools",
    title: "ARINC 429 Word Decoder",
    description: "Decode a 32-bit ARINC 429 word field by field, with both label bit-order conventions shown.",
    type: "website",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "Why does my label read 205 in one tool and 241 in another?",
    a: "Because the two tools number the label bits in opposite directions, and the readings are bit-reverses of each other. Public sources genuinely disagree: some annotate word bit 1 as the label's most significant bit, others put the MSB at bit 8. Both describe the same sequence on the wire — the difference only appears once you write the word as a hex number. This decoder shows both readings on every word so you can match whichever your equipment documentation uses.",
  },
  {
    q: "How is an ARINC 429 word laid out?",
    a: "Thirty-two bits, numbered from 1: label in bits 1-8, SDI in bits 9-10, data in bits 11-29, SSM in bits 30-31 and odd parity in bit 32. Bit 1 goes out first, and the label is the one field whose bits are ordered opposite to the rest — which is exactly why its octal reading is contested.",
  },
  {
    q: "What does the SSM mean?",
    a: "It depends on the data format, which is why no single format-independent table exists. For BNR it reports failure warning, no computed data, functional test or normal operation; for BCD it carries sign and direction (plus/north/east versus minus/south/west) alongside the same failure states; discrete words use their own reading. Tell the tool which format your parameter uses and it shows that one, otherwise it shows the alternatives rather than guessing. All four codes under all three readings are tabulated on this page.",
  },
  {
    q: "What does SSM 11 mean on an ARINC 429 word?",
    a: "Nothing, until you know the data format — and the three readings of 11 disagree about whether the word is good. On a BNR parameter it is Normal Operation; on a BCD parameter it is the negative sign (Minus, South, West, Left, From, Below); on a discrete word it is Failure Warning. Code 00 inverts the same trap: Failure Warning for BNR, the positive sign for BCD, Verified Data for discrete. Only codes 01 (No Computed Data) and 10 (Functional Test) read the same in all three.",
  },
  {
    q: "How does a BCD data field differ from a BNR one?",
    a: "Both occupy the same bits, but they are read differently. BNR treats bits 11-29 as one signed two's-complement number with bit 29 as the sign, so its meaning needs a full-scale range to become units. BCD splits the same span into five digit subfields — bits 29-27 (3 bits, 0-7), then 26-23, 22-19, 18-15 and 14-11 (4 bits, 0-9) — so the largest BCD value is 79999 and the sign lives in the SSM instead of the data field. A nibble above 9 in any of the lower four subfields means the word is not valid BCD; the 3-bit top digit cannot overflow that way.",
  },
  {
    q: "What does SDI 11 mean on an ARINC 429 word?",
    a: "That bits 10 and 9 are both set, which this decoder shows as SDI 3. In the hex word it is the mask 0x00000300, so (word >> 8) & 0x3 returns 3. Which unit that code identifies is not fixed by the word format — it is assigned per parameter in the interface control document, and some parameters use bits 9-10 as extra data bits rather than as an SDI. Changing the SDI by one bit also flips the parity bit, so the same parameter with SDI 00 and SDI 01 differs in the first hex digit as well as the third from the right.",
  },
  {
    q: "How is an ARINC 429 label coded in octal?",
    a: "As three octal digits packed into eight bits, grouped 2-3-3: the first digit is two bits (0-3) and the other two are three bits each (0-7), so labels run from 000 to 377. Label 205 is 10 000 101, which is 0x85. Those eight bits sit in bits 1-8 of the word either directly or bit-reversed — 0x85 or 0xA1 for label 205 — depending on which end of the label field is taken as the most significant bit.",
  },
  {
    q: "Why do I have to enter the full-scale range myself?",
    a: "Because a BNR field carries no units. The 19 data bits are a signed two's-complement number whose meaning comes from the parameter's full-scale range, published in the equipment's interface control document. The decoder gives you the raw signed value and applies whatever scale you supply.",
  },
  {
    q: "Why is there no table of what each label means?",
    a: "Label assignments live in the ARINC 429 specification and in per-aircraft interface control documents, which are paid, controlled documents. Publishing a guessed table would produce silently wrong readings, so this tool reports the octal label and leaves the meaning to your ICD. The same applies to equipment IDs.",
  },
  {
    q: "Can I decode a whole capture at once?",
    a: "Yes. Paste one word on each line, or the lines of a log: every hex number of eight digits on a line is taken as a word, so time stamps and channel names do no harm. The list shows label, SDI, SSM, data, value and parity of each word and can be saved as CSV. The format and range you set apply to all words, so paste the words of one label if you need values.",
  },
  {
    q: "What do I enter as significant bits?",
    a: "The number of data bits below the sign that the ICD gives for a BNR parameter. The most significant one is always bit 28, so a parameter with 10 significant bits uses bits 28–19 and its resolution is the full-scale range divided by 2^10. The lower bits are padding, or hold something else, and are left out of the value.",
  },
  {
    q: "My analyser shows A14006E0 instead of E00640A1. Is that the same word?",
    a: "Yes, with the four bytes in reverse, so that the label byte comes first. Set “Byte order of the hex words” to “label first”. This is independent of the bit order inside the label byte.",
  },
  {
    q: "Is my data uploaded?",
    a: "No. The words are decoded entirely in your browser.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "ARINC 429 Word Decoder", description: metadata.description!, slug: "arinc-429-decoder", faqs: FAQS })} />
      <ToolShell slug="arinc-429-decoder">
        <Arinc429Tool />
        <AdSlot id="arinc-429-decoder-results" />

        <AnswerBox>
          This tool decodes 32-bit ARINC 429 words, one or a whole list. Paste them as hex and it
          returns the octal label — under both bit-order conventions, because
          published sources disagree — plus the SDI, the SSM read for your data
          format, the BNR and BCD views of the data field, and an odd-parity
          check on bit 32. Reference: <code>0xE00640A1</code> decodes field by
          field with valid parity. Below the tool, the SDI table shows where
          bits 9 and 10 sit in the hex word, the octal label section shows how
          three digits pack into eight bits, the SSM table lists all four
          codes under the BNR, BCD and discrete readings, and the BCD subfield
          map shows which bits hold which digit.
        </AnswerBox>

        <Section title="How it works">
          <p>
            An ARINC 429 word is thirty-two bits with a fixed map: label, source
            or destination identifier, data, sign/status matrix, parity. Bit 1
            leaves first, and the label leaves ahead of everything else. What
            makes the label awkward is that its bits run in the opposite
            direction to every other field, so writing the word as a hex number
            forces a choice about which end of the label byte is most
            significant — and the public documentation splits on that choice.
          </p>
          <p>
            Rather than pick one and hope, this decoder treats it as a setting
            and always prints the other reading beside the answer. If your
            analyser says 205 and your ICD says 241, that is not a fault in
            either: they are the same eight bits counted from opposite ends. The
            same restraint governs the rest of the tool — the SSM is only
            interpreted once you say whether the parameter is BNR, BCD or
            discrete, and the BNR value stays raw until you supply the
            full-scale range that gives it units.
          </p>
        </Section>

        <Section title="Worked example">
          <DataWell>
            0xE00640A1 → 32 bits, bit 32 first
            <br />
            P 1 · SSM 11 · data 0000000000110010000 · SDI 00 · label 10100001
            <br />
            parity <span className="text-ok">valid</span> (odd across all 32 bits)
            <br />
            label reads one way as 205, the other as 241
            <br />
            BNR raw 400 → at 512 full scale 400 × 512 / 2¹⁸ = <span className="text-ok">0.78125</span>
            <br />
            data field 0x21800 (bits 28, 23 and 22 set) at 512 full scale → <span className="text-ok">268</span> (GE Figure 7)
          </DataWell>
        </Section>

        <AdSlot id="arinc-429-decoder-content" />

        <Section title="Word fields">
          <ParamsTable
            rows={[
              { name: "Bits 1–8", value: "Label", note: "octal, bit order contested" },
              { name: "Bits 9–10", value: "SDI", note: "source/destination · hex mask 0x00000300" },
              { name: "Bits 11–29", value: "Data", note: "BNR or BCD" },
              { name: "Bit 29", value: "BNR sign", note: "1 = negative" },
              { name: "Bits 30–31", value: "SSM", note: "meaning follows the format" },
              { name: "Bit 32", value: "Parity", note: "odd, over all 32 bits" },
              { name: "BNR range", value: "full scale / 2ⁿ", note: "resolution with n significant bits below the sign" },
              { name: "BCD", value: "5 digits", note: "top digit is 3 bits" },
              { name: "Bit rate", value: "12.5 or 100 kbit/s" },
            ]}
          />
          <p className="mt-3 text-sm text-mute">
            Field map and parity cross-checked against the AIM ARINC 429 tutorial,
            the GE Intelligent Platforms / Condor-Ballard protocol tutorial, and
            the Holt HI-35850 datasheet. Label assignments and equipment IDs are
            deliberately not published here — they live in the paid specification
            and in per-aircraft interface control documents.
          </p>
        </Section>

        <Section title="SDI — bits 9 and 10, and where they sit in the hex word">
          <p>
            The source/destination identifier is the two bits between the label
            and the data field. The decoder reports it as a number,
            <code> (bit 10 &lt;&lt; 1) | bit 9</code>, so an SDI your ICD writes
            as <code>11</code> shows here as 3, <code>10</code> as 2 and
            <code> 01</code> as 1. In the 32-bit hex word those two bits are
            the mask <code>0x00000300</code> — the low half of the third hex
            digit from the right — so <code>(word &gt;&gt; 8) &amp; 0x3</code>
            {" "}pulls the SDI out of a capture without decoding anything else.
          </p>
          <ParamsTable
            rows={[
              { name: "SDI 00", value: "0xE00640A1", note: "bit 10 = 0, bit 9 = 0 · decoder shows 0 · parity bit 1" },
              { name: "SDI 01", value: "0x600641A1", note: "bit 10 = 0, bit 9 = 1 · decoder shows 1 · parity bit 0" },
              { name: "SDI 10", value: "0x600642A1", note: "bit 10 = 1, bit 9 = 0 · decoder shows 2 · parity bit 0" },
              { name: "SDI 11", value: "0xE00643A1", note: "bit 10 = 1, bit 9 = 1 · decoder shows 3 · parity bit 1" },
            ]}
          />
          <p className="mt-3">
            All four rows are the same word — label 205, data 400, SSM 11 — with
            only the SDI changed. The third digit from the right steps 0, 1, 2,
            3 as expected, but the first digit moves too: setting one SDI bit
            adds a 1 to the word, so the odd-parity bit in bit 32 has to flip
            and the leading <code>E</code> becomes <code>6</code>. Two words in
            a capture that differ in both of those digits and nowhere else are
            the same parameter under two SDI codes, not a corrupted frame. A
            second reference: label 213 with SDI 10, zero data and SSM 00
            builds to <code>0x000002D1</code>.
          </p>
          <p className="mt-3">
            What a given code stands for — which unit sent the word, or which
            one it is meant for — is defined per parameter in the interface
            control document and is not tabulated here, for the same reason the
            label meanings are not. One caution when reading the SDI card: some
            parameters carry no SDI and extend the data field down over bits
            9–10 instead. The word itself does not say which, and this decoder
            always shows bits 9–10 as SDI and bits 11–29 as data, so for such a
            parameter the SDI value is really the two lowest data bits.
          </p>
        </Section>

        <Section title="Octal label coding — three digits in eight bits">
          <p>
            A label is written as three octal digits but stored in eight bits,
            so the digits are not equal in width: the first holds two bits and
            runs 0–3, the other two hold three bits and run 0–7. That is why
            labels stop at 377 and why a label such as 400 does not exist. The
            eight bits then go into bits 1–8 of the word either as they stand
            or bit-reversed, depending on which end your documentation calls
            the most significant.
          </p>
          <ParamsTable
            rows={[
              { name: "Label 205", value: "10 000 101 = 0x85", note: "label octet 0xA1 with MSB at bit 1 · 0x85 with MSB at bit 8" },
              { name: "Label 213", value: "10 001 011 = 0x8B", note: "label octet 0xD1 with MSB at bit 1 · 0x8B with MSB at bit 8" },
              { name: "Label 005", value: "00 000 101 = 0x05", note: "label octet 0xA0 with MSB at bit 1 · 0x05 with MSB at bit 8" },
              { name: "Label 377", value: "11 111 111 = 0xFF", note: "label octet 0xFF either way" },
            ]}
          />
          <p className="mt-3">
            The label octet is the last two hex digits of the word, which is
            why <code>0xE00640A1</code> ends in <code>A1</code> for label 205
            under the MSB-at-bit-1 reading. Going the other way, split the
            octet into bits, reverse them if your convention needs it, and
            group them 2-3-3 from the left: <code>A1</code> is
            {" "}<code>10100001</code>, reversed <code>10000101</code>, grouped
            {" "}<code>10 000 101</code>, read 205. Skip the reversal and the
            same octet groups as <code>10 100 001</code>, read 241.
          </p>
          <p className="mt-3 text-sm text-mute">
            The 213 → D1 pair is the example Holt and Wikipedia both publish;
            the 005 pattern is the one GE tabulates in its discrete-word table,
            where it is read with the MSB at bit 8.
          </p>
        </Section>

        <Section title="SSM codes for BNR, BCD and discrete words">
          <p>
            The sign/status matrix is two bits, and the decoder indexes them as
            <code> (bit 31 &lt;&lt; 1) | bit 30</code> — so the pair written
            below as <code>01</code> is bit 31 = 0, bit 30 = 1. The same two
            bits carry three different vocabularies, and they do not merely
            differ in wording: code 11 is a healthy BNR word but a failed
            discrete one, and code 00 is the reverse. Reading the SSM without
            knowing the parameter&apos;s format is how a failure warning gets
            logged as normal operation.
          </p>
          <ParamsTable
            rows={[
              { name: "SSM 00", value: "BNR · Failure Warning", note: "BCD · Plus, North, East, Right, To, Above — discrete · Verified Data, Normal Operation" },
              { name: "SSM 01", value: "BNR · No Computed Data", note: "BCD · No Computed Data — discrete · No Computed Data" },
              { name: "SSM 10", value: "BNR · Functional Test", note: "BCD · Functional Test — discrete · Functional Test" },
              { name: "SSM 11", value: "BNR · Normal Operation", note: "BCD · Minus, South, West, Left, From, Below — discrete · Failure Warning" },
            ]}
          />
          <p className="mt-3">
            Two codes are therefore unambiguous whatever the format: 01 always
            means no computed data and 10 always means functional test. Only 00
            and 11 need the format, because that is where BCD spends the field
            on a sign and discrete words invert the health reading. In the
            worked example above, SSM 11 on a BNR parameter is Normal
            Operation; the same word declared discrete would read Failure
            Warning.
          </p>
          <p className="mt-3 text-sm text-mute">
            The three readings above are the tables this site&apos;s engine is
            tested against, taken from the AIM tutorial (p. 12), the GE
            Intelligent Platforms tutorial (Tables 4 and 5), the MaxT
            tutorial and Wikipedia. GE publishes only the BNR and BCD columns;
            the discrete column comes from AIM and Wikipedia, which agree.
          </p>
        </Section>

        <Section title="BCD data field — subfield map">
          <p>
            A BCD parameter does not use bits 11–29 as a number. It splits them
            into five digit subfields, with the most significant digit in bits
            29–27 — only three bits wide, so that digit runs 0–7 while the four
            below it hold 0–9. The largest value a BCD word can carry is
            therefore 79999, and because the sign has moved into the SSM, the
            data field itself is unsigned.
          </p>
          <ParamsTable
            rows={[
              { name: "Bits 29–27", value: "digit 1 (MSD)", note: "3 bits · 0–7" },
              { name: "Bits 26–23", value: "digit 2", note: "4 bits · 0–9" },
              { name: "Bits 22–19", value: "digit 3", note: "4 bits · 0–9" },
              { name: "Bits 18–15", value: "digit 4", note: "4 bits · 0–9" },
              { name: "Bits 14–11", value: "digit 5 (LSD)", note: "4 bits · 0–9" },
            ]}
          />
          <DataWell>
            data field 0x25786 → digits 2 5 7 8 6 → <span className="text-ok">25786</span> (GE Figure 5, SSM 00 = plus)
            <br />
            data field 0x75839 → digits 7 5 8 3 9 → <span className="text-ok">75839</span>
            <br />
            data field 0x2578A → last nibble 0xA → <span className="text-err">not valid BCD</span>
          </DataWell>
          <p className="mt-3">
            Validity is checked on the lower four subfields only. A three-bit
            digit cannot exceed 7, so it can never be an illegal decimal digit;
            a four-bit one can, and a nibble of 0xA–0xF is the usual sign that
            the word was BNR all along or that the capture slipped a bit.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["mil-1553-command-word", "bit-field-extractor", "twos-complement"]} />
      </ToolShell>
    </>
  );
}
