import type { Metadata } from "next";
import Link from "next/link";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { OdfViewerTool } from "@/components/tool/OdfViewerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternatesDe } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "ODT Viewer Online — open .odt, .ods and .odp files, passwords too";

export const metadata: Metadata = {
  alternates: toolAlternatesDe("odt-ods-viewer", "en"),
  title: TITLE,
  description:
    "Open .odt, .ods and .odp files from LibreOffice and OpenOffice in your browser. Password-protected files work, large sheets stay fast, and nothing is uploaded.",
  openGraph: { url: "/tools/odt-ods-viewer/",
    images: ["/og/odt-ods-viewer.png"], siteName: "TestBench.tools", title: TITLE, description: "Open OpenDocument files in your browser, password-protected ones too. No upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "How do I open an .odt file without LibreOffice?",
    a: "Choose the file at the top of this page. The text appears with its headings, lists, tables and pictures. You can search it, copy from it and print it. You need no program and no account. The same goes for .ods spreadsheets and .odp slides.",
  },
  {
    q: "Is my file uploaded?",
    a: "No. The browser reads the file on your own device, and the password stays there too. The site has no upload endpoint. You can check it: open the page, switch off the internet connection, then open your file.",
  },
  {
    q: "Can it open a password-protected .odt or .ods?",
    a: "Yes, if you know the password. The page asks for it. It reads the protection that LibreOffice uses today (AES-256 with Argon2id), the one before it (AES-256) and that of old OpenOffice files (Blowfish). It cannot find out a password that you have forgotten, and files encrypted for certain people with OpenPGP keys do not open.",
  },
  {
    q: "Can I edit and save the file here?",
    a: "No. This page is for reading. It never changes your file. To edit it, use LibreOffice, which is free.",
  },
  {
    q: "Are the numbers and dates the same as in LibreOffice?",
    a: "The page shows the text that the program stored for each cell, for example 1.180,00 € or 24.12.2026. Where a file stores only the number, the page applies the format of the cell itself. Click a cell to see the stored value and the formula. Formulas are not calculated again.",
  },
  {
    q: "How large can a spreadsheet be?",
    a: "The whole file has to fit into the memory of the browser. In our test in desktop Chrome on a fast PC, a sheet with a million rows and five columns opened in about seven seconds, and scrolling stayed smooth because only the visible cells are drawn. A phone has less memory; large files were not tested on one.",
  },
  {
    q: "Why does a page look different from LibreOffice?",
    a: "The text is shown as one long page without page breaks, and fonts that your device does not have are replaced. Pictures in the formats EMF, WMF and TIFF appear as a labelled box, because browsers cannot show them. The page tells you when something is missing.",
  },
  {
    q: "What do .odt, .ods and .odp stand for?",
    a: "They belong to OpenDocument, an open standard (ISO/IEC 26300) for office files: .odt is a text, .ods a spreadsheet, .odp a presentation and .odg a drawing. LibreOffice, OpenOffice and Collabora use them by default, and Microsoft Office can save them too.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "ODT, ODS & ODP Viewer", description: metadata.description!, slug: "odt-ods-viewer", faqs: FAQS, category: "UtilitiesApplication" })} />
      <ToolShell slug="odt-ods-viewer">
        <OdfViewerTool />
        <AdSlot id="odt-ods-viewer-results" />

        <AnswerBox>
          Files ending in .odt, .ods and .odp are OpenDocument files, made with
          LibreOffice, OpenOffice or a similar program. This page opens them
          without any of these programs: choose the file, type the password if
          it has one, and read. Everything happens in your browser. The file is
          not uploaded, and it is not changed.
        </AnswerBox>
        <p className="mt-3 text-[15px]">
          <Link href="/de/tools/odt-ods-viewer/" hrefLang="de" lang="de" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
            Diese Seite auf Deutsch
          </Link>
        </p>

        <Section title="Files with a password">
          <p>
            A password in LibreOffice does not only lock a file, it encrypts it.
            Without the password there is nothing to see, for this page as for
            anyone else. With it, the page decrypts the file in your browser.
            That takes a second or two with newer files, because their
            protection is slow on purpose.
          </p>
          <p>
            Upper and lower case count, and so do umlauts and spaces. If a
            password that worked elsewhere is refused here, type it once with
            “Show password” switched on.
          </p>
        </Section>

        <Section title="Spreadsheets">
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>Search</strong> goes through all sheets at once and jumps from match to match.</li>
            <li><strong>Copy</strong> takes the selected cells with you, ready to paste into Excel or Google Sheets. Drag to select, or hold Shift and use the arrow keys.</li>
            <li>
              <strong>CSV</strong> exports one sheet, with the separator you choose. “Values as shown” writes what you see;
              “Stored values” writes the full number and dates as 2026-12-24, which is better for calculating.
            </li>
            <li><strong>Hidden</strong> rows, columns and sheets are not passed over in silence: the page says that there are some and can show them.</li>
            <li>A number that is wider than its column appears as ###, as in LibreOffice, never cut off. Click it to read it.</li>
          </ul>
        </Section>

        <AdSlot id="odt-ods-viewer-content" />

        <Section title="What it can and cannot show">
          <ParamsTable
            rows={[
              { name: "Files", value: ".odt · .ods · .odp · .odg", note: "also the templates .ott, .ots, .otp and the single-file forms .fodt, .fods, .fodp" },
              { name: "Text", value: "headings, lists, tables, pictures, notes", note: "tracked changes and comments are marked; there are no page breaks" },
              { name: "Spreadsheets", value: "values, formats, merged cells, comments", note: "colours set by a rule (conditional formatting) are not shown, and the page says so" },
              { name: "Charts", value: "bar, line, area and pie", note: "drawn simply from their numbers when the file holds no picture of them" },
              { name: "Slides", value: "text, shapes, pictures, speaker notes", note: "unusual shapes appear as rectangles; no animations" },
              { name: "Damaged files", value: "what can be read is shown", note: "with a note that something is missing" },
            ]}
          />
          <p>
            We compared this page with LibreOffice 26.2 on 548 public files, most of them
            from the open-data portals of France, Britain, Germany, Italy and
            Canada. In the spreadsheets, 12.6 million cells: 99.3 % read exactly the same and
            99.98 % have the same digits; most of the rest is a comma where the
            other has a point, because LibreOffice ran in English. In 201 texts with 466,638 words, 264
            words were missing here, most of them in passages that their authors had hidden.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["winmail-dat-opener", "mdb-viewer", "csv-waveform-plotter"]} />
      </ToolShell>
    </>
  );
}
