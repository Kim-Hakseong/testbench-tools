import type { Metadata } from "next";
import Link from "next/link";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { AppCard } from "@/components/tool/AppCard";
import { MailOpenerTool } from "@/components/tool/MailOpenerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternatesDe } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "Winmail.dat Opener — open winmail.dat online, no upload";

export const metadata: Metadata = {
  alternates: toolAlternatesDe("winmail-dat-opener", "en"),
  title: TITLE,
  description:
    "Open winmail.dat in your browser and save the attachments inside. The file is not uploaded. Also opens Outlook .msg and .eml files, with the text, pictures and attached mails.",
  openGraph: { url: "/tools/winmail-dat-opener/",
    images: ["/og/winmail-dat-opener.png"], siteName: "TestBench.tools", title: TITLE, description: "Open winmail.dat, .msg and .eml files in your browser and save the attachments. No upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "How do I open a winmail.dat file?",
    a: "Save the attachment winmail.dat from the mail to your computer or phone, then choose it at the top of this page. The files inside appear in a list, each with a Save button. You need no Outlook, no account and no other program.",
  },
  {
    q: "Is my file uploaded?",
    a: "No. The browser reads the file on your own device, and the page works on it there. The site has no upload endpoint. You can check it: open the page, switch off the internet connection, then open your file.",
  },
  {
    q: "Is winmail.dat a virus?",
    a: "Not by itself. It is a package that Outlook makes. But like any mail it can carry a harmful file, so treat what comes out of it like any other attachment: open it only if you know the sender and expected it. This page marks files that can start a program.",
  },
  {
    q: "The file is called ATT00001.dat or noname. Can I open it?",
    a: "Often yes. Some mail programs give the same package another name. This page looks at what is in the file, not at its name.",
  },
  {
    q: "Why does this page say that my .dat file is not a winmail.dat?",
    a: "The ending .dat only means “data”. Games, video recorders and many other programs use it for files of their own, and those cannot be opened here.",
  },
  {
    q: "Which other files does it open?",
    a: "Outlook messages (.msg), internet mail (.eml) and signed mail (.p7m). Mails attached to a mail can be opened from the list, up to 16 levels deep. Mailboxes such as .pst, .ost or .mbox are not supported.",
  },
  {
    q: "How large can the file be?",
    a: "There is no fixed limit; the whole file has to fit into the memory of the browser. In our test in desktop Chrome on a fast PC, a .eml file of 500 MB opened in about three seconds. Very large files were not tested on a phone.",
  },
  {
    q: "Can it open encrypted mail?",
    a: "No. A mail encrypted with S/MIME can only be opened with the key of the person it was sent to, and this page never asks for a key. Signed mail opens. The page shows the name in the certificate, but it does not check the signature.",
  },
  {
    q: "Why are some pictures missing?",
    a: "Pictures that a mail loads from the internet are left out on purpose, because loading them tells the sender that the mail was opened. Pictures that are inside the file are shown.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "Winmail.dat Opener", description: metadata.description!, slug: "winmail-dat-opener", faqs: FAQS, category: "UtilitiesApplication" })} />
      <ToolShell slug="winmail-dat-opener">
        <MailOpenerTool />
        <AppCard slug="winmail-dat-opener" />
        <AdSlot id="winmail-dat-opener-results" />

        <AnswerBox>
          A winmail.dat is a package that Microsoft Outlook puts around a mail
          and its attachments. Other mail programs often cannot unpack it. This
          page does: choose the file, and you can read the message and save each
          file inside. Everything happens in your browser. The file is not
          uploaded, and it is not changed.
        </AnswerBox>
        <p className="mt-3 text-[15px]">
          <Link href="/de/tools/winmail-dat-opener/" hrefLang="de" lang="de" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
            Diese Seite auf Deutsch
          </Link>
        </p>

        <Section title="Why you got a winmail.dat">
          <p>
            Outlook can send a mail in three formats: HTML, plain text and Rich
            Text. For Rich Text it packs the formatting, the pictures and the
            attached files into one part in a format of its own, called TNEF. If
            the mail then reaches a program that does not know TNEF, all you see
            is the plain text and an attachment named winmail.dat.
          </p>
          <p>
            The sender usually has no idea. For someone with Outlook the same
            mail looks normal.
          </p>
        </Section>

        <Section id="sender" title="How the sender can stop it">
          <p>Send these lines to the person whose mails arrive as winmail.dat:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>All mails, classic Outlook:</strong> File → Options → Mail.
              Set “Compose messages in this format” to HTML. Further down, under
              “Message format”, set what happens to Rich Text messages sent to
              the internet to “Convert to HTML format”.
            </li>
            <li>
              <strong>One mail:</strong> in the message window, open the Format
              Text tab and choose HTML, then send it again.
            </li>
            <li>
              <strong>Only one person gets winmail.dat:</strong> Outlook may keep
              a format of its own for that address. Delete the contact and the
              suggestion that appears while typing the address, then enter it
              again.
            </li>
            <li>
              <strong>A whole company with Microsoft 365 or Exchange:</strong> the
              administrator can turn TNEF off for mail to the outside: Exchange
              admin center → Mail flow → Remote domains → Default → Rich-text
              format → Never.
            </li>
          </ul>
          <p>
            Meeting requests, voting buttons and tasks need TNEF, so they can
            still arrive as winmail.dat. Microsoft also points out that a
            winmail.dat contains the sender&apos;s sign-in name and the path of
            their Outlook data file, which is one more reason to turn it off. The
            details are in{" "}
            <a href="https://learn.microsoft.com/en-us/troubleshoot/outlook/message-body/how-tnef-affects-email-messages" rel="noopener" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
              Microsoft&apos;s article on message formats
            </a>
            .
          </p>
        </Section>

        <AdSlot id="winmail-dat-opener-content" />

        <Section title="Opening .msg and .eml files">
          <p>
            A .msg is a single message saved from Outlook, for example by
            dragging it to a folder. An .eml is a message in the format in which
            mail travels, saved from Thunderbird, Apple Mail, Gmail and others.
            This page shows sender, recipients, date, text, pictures and
            attachments of both, and the header lines when the file has them.
          </p>
          <p>
            The text is shown as the sender formatted it, but without scripts,
            forms or anything from the internet. Where the sender would have
            loaded pictures from a server, the page tells you how many and from
            where.
          </p>
        </Section>

        <Section title="What it can and cannot read">
          <ParamsTable
            rows={[
              { name: "Files", value: "winmail.dat · .msg · .eml · .p7m", note: "recognised by content, not by name" },
              { name: "Letters", value: "Unicode and older sets", note: "among them Western and Central European, Cyrillic, Greek, Hebrew, Arabic, Thai, Japanese, Korean, Chinese" },
              { name: "Rich Text", value: "shown as plain text", note: "fonts and colours are lost, unless Outlook stored the text as HTML too" },
              { name: "Calendar items", value: "text and files", note: "time and place are not shown" },
              { name: "Embedded Office objects", value: "not extracted", note: "named in a note" },
              { name: "Damaged files", value: "what can be read is shown", note: "with a note that something is missing" },
            ]}
          />
          <p>
            The reader was compared with the one in our own app and with
            independent open-source readers, on about 1,000 mail files, most of them
            from public test collections: 53 winmail.dat, 168 .msg and the rest
            .eml.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["mdb-viewer", "hex-file-viewer", "csv-waveform-plotter"]} />
      </ToolShell>
    </>
  );
}
