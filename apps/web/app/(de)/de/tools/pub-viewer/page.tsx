import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { PubViewerTool } from "@/components/tool/PubViewerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternatesDe } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "PUB-Datei öffnen ohne Publisher – online, ohne Upload";

export const metadata: Metadata = {
  alternates: toolAlternatesDe("pub-viewer", "de"),
  title: TITLE,
  description:
    "Publisher-Dateien (.pub) direkt im Browser öffnen, unter Windows, am Mac oder am Handy. Seiten ansehen, drucken oder als PDF speichern, Text kopieren, Bilder entnehmen. Die Datei wird nicht hochgeladen.",
  openGraph: { url: "/de/tools/pub-viewer/",
    images: ["/og/pub-viewer-de.png"], siteName: "TestBench.tools", locale: "de_DE", title: TITLE, description: "Publisher-Dateien im Browser öffnen, drucken oder als PDF speichern. Ohne Upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Wie öffne ich eine .pub-Datei ohne Publisher?",
    a: "Wählen Sie die Datei oben auf dieser Seite aus. Darunter erscheinen ihre Seiten im Format des Papiers. Sie brauchen weder Publisher noch Microsoft 365, kein Konto und kein anderes Programm.",
  },
  {
    q: "Wie wandle ich eine .pub-Datei in PDF um?",
    a: "Öffnen Sie sie hier und klicken Sie auf „Drucken oder als PDF speichern“. Wählen Sie im folgenden Fenster als Drucker „Als PDF speichern“. Die Seiten der PDF-Datei haben das ursprüngliche Format, der Text lässt sich durchsuchen und kopieren.",
  },
  {
    q: "Wird meine Datei hochgeladen?",
    a: "Nein. Der Browser liest die Datei auf Ihrem Gerät, und die Seite verarbeitet sie dort. Es gibt auf dieser Website keine Stelle, die Dateien annimmt. Sie können das prüfen: Seite öffnen, Internetverbindung trennen, dann die Datei öffnen.",
  },
  {
    q: "Sieht alles genau so aus wie in Publisher?",
    a: "Fast, aber nicht genau. In einer .pub-Datei steht nicht, wo die Zeilen enden, deshalb muss jedes Programm den Text neu umbrechen. Mit denselben Schriften enden die meisten Zeilen an der gleichen Stelle. Publisher trennt außerdem Wörter am Zeilenende, diese Seite nicht. Für eine Druckvorlage ist eine PDF-Datei aus Publisher selbst besser.",
  },
  {
    q: "Warum sehen manche Buchstaben anders aus?",
    a: "Die Datei nennt ihre Schriften, enthält sie aber meist nicht. Fehlt eine Schrift auf Ihrem Gerät, nimmt die Seite eine ähnliche und sagt Ihnen, welche fehlt. Wenn Sie die Schrift installieren und die Datei noch einmal öffnen, wird sie verwendet.",
  },
  {
    q: "Kann ich die Datei hier bearbeiten?",
    a: "Nein, diese Seite zeigt sie nur an. Sie können den Text kopieren, die Bilder speichern und das Dokument in einem anderen Programm neu aufbauen. LibreOffice Draw und Affinity importieren .pub-Dateien zum Bearbeiten, allerdings ebenfalls mit Verlusten.",
  },
  {
    q: "Welche Versionen von Publisher werden gelesen?",
    a: "Dateien von Publisher 2002 bis zur letzten Version. Dateien aus Publisher 97, 98 und 2000 öffnen sich auch, ein großer Teil ihrer Gestaltung fehlt aber. Publisher 95 und älter werden nicht unterstützt.",
  },
  {
    q: "Die Seite sagt, meine .pub-Datei sei ein SSH-Schlüssel. Was heißt das?",
    a: "Programme für sichere Anmeldungen verwenden dieselbe Endung für einen öffentlichen Schlüssel. Eine solche Datei ist eine Zeile Text und hat mit Publisher nichts zu tun.",
  },
  {
    q: "Wie groß darf die Datei sein?",
    a: "Bis zu 500 MB, sofern der Speicher Ihres Browsers reicht. Die größte Publikation in unseren Tests hatte 20 MB und öffnete sich auf einem schnellen PC in weniger als einer Sekunde.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "PUB-Datei öffnen", description: metadata.description!, slug: "pub-viewer", faqs: FAQS, locale: "de", category: "UtilitiesApplication" })} />
      <ToolShell slug="pub-viewer" locale="de">
        <PubViewerTool lang="de" />
        <AdSlot id="pub-viewer-de-results" />

        <AnswerBox>
          Eine .pub-Datei ist ein Dokument aus Microsoft Publisher: ein Flyer,
          ein Gemeindebrief, eine Urkunde. Nur wenige andere Programme öffnen sie.
          Diese Seite kann es: Datei auswählen, Seiten ansehen, dann drucken oder
          als PDF speichern. Alles geschieht in Ihrem Browser. Die Datei wird
          weder hochgeladen noch verändert.
        </AnswerBox>

        <Section title="Publisher gehört nicht mehr zu Microsoft 365">
          <p>
            Microsoft hat Publisher im Oktober 2026 aus Microsoft 365 entfernt.
            Word und die übrigen Office-Programme öffnen keine .pub-Dateien. Ein
            einmal gekauftes Publisher, etwa aus Office 2021, lässt sich weiterhin
            installieren und benutzen, bekommt aber keine Updates mehr. Microsoft
            beschreibt das auf seiner{" "}
            <a href="https://support.microsoft.com/en-us/publisher/microsoft-publisher-will-no-longer-be-supported-after-october-2026" hrefLang="en" rel="noopener" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
              Seite zum Ende von Publisher (englisch)
            </a>
            .
          </p>
          <p>
            <strong>Wenn Sie noch ein funktionierendes Publisher haben,</strong>{" "}
            speichern Sie Ihre Dateien zuerst dort als PDF: Datei → Speichern
            unter → PDF. Genauer kann es kein anderes Programm. Auf derselben
            Microsoft-Seite gibt es ein Skript für ganze Ordner. Ohne Publisher
            nehmen Sie diese Seite.
          </p>
        </Section>

        <Section title="So speichern Sie eine .pub-Datei als PDF">
          <ol className="list-decimal space-y-2 pl-5">
            <li>Datei oben öffnen und die Seiten durchsehen.</li>
            <li>Auf „Drucken oder als PDF speichern“ klicken.</li>
            <li>
              Ziel wählen. Chrome und Edge: „Als PDF speichern“ als Ziel. Safari
              am Mac: die PDF-Schaltfläche im Druckfenster. iPhone und iPad: die
              Vorschau der Seiten öffnen und teilen.
            </li>
            <li>Ränder und Skalierung so lassen. Die Seiten haben schon das richtige Format.</li>
          </ol>
        </Section>

        <AdSlot id="pub-viewer-de-content" />

        <Section title="Was die Seite zeigt und was nicht">
          <ul className="list-disc space-y-2 pl-5">
            <li>Text mit Schriften, Farben, Listen, Tabulatoren und Spalten, auch durch verkettete Textrahmen und um Bilder herum. Ohne Silbentrennung.</li>
            <li>Bilder (PNG, JPEG, GIF, BMP, TIFF), zugeschnitten und gedreht wie in der Datei. ClipArt (WMF, EMF) wird als Zeichnung wiedergegeben und bleibt scharf.</li>
            <li>Tabellen mit Linien und Füllungen, die Formen von Office mit Farbverläufen, Mustern und einfachen Schatten.</li>
            <li>WordArt, auch gebogen und senkrecht. Die Buchstaben werden einzeln gesetzt, die Rundung stimmt daher nur ungefähr. 3D-Effekte fehlen.</li>
            <li>Schriften, die in der Datei stecken, werden nicht verwendet, sondern die Ihres Geräts.</li>
            <li>Von beschädigten Dateien wird gezeigt, was lesbar ist, mit einem Hinweis, dass etwas fehlt.</li>
          </ul>
          <p>
            Getestet haben wir mit 83 .pub-Dateien aus öffentlichen Quellen,
            darunter die Testdateien von LibreOffice und Apache POI. Zu 11 davon
            gibt es eine PDF-Datei, die aus Publisher gedruckt wurde; mit ihr
            haben wir die Lage der Wörter verglichen.
          </p>
          <p>
            Der Teil, der die Datei liest, beruht auf libmspub, der Bibliothek
            hinter dem Import von LibreOffice, unter der Mozilla Public License
            2.0. Der Quelltext liegt im{" "}
            <a href="https://github.com/Kim-Hakseong/testbench-tools/tree/main/packages/engine/src" hrefLang="en" rel="noopener" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
              Repository dieser Website
            </a>{" "}
            in den Dateien, die mit „pub“ beginnen. Diese Seite steht in keiner
            Verbindung zu Microsoft oder LibreOffice.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["winmail-dat-opener", "mdb-viewer", "hex-file-viewer"]} locale="de" />
      </ToolShell>
    </>
  );
}
