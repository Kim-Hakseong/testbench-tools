import type { Metadata } from "next";
import Link from "next/link";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { PubViewerTool } from "@/components/tool/PubViewerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternatesDe } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "PUB File Viewer — open .pub files without Publisher, no upload";

export const metadata: Metadata = {
  alternates: toolAlternatesDe("pub-viewer", "en"),
  title: TITLE,
  description:
    "Open a Microsoft Publisher .pub file in your browser, on Windows, Mac or a phone. See the pages, print them or save them as PDF, copy the text, take out the pictures. The file is not uploaded.",
  openGraph: { url: "/tools/pub-viewer/",
    images: ["/og/pub-viewer.png"], siteName: "TestBench.tools", title: TITLE, description: "Open Microsoft Publisher files in your browser, print them or save them as PDF. No upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "How do I open a .pub file without Publisher?",
    a: "Choose the file at the top of this page. Its pages appear below, in the size they have on paper. You need no Publisher, no Microsoft 365, no account and no other program.",
  },
  {
    q: "How do I turn a .pub file into a PDF?",
    a: "Open it here and press “Print or save as PDF”. In the window that opens, choose “Save as PDF” as the printer. The PDF has pages of the original size, and its text can be searched and copied.",
  },
  {
    q: "Is my file uploaded?",
    a: "No. The browser reads the file on your own device, and the page works on it there. The site has no upload endpoint. You can check it: open the page, switch off the internet connection, then open your file.",
  },
  {
    q: "Will it look exactly as in Publisher?",
    a: "Close, but not exactly. A .pub file does not store where its lines end, so every program has to break the text again. With the same fonts most lines end where Publisher ended them. Publisher also hyphenates words at the end of a line; this page does not. For a printer's proof, use a PDF made by Publisher itself.",
  },
  {
    q: "Why do some letters look different?",
    a: "The file names its fonts but usually does not contain them. If a font is not on your device, the page takes a similar one and tells you which fonts are missing. If you install a missing font and open the file again, it is used.",
  },
  {
    q: "Can I edit the file here?",
    a: "No, this page only shows it. You can copy the text and save the pictures, and build the document again in another program. LibreOffice Draw and Affinity can import .pub files for editing, with losses of their own.",
  },
  {
    q: "Which versions of Publisher does it read?",
    a: "Files from Publisher 2002 to the last version. Files from Publisher 97, 98 and 2000 open too, but much of their layout is missing. Publisher 95 and older are not supported.",
  },
  {
    q: "It says that my .pub file is an SSH key. What is that?",
    a: "Programs for secure logins use the same ending for a public key. Such a file is one line of text and has nothing to do with Publisher.",
  },
  {
    q: "How large can the file be?",
    a: "Up to 500 MB, if the memory of your browser allows it. The largest publication in our tests had 20 MB and opened in under a second on a fast PC.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "PUB File Viewer", description: metadata.description!, slug: "pub-viewer", faqs: FAQS, category: "UtilitiesApplication" })} />
      <ToolShell slug="pub-viewer">
        <PubViewerTool />
        <AdSlot id="pub-viewer-results" />

        <AnswerBox>
          A .pub file is a document from Microsoft Publisher: a flyer, a
          newsletter, a certificate. Few other programs open one. This
          page does: choose the file, look at its pages, then print them or save
          them as a PDF. Everything happens in your browser. The file is not
          uploaded, and it is not changed.
        </AnswerBox>
        <p className="mt-3 text-[15px]">
          <Link href="/de/tools/pub-viewer/" hrefLang="de" lang="de" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
            Diese Seite auf Deutsch
          </Link>
        </p>

        <Section title="Publisher is gone from Microsoft 365">
          <p>
            Microsoft took Publisher out of Microsoft 365 in October 2026. Word
            and the other Office programs do not open .pub files. A copy of
            Publisher that was bought once, such as the one in Office 2021, can
            still be installed and used, but gets no more updates. Microsoft
            describes this on its{" "}
            <a href="https://support.microsoft.com/en-us/publisher/microsoft-publisher-will-no-longer-be-supported-after-october-2026" rel="noopener" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
              page about the end of Publisher
            </a>
            .
          </p>
          <p>
            <strong>If you still have a working Publisher,</strong> save your
            files as PDF there first: File → Save As → PDF. No other program does
            it as exactly. The same Microsoft page has a script for whole folders.
            Without Publisher, use this page.
          </p>
        </Section>

        <Section title="How to save a .pub file as PDF">
          <ol className="list-decimal space-y-2 pl-5">
            <li>Open the file above and look through the pages.</li>
            <li>Press “Print or save as PDF”.</li>
            <li>
              Choose the target. Chrome and Edge: “Save as PDF” as the
              destination. Safari on a Mac: the PDF button in the print window.
              iPhone and iPad: open the preview of the pages and share it.
            </li>
            <li>Leave margins and scale as they are. The pages already have the right size.</li>
          </ol>
        </Section>

        <AdSlot id="pub-viewer-content" />

        <Section title="What it shows and what it cannot">
          <ParamsTable
            rows={[
              { name: "Text", value: "fonts, colours, lists, tabs, columns", note: "also through linked text frames and around pictures; no hyphenation" },
              { name: "Pictures", value: "PNG · JPEG · GIF · BMP · TIFF", note: "cropped and turned as in the file" },
              { name: "Clip art", value: "WMF · EMF", note: "drawn as lines and areas, so it stays sharp" },
              { name: "Tables", value: "lines and fills", note: "patterns as borders are left out" },
              { name: "WordArt", value: "stretched, bent and vertical", note: "bent letters are placed one by one, so the curve is approximate; no 3-D" },
              { name: "Shapes", value: "the drawing shapes of Office", note: "with colours, gradients, patterns and simple shadows" },
              { name: "Fonts inside the file", value: "not used", note: "the page takes the fonts of your device" },
              { name: "Damaged files", value: "what can be read is shown", note: "with a note that something is missing" },
            ]}
          />
          <p>
            We tested it on 83 .pub files from public sources, among them the
            test files of LibreOffice and Apache POI. For 11 of them there is a
            PDF printed from Publisher itself, and we compared the place of the
            words with it.
          </p>
          <p>
            The part that reads the file is based on libmspub, the library behind
            the import of LibreOffice, under the Mozilla Public License 2.0. Its
            source is in the{" "}
            <a href="https://github.com/Kim-Hakseong/testbench-tools/tree/main/packages/engine/src" rel="noopener" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
              repository of this site
            </a>
            , in the files that begin with “pub”. This page is not affiliated with
            Microsoft or LibreOffice.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["winmail-dat-opener", "mdb-viewer", "hex-file-viewer"]} />
      </ToolShell>
    </>
  );
}
