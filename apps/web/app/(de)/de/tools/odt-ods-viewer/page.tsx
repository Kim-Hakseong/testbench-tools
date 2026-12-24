import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { OdfViewerTool } from "@/components/tool/OdfViewerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternatesDe } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "ODT-Datei öffnen online: .odt, .ods, .odp ohne Programm, auch mit Passwort";

export const metadata: Metadata = {
  alternates: toolAlternatesDe("odt-ods-viewer", "de"),
  title: TITLE,
  description:
    "ODT-, ODS- und ODP-Dateien aus LibreOffice und OpenOffice im Browser öffnen. Auch passwortgeschützte Dateien und große Tabellen. Nichts wird hochgeladen.",
  openGraph: { url: "/de/tools/odt-ods-viewer/",
    images: ["/og/odt-ods-viewer-de.png"], siteName: "TestBench.tools", title: TITLE, description: "OpenDocument-Dateien im Browser öffnen, auch mit Passwort. Ohne Upload.", type: "website", locale: "de_DE" },
};

const FAQS: FaqItem[] = [
  {
    q: "Wie öffne ich eine ODT-Datei ohne LibreOffice?",
    a: "Wählen Sie die Datei oben auf dieser Seite aus. Der Text erscheint mit Überschriften, Listen, Tabellen und Bildern. Sie können darin suchen, daraus kopieren und ihn drucken. Dafür brauchen Sie weder ein Programm noch ein Konto. Dasselbe gilt für Tabellen (.ods) und Präsentationen (.odp).",
  },
  {
    q: "Wird meine Datei hochgeladen?",
    a: "Nein. Der Browser liest die Datei auf Ihrem eigenen Gerät, und auch das Passwort bleibt dort. Die Website hat gar keine Stelle, an die etwas hochgeladen werden könnte. Das lässt sich prüfen: Seite öffnen, Internetverbindung trennen, dann die Datei öffnen.",
  },
  {
    q: "Lassen sich ODT- und ODS-Dateien mit Passwort öffnen?",
    a: "Ja, wenn Sie das Passwort kennen. Die Seite fragt danach. Sie liest den heutigen Schutz von LibreOffice (AES-256 mit Argon2id), den davor (AES-256) und den alter OpenOffice-Dateien (Blowfish). Ein vergessenes Passwort kann sie nicht herausfinden. Dateien, die mit OpenPGP-Schlüsseln für bestimmte Personen verschlüsselt sind, öffnet sie nicht.",
  },
  {
    q: "Kann ich die Datei hier bearbeiten und speichern?",
    a: "Nein. Diese Seite ist zum Lesen da und verändert Ihre Datei nie. Zum Bearbeiten eignet sich das kostenlose LibreOffice.",
  },
  {
    q: "Stimmen Zahlen und Datumsangaben mit LibreOffice überein?",
    a: "Die Seite zeigt den Text, den das Programm zu jeder Zelle gespeichert hat, etwa 1.180,00 € oder 24.12.2026. Enthält die Datei nur die Zahl, wendet die Seite das Format der Zelle selbst an. Ein Klick auf eine Zelle zeigt den gespeicherten Wert und die Formel. Formeln werden nicht neu berechnet.",
  },
  {
    q: "Wie groß darf eine Tabelle sein?",
    a: "Die ganze Datei muss in den Arbeitsspeicher des Browsers passen. In unserem Test mit Chrome auf einem schnellen PC öffnete sich eine Tabelle mit einer Million Zeilen und fünf Spalten in rund sieben Sekunden. Sie ließ sich flüssig durchblättern, weil nur die sichtbaren Zellen gezeichnet werden. Ein Smartphone hat weniger Speicher; große Dateien haben wir dort nicht getestet.",
  },
  {
    q: "Warum sieht das Dokument etwas anders aus als in LibreOffice?",
    a: "Der Text erscheint als eine lange Seite ohne Seitenumbrüche, und Schriften, die auf Ihrem Gerät fehlen, werden ersetzt. Bilder in den Formaten EMF, WMF und TIFF kann ein Browser nicht zeigen; an ihrer Stelle steht ein beschrifteter Kasten. Fehlt etwas, sagt die Seite es Ihnen.",
  },
  {
    q: "Eine Behörde hat mir eine ODT- oder ODS-Datei geschickt. Warum?",
    a: "OpenDocument ist ein offener Standard (ISO/IEC 26300), den kein einzelner Hersteller kontrolliert. Nach einem Beschluss des IT-Planungsrats unterstützen die Länderverwaltungen das Format ab dem 1. Januar 2027 schrittweise. Solche Dateien dürften also häufiger werden.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "ODT-, ODS- und ODP-Viewer", description: metadata.description!, slug: "odt-ods-viewer", faqs: FAQS, locale: "de", category: "UtilitiesApplication" })} />
      <ToolShell slug="odt-ods-viewer" locale="de">
        <OdfViewerTool lang="de" />
        <AdSlot id="odt-ods-viewer-de-results" />

        <AnswerBox>
          Dateien mit den Endungen .odt, .ods und .odp sind OpenDocument-Dateien
          aus LibreOffice, OpenOffice oder einem ähnlichen Programm. Diese Seite
          öffnet sie ohne eines dieser Programme: Datei auswählen, gegebenenfalls
          das Passwort eingeben, lesen. Alles geschieht in Ihrem Browser. Die
          Datei wird weder hochgeladen noch verändert.
        </AnswerBox>

        <Section title="Dateien mit Passwort">
          <p>
            Ein Passwort sperrt eine Datei in LibreOffice nicht nur, es
            verschlüsselt sie. Ohne Passwort gibt es nichts zu sehen, weder für
            diese Seite noch für andere. Mit Passwort entschlüsselt die Seite die
            Datei in Ihrem Browser. Bei neueren Dateien dauert das ein bis zwei
            Sekunden, denn ihr Schutz ist mit Absicht langsam.
          </p>
          <p>
            Groß- und Kleinschreibung zählt, ebenso Umlaute und Leerzeichen. Wird
            ein Passwort abgelehnt, das anderswo funktioniert, tippen Sie es
            einmal mit eingeschaltetem „Passwort anzeigen“ ein.
          </p>
        </Section>

        <Section title="Tabellen (.ods)">
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>Suchen:</strong> durchsucht alle Tabellenblätter auf einmal und springt von Treffer zu Treffer.</li>
            <li><strong>Kopieren:</strong> übernimmt die markierten Zellen, fertig zum Einfügen in Excel oder Google Tabellen. Markieren Sie mit der Maus oder mit Umschalt- und Pfeiltasten.</li>
            <li>
              <strong>CSV:</strong> exportiert ein Blatt mit dem Trennzeichen Ihrer Wahl. „Werte wie angezeigt“ schreibt, was Sie
              sehen; „Gespeicherte Werte“ schreibt die volle Zahl und Datumsangaben als 2026-12-24, was sich zum Weiterrechnen besser eignet.
            </li>
            <li><strong>Ausgeblendetes:</strong> Gibt es ausgeblendete Zeilen, Spalten oder Blätter, sagt die Seite es und kann sie zeigen.</li>
            <li>Eine Zahl, die breiter ist als ihre Spalte, erscheint wie in LibreOffice als ### und nie abgeschnitten. Ein Klick zeigt sie ganz.</li>
          </ul>
        </Section>

        <AdSlot id="odt-ods-viewer-de-content" />

        <Section title="OpenDocument in deutschen Behörden">
          <p>
            Der IT-Planungsrat hat beschlossen, dass die Länderverwaltungen das
            Open Document Format ab dem 1. Januar 2027 schrittweise unterstützen
            (Beschluss B-2025/44-IT, nachzulesen im{" "}
            <a href="https://www.it-planungsrat.de/fileadmin/it-planungsrat/der-it-planungsrat/protokolle/48_IT_TOP_00_Protokoll.pdf" rel="noopener" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
              Protokoll der 48. Sitzung
            </a>
            ). Wer dann einen Bescheid als .odt oder eine Aufstellung als .ods
            bekommt, kann sie hier lesen, ohne etwas zu installieren und ohne
            persönliche Daten an einen fremden Server zu schicken.
          </p>
        </Section>

        <Section title="Was die Seite zeigen kann und was nicht">
          <ul className="list-disc space-y-2 pl-5">
            <li>Dateien: .odt, .ods, .odp und .odg, dazu die Vorlagen .ott, .ots, .otp und die Einzeldatei-Formen .fodt, .fods, .fodp.</li>
            <li>Text: Überschriften, Listen, Tabellen, Bilder und Fußnoten. Nachverfolgte Änderungen und Kommentare sind markiert. Seitenumbrüche gibt es nicht.</li>
            <li>Tabellen: Werte, Formate, verbundene Zellen und Kommentare. Farben, die eine Regel setzt (bedingte Formatierung), fehlen, und die Seite weist darauf hin.</li>
            <li>Diagramme: Balken, Linien, Flächen und Kreise, einfach aus ihren Zahlen gezeichnet, wenn die Datei kein Bild davon enthält.</li>
            <li>Präsentationen: Text, Formen, Bilder und Notizen. Ungewöhnliche Formen erscheinen als Rechtecke, Animationen gibt es nicht.</li>
            <li>Von beschädigten Dateien wird gezeigt, was lesbar ist, mit einem Hinweis, dass etwas fehlt.</li>
          </ul>
          <p>
            Wir haben die Seite an 551 öffentlichen Dateien mit LibreOffice 26.2 verglichen,
            die meisten aus den Open-Data-Portalen Frankreichs, Großbritanniens, Deutschlands,
            Italiens und Kanadas. Von 12,6 Millionen Zellen sind 99,3 % genau gleich, und 99,98 % haben
            dieselben Ziffern; meist steht nur ein Komma, wo das englisch eingestellte LibreOffice
            einen Punkt setzt. In 201 Texten mit 466.638 Wörtern fehlten hier 264 Wörter, die meisten
            an Stellen, die ihre Verfasser verborgen hatten.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["winmail-dat-opener", "mdb-viewer", "csv-waveform-plotter"]} locale="de" />
      </ToolShell>
    </>
  );
}
