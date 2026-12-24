import type { Metadata } from "next";
import { GS1_TABLE } from "@testbench/bench-core/src/gs1";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { AppCard } from "@/components/tool/AppCard";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { Gs1Tool } from "@/components/tool/Gs1Tool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "GS1 Barcode Decoder: GS1-128 and GS1 DataMatrix, all AIs";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/gs1-barcode-decoder/" },
  title: TITLE,
  description:
    "Free online GS1 decoder and builder: paste or scan GS1-128 or GS1 DataMatrix data to see every application identifier, with check digits, dates and lost FNC1 separators checked.",
  openGraph: { url: "/tools/gs1-barcode-decoder/",
    images: ["/og/gs1-barcode-decoder.png"], siteName: "TestBench.tools", title: TITLE, description: "Paste or scan GS1 data: every application identifier explained, check digits and dates checked, lost separators found.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "How do I decode a GS1-128 or GS1 DataMatrix barcode?",
    a: "Scan it into the box at the top, or paste the text your scanner or software gives you. The page splits the text at the application identifiers and shows what each value is. It reads text, not pictures: to get from a photo to the text you need a scanner or a scanner app first.",
  },
  {
    q: "What is the FNC1 or GS separator?",
    a: "A value of variable length, such as a lot number, needs a mark where it ends. In the barcode that mark is the special character FNC1. A scanner sends it as the control character GS, which is ASCII 29 or hex 1D and cannot be seen on screen. A value of predefined length, such as a GTIN or a date, needs none, and neither does the last value in the code.",
  },
  {
    q: "My lot number has the expiry date stuck to its end. Why?",
    a: "The separator got lost between the scanner and your software. Lot ABC123 followed by (17)271231 then arrives as 10ABC12317271231, and by the GS1 rules that is one lot number, ABC12317271231. This page shows that reading and also lists the other ways to split the text in which every value is valid. The cure is in the scanner: set it to send the GS character, or a visible character in its place.",
  },
  {
    q: "Can a program put a lost separator back?",
    a: "Not with certainty. Often only one split makes sense, because dates and check digits rarely fit by chance. But a lot number followed by a serial number, both free text, can be cut in several places. So this page offers the possible splits and leaves the choice to you.",
  },
  {
    q: "Which forms of input does it take?",
    a: "Raw scanner text with the GS character, with or without a symbology identifier such as ]C1 or ]d2 in front; text with brackets, such as (01)09506000134352(10)LOT42; text in which the separator is written as <GS>, {GS}, [GS], <FNC1>, \\x1D, ^], ^, | or ~; and hex bytes separated by spaces.",
  },
  {
    q: "What do ]C1, ]d2 and ]Q3 mean?",
    a: "They are symbology identifiers, which a scanner can put in front of the data to say what kind of code it read. ]C1 is GS1-128, ]d2 is GS1 DataMatrix and ]Q3 is GS1 QR Code. ]C0 is an ordinary Code 128 and ]d1 an ordinary Data Matrix: if you see those, the code was printed without the FNC1 at the start that marks it as GS1.",
  },
  {
    q: "How is a GS1 check digit calculated?",
    a: "Leave out the check digit, multiply the other digits by 3, 1, 3, 1 and so on from the right, and add them up. The check digit is what is missing to the next multiple of ten. GTIN, SSCC and GLN all use this rule. In the Build tab, type the number without its check digit and the page offers the complete one.",
  },
  {
    q: "What does day 00 in a date mean?",
    a: "Only the month was given. This page shows the last day of that month. Some identifiers, such as (7006) first freeze date, need a real day, and there 00 is reported as an error.",
  },
  {
    q: "How does it know the century of a two-digit year?",
    a: "By GS1's rule: a year is taken to lie at most 49 years back and 50 years ahead of the current one.",
  },
  {
    q: "What does it not check?",
    a: "Whether the company prefix, country, currency or package type in a value really exists, and whether a product is registered. It does not read HIBC, ISO 15434 or GS1 Digital Link data, but it tells you when it sees them. The codes it draws were read by three software decoders, not graded with a verifier.",
  },
  {
    q: "Is what I scan sent anywhere?",
    a: "No. The page works in your browser and the site has no upload endpoint.",
  },
];

const PY_SNIPPET = `# pip install biip   (open source, needs Python)
import biip

scan = "]d201095060001343521727123110LOT42\\x1d21A0007"
for e in biip.parse(scan).gs1_message.element_strings:
    print(e.ai.ai, e.ai.data_title, e.value, e.date or "")

# 01 GTIN 09506000134352
# 17 USE BY or EXPIRY 271231 2027-12-31
# 10 BATCH/LOT LOT42
# 21 SERIAL A0007`;

/** “N14” → “14 digits”, “X..20” → “up to 20 characters”, several parts joined with +. */
function format(spec: string): string {
  return spec
    .split(" ")
    .map((raw) => {
      const optional = raw.startsWith("[");
      const size = raw.replace(/[[\]]/g, "").split(",")[0]!;
      const n = size.replace(/\D/g, "");
      const unit = size[0] === "N" ? (n === "1" ? "digit" : "digits") : n === "1" ? "character" : "characters";
      return `${size.includes("..") ? "up to " : ""}${n} ${unit}${optional ? " (optional)" : ""}`;
    })
    .join(" + ");
}

const ALL = GS1_TABLE.trim().split("\n").map((line) => {
  const [ai = "", star, spec = "", , title = ""] = line.split("|");
  return { ai, title, format: format(spec), separator: star !== "*" };
});

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "GS1 Barcode Decoder", description: metadata.description!, slug: "gs1-barcode-decoder", faqs: FAQS })} />
      <ToolShell slug="gs1-barcode-decoder">
        <Gs1Tool />
        {/* Barhatch. Shows nothing until content/store-links.json has its link. */}
        <AppCard slug="gs1-barcode-decoder" />
        <AdSlot id="gs1-barcode-decoder-results" />

        <AnswerBox>
          This page reads the text of a GS1-128, GS1 DataMatrix or GS1 QR
          code. It splits it into application identifiers, names each value,
          and checks lengths, characters, dates and check digits against
          GS1&apos;s own rules. If the scanner lost a separator, it lists the
          ways the text can be split. The Build tab goes the other way: enter
          the values and get the data with its separators, and the code itself
          as SVG.
        </AnswerBox>

        <Section title="How to use it">
          <p>
            Click into the box, press Clear and scan. Most scanners act as a
            keyboard, so the text appears as if typed. On a keyboard the
            separator is Ctrl+], which ordinary text fields ignore; this box
            catches it and writes &lt;GS&gt;. After Enter, which many scanners
            send at the end, the next scan replaces the last one.
          </p>
          <p>
            Red text marks a value that breaks a rule and says why. Yellow text
            is about the set of values: GS1 wants a lot number, for example, to
            come with the GTIN it belongs to.
          </p>
        </Section>

        <Section title="Worked example">
          <DataWell>
            <span className="break-all">]d201095060001343521727123110LOT42&lt;GS&gt;21A0007</span>
            <br />
            ]d2{"   "}GS1 DataMatrix
            <br />
            (01){"  "}09506000134352{"  "}GTIN, check digit 2 is right
            <br />
            (17){"  "}271231{"  "}use by 31 December 2027
            <br />
            (10){"  "}LOT42{"  "}lot, ended by the separator
            <br />
            (21){"  "}A0007{"  "}serial number, last value, no separator
          </DataWell>
          <p>
            The GTIN and the date need no separator, because GS1 has fixed their
            lengths. That is why they usually come first: put the lot number
            last and the code needs one character less.
          </p>
        </Section>

        <Section title="When the separator is missing">
          <p>
            This fault is easy to miss, because the wrong reading is a valid
            one:
          </p>
          <DataWell>
            sent by the code{"   "}10ABC123&lt;GS&gt;17271231
            <br />
            arrives as{"         "}10ABC12317271231
            <br />
            read as{"            "}(10) <span className="text-err">ABC12317271231</span>
            <br />
            meant was{"          "}(10) <span className="text-ok">ABC123</span> (17) <span className="text-ok">271231</span>
          </DataWell>
          <p>
            Use the button “Test a scanner” to find out what yours does. It
            should send GS, or a visible character that you choose in its
            settings. Zebra scanners, for one, have a setting called FN1
            Substitution for that. Pick a character that GS1 values cannot
            contain, such as | or ^.
          </p>
        </Section>

        <AdSlot id="gs1-barcode-decoder-content" />

        <Section title="Common application identifiers">
          <ParamsTable
            rows={[
              { name: "(00)", value: "SSCC", note: "18 digits, number of a pallet or parcel" },
              { name: "(01)", value: "GTIN", note: "14 digits, shorter article numbers get zeros in front" },
              { name: "(02) + (37)", value: "content and count", note: "GTIN of the articles inside, and how many" },
              { name: "(10)", value: "batch or lot", note: "up to 20 characters, separator" },
              { name: "(11)", value: "production date", note: "YYMMDD" },
              { name: "(15)", value: "best before", note: "YYMMDD" },
              { name: "(17)", value: "use by or expiry", note: "YYMMDD" },
              { name: "(21)", value: "serial number", note: "up to 20 characters, separator" },
              { name: "(310n)", value: "net weight in kg", note: "6 digits, n of them behind the point: (3103)001250 is 1.250 kg" },
              { name: "(400)", value: "order number", note: "up to 30 characters, separator" },
              { name: "(410)", value: "ship to", note: "13-digit location number (GLN)" },
              { name: "(8006)", value: "piece of an article", note: "GTIN, then piece and total" },
            ]}
          />
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium text-ink">All GS1 application identifiers</summary>
            <div className="mt-3 overflow-x-auto rounded-card border border-line-soft">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line-soft text-xs uppercase tracking-wide text-mute">
                    <th className="px-3 py-2 font-medium">AI</th>
                    <th className="px-3 py-2 font-medium">Name</th>
                    <th className="px-3 py-2 font-medium">Value</th>
                    <th className="px-3 py-2 font-medium">Separator</th>
                  </tr>
                </thead>
                <tbody>
                  {ALL.map((r) => (
                    <tr key={r.ai} className="border-b border-line-soft last:border-0">
                      <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[13px] text-ink">{r.ai}</td>
                      <td className="px-3 py-1.5 text-body">{r.title}</td>
                      <td className="px-3 py-1.5 text-mute">{r.format}</td>
                      <td className="px-3 py-1.5 text-mute">{r.separator ? "yes" : "no"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-sm text-mute">
              From the GS1 Barcode Syntax Dictionary, © GS1 AISBL, Apache
              License 2.0. “Separator” says whether one is needed when another
              value follows.
            </p>
          </details>
        </Section>

        <Section title="The codes it draws">
          <ParamsTable
            rows={[
              { name: "GS1 DataMatrix", value: "ECC 200, square", note: "module 0.5 mm, quiet zone 2 modules" },
              { name: "GS1-128", value: "up to 48 characters", note: "narrow bar 0.5 mm, 32 mm high, quiet zone 10 bars" },
              { name: "File", value: "SVG, one code", note: "the code only, without the text under it" },
            ]}
          />
          <p>
            For a label or package, check the size your trading partner asks
            for. Scale the SVG as a whole and print a sample to scan before the
            real run.
          </p>
        </Section>

        <Section title="The same in Python">
          <CodeSnippet language="Python" code={PY_SNIPPET} />
        </Section>

        <Section title="How it was checked">
          <p>
            It was compared with GS1&apos;s own Barcode Syntax Engine on 48,000
            generated texts, about a quarter of them faulty. The two agreed on
            what is valid and on the data to encode, with three known
            exceptions: the country, currency and package lists are not checked
            here, spaces around a value are dropped, and (03) may stand
            with (7003) and (8008), as in the newer edition of GS1&apos;s rules.
          </p>
          <p>
            All 6,000 GS1 DataMatrix and 4,693 GS1-128 codes drawn for the test
            were read back correctly: both kinds by zxing-cpp, 2,000 of the
            DataMatrix codes also by libdmtx, the GS1-128 codes also by zbar.
            No printed code was graded.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["hex-to-ascii", "frame-workbench", "mdb-viewer"]} />
      </ToolShell>
    </>
  );
}
