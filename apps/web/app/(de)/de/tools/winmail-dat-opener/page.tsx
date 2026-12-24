import type { Metadata } from "next";
import { AnswerBox, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { AdSlot } from "@/components/AdSlot";
import { AppCard } from "@/components/tool/AppCard";
import { MailOpenerTool } from "@/components/tool/MailOpenerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternatesDe } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

// One of the tool pages that exist in German.

const TITLE = "winmail.dat öffnen – online, kostenlos, ohne Upload";

export const metadata: Metadata = {
  alternates: toolAlternatesDe("winmail-dat-opener", "de"),
  title: TITLE,
  description:
    "winmail.dat direkt im Browser öffnen und die Anhänge daraus speichern. Die Datei wird nicht hochgeladen. Öffnet auch Outlook-Dateien (.msg) und .eml mit Text, Bildern und angehängten Mails.",
  openGraph: { url: "/de/tools/winmail-dat-opener/",
    images: ["/og/winmail-dat-opener-de.png"], siteName: "TestBench.tools", locale: "de_DE", title: TITLE, description: "winmail.dat, .msg und .eml im Browser öffnen und Anhänge speichern. Ohne Upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Wie öffne ich eine winmail.dat?",
    a: "Speichern Sie den Anhang winmail.dat aus der Mail auf Ihrem Gerät und wählen Sie ihn oben auf dieser Seite aus. Die enthaltenen Dateien erscheinen als Liste, jede mit einer Schaltfläche zum Speichern. Sie brauchen weder Outlook noch ein Konto oder ein anderes Programm.",
  },
  {
    q: "Wird meine Datei hochgeladen?",
    a: "Nein. Der Browser liest die Datei auf Ihrem Gerät, und die Seite verarbeitet sie dort. Es gibt auf dieser Website keine Stelle, die Dateien annimmt. Sie können das prüfen: Seite öffnen, Internetverbindung trennen, dann die Datei öffnen.",
  },
  {
    q: "Ist winmail.dat ein Virus?",
    a: "Für sich genommen nicht. Es ist ein Paket, das Outlook erzeugt. Wie jede Mail kann es aber eine schädliche Datei enthalten. Behandeln Sie den Inhalt daher wie jeden anderen Anhang: nur öffnen, wenn Sie den Absender kennen und die Datei erwarten. Dateien, die ein Programm starten können, sind hier gekennzeichnet.",
  },
  {
    q: "Der Anhang heißt ATT00001.dat. Geht das auch?",
    a: "Oft ja. Manche Mailprogramme geben demselben Paket einen anderen Namen. Diese Seite richtet sich nach dem Inhalt der Datei, nicht nach ihrem Namen.",
  },
  {
    q: "Warum meldet die Seite, dass meine .dat-Datei keine winmail.dat ist?",
    a: "Die Endung .dat bedeutet nur „Daten“. Spiele, Videorekorder und viele andere Programme verwenden sie für eigene Dateien. Diese lassen sich hier nicht öffnen.",
  },
  {
    q: "Kann ich auch .msg- und .eml-Dateien ohne Outlook öffnen?",
    a: "Ja, ebenso signierte Mails (.p7m). Mails, die an einer Mail hängen, öffnen Sie aus der Liste, bis zu 16 Ebenen tief. Ganze Postfächer wie .pst, .ost oder .mbox werden nicht unterstützt.",
  },
  {
    q: "Wie groß darf die Datei sein?",
    a: "Es gibt keine feste Grenze; die Datei muss vollständig in den Speicher des Browsers passen. In unserem Test mit Chrome auf einem schnellen PC öffnete sich eine .eml-Datei mit 500 MB in etwa drei Sekunden. Sehr große Dateien wurden auf dem Handy nicht getestet.",
  },
  {
    q: "Öffnet die Seite verschlüsselte Mails?",
    a: "Nein. Eine mit S/MIME verschlüsselte Mail lässt sich nur mit dem Schlüssel des Empfängers öffnen, und diese Seite fragt nie nach einem Schlüssel. Signierte Mails öffnen sich. Angezeigt wird der Name aus dem Zertifikat; die Signatur selbst wird nicht geprüft.",
  },
  {
    q: "Warum fehlen Bilder?",
    a: "Bilder, die eine Mail aus dem Internet nachlädt, bleiben absichtlich weg: Durch das Laden erfährt der Absender, dass die Mail geöffnet wurde. Bilder, die in der Datei selbst stecken, werden angezeigt.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "winmail.dat öffnen", description: metadata.description!, slug: "winmail-dat-opener", faqs: FAQS, locale: "de", category: "UtilitiesApplication" })} />
      <ToolShell slug="winmail-dat-opener" locale="de">
        <MailOpenerTool lang="de" />
        <AppCard slug="winmail-dat-opener" locale="de" />
        <AdSlot id="winmail-dat-opener-de-results" />

        <AnswerBox>
          Eine winmail.dat ist ein Paket, in das Microsoft Outlook eine Mail und
          ihre Anhänge verpackt. Andere Mailprogramme können es oft nicht
          auspacken. Diese Seite kann es: Datei auswählen, Nachricht lesen, jede
          enthaltene Datei speichern. Alles geschieht in Ihrem Browser. Die Datei
          wird weder hochgeladen noch verändert.
        </AnswerBox>

        <Section title="Warum Sie eine winmail.dat bekommen haben">
          <p>
            Outlook kann Mails in drei Formaten senden: HTML, Nur-Text und
            Rich-Text. Bei Rich-Text verpackt es Formatierung, Bilder und
            angehängte Dateien in einem eigenen Format namens TNEF. Kommt die
            Mail bei einem Programm an, das TNEF nicht kennt, sehen Sie nur den
            reinen Text und einen Anhang namens winmail.dat.
          </p>
          <p>
            Der Absender merkt davon meist nichts. Bei Empfängern mit Outlook
            sieht dieselbe Mail normal aus.
          </p>
        </Section>

        <Section id="sender" title="So stellt der Absender es ab">
          <p>Schicken Sie diese Hinweise an die Person, deren Mails als winmail.dat ankommen:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Für alle Mails, klassisches Outlook:</strong> Datei →
              Optionen → E-Mail. Unter „Nachrichten verfassen“ das Format HTML
              wählen. Weiter unten, unter „Nachrichtenformat“, für
              Rich-Text-Nachrichten an Internetempfänger „In HTML-Format
              konvertieren“ einstellen.
            </li>
            <li>
              <strong>Für eine einzelne Mail:</strong> im Nachrichtenfenster auf
              der Registerkarte „Text formatieren“ HTML wählen und die Mail noch
              einmal senden.
            </li>
            <li>
              <strong>Nur eine Person bekommt winmail.dat:</strong> Outlook merkt
              sich mitunter für eine Adresse ein eigenes Format. Den Kontakt und
              den Vorschlag beim Eintippen der Adresse löschen und die Adresse neu
              eingeben.
            </li>
            <li>
              <strong>Ganze Firma mit Microsoft 365 oder Exchange:</strong> Die
              Administration kann TNEF für Mails nach außen abschalten: Exchange
              Admin Center → E-Mail-Fluss → Remotedomänen → Standard →
              Rich-Text-Format verwenden → Nie.
            </li>
          </ul>
          <p>
            Besprechungsanfragen, Abstimmungsschaltflächen und Aufgaben brauchen
            TNEF und können deshalb weiterhin als winmail.dat ankommen. Laut
            Microsoft enthält eine winmail.dat außerdem den Anmeldenamen des
            Absenders und den Pfad seiner Outlook-Datendatei, ein Grund mehr, sie
            abzustellen. Einzelheiten stehen im{" "}
            <a href="https://learn.microsoft.com/en-us/troubleshoot/outlook/message-body/how-tnef-affects-email-messages" hrefLang="en" rel="noopener" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
              Microsoft-Artikel zu Nachrichtenformaten (englisch)
            </a>
            .
          </p>
        </Section>

        <AdSlot id="winmail-dat-opener-de-content" />

        <Section title=".msg und .eml ohne Outlook öffnen">
          <p>
            Eine .msg ist eine einzelne Nachricht, die aus Outlook gespeichert
            wurde, etwa durch Ziehen in einen Ordner. Eine .eml ist eine Nachricht
            in dem Format, in dem Mails verschickt werden, gespeichert zum
            Beispiel aus Thunderbird, Apple Mail oder Gmail. Diese Seite zeigt von
            beiden Absender, Empfänger, Datum, Text, Bilder und Anhänge, dazu die
            Kopfzeilen, sofern die Datei sie enthält.
          </p>
          <p>
            Der Text erscheint so, wie ihn der Absender formatiert hat, aber ohne
            Skripte, Formulare und Inhalte aus dem Internet. Wollte der Absender
            Bilder von einem Server nachladen, nennt die Seite Anzahl und
            Herkunft.
          </p>
        </Section>

        <Section title="Was die Seite lesen kann und was nicht">
          <ul className="list-disc space-y-2 pl-5">
            <li>Umlaute und andere Schriften: Unicode und ältere Zeichensätze, darunter west- und mitteleuropäische, kyrillische, griechische, hebräische, arabische, japanische, koreanische und chinesische.</li>
            <li>Rich-Text erscheint als reiner Text ohne Schriftarten und Farben, außer Outlook hat den Text auch als HTML gespeichert.</li>
            <li>Bei Kalendereinträgen sehen Sie Text und Dateien, nicht aber Zeit und Ort.</li>
            <li>In die Mail eingebettete Office-Objekte werden genannt, aber nicht herausgelöst.</li>
            <li>Von beschädigten Dateien wird gezeigt, was lesbar ist, mit einem Hinweis, dass etwas fehlt.</li>
          </ul>
          <p>
            Wir haben das Ergebnis an rund 1.000 Mail-Dateien, die meisten aus
            öffentlichen Testsammlungen, mit unserer eigenen App und mit
            unabhängigen Open-Source-Programmen verglichen: 53 winmail.dat,
            168 .msg, der Rest .eml.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["mdb-viewer", "hex-file-viewer", "csv-waveform-plotter"]} locale="de" />
      </ToolShell>
    </>
  );
}
