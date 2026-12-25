import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { HexCompareTool } from "@/components/tool/HexCompareTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "Hex-Dateien vergleichen – Intel HEX, S19 und BIN";

export const metadata: Metadata = {
  alternates: toolAlternates("hex-file-compare", "de"),
  title: TITLE,
  description:
    "Zwei Hex-Dateien online vergleichen: Intel HEX, S19 oder BIN in jeder Kombination, nach Adressen statt Zeile für Zeile. Zeigt geänderte, neue und fehlende Bytes. Ohne Upload.",
  openGraph: {
    url: "/de/tools/hex-file-compare/", images: ["/og/hex-file-compare-de.png"], siteName: "TestBench.tools", locale: "de_DE", title: TITLE, type: "website",
    description: "Zwei Firmware-Dateien nach Adressen vergleichen, in Intel HEX, S19 oder BIN. Ohne Upload.",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "Wie vergleiche ich zwei Hex-Dateien?",
    a: "Öffnen Sie auf jeder Seite eine Datei oder ziehen Sie beide zusammen auf eine Seite. Die Liste nennt jeden Adressbereich mit verschiedenen Bytes. Ein Klick auf eine Zeile zeigt die Bytes beider Dateien untereinander.",
  },
  {
    q: "Kann ich HEX mit BIN oder S19 vergleichen?",
    a: "Ja, in jeder Kombination. Für eine BIN-Datei können Sie die Startadresse eintragen, beim STM32 zum Beispiel 08000000.",
  },
  {
    q: "Warum unterscheiden sich zwei Builds aus demselben Quellcode?",
    a: "Meist wegen Datum, Versionstext oder Build-ID. Das sind kurze Bereiche an festen Adressen. Beginnt der Unterschied an einer Stelle und reicht bis zum Ende, ist dort Code gewachsen oder geschrumpft, und alles dahinter hat sich verschoben.",
  },
  {
    q: "Lassen sich auch beliebige Binärdateien vergleichen?",
    a: "Ja. Alles, was weder Intel HEX noch S-Record ist, wird Byte für Byte ab dem Anfang verglichen.",
  },
  {
    q: "Wird meine Firmware hochgeladen?",
    a: "Nein. Beide Dateien liest Ihr Browser auf Ihrem Rechner. Sie können vorher die Netzwerkverbindung trennen.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "Hex-Dateien vergleichen", description: metadata.description!, slug: "hex-file-compare", faqs: FAQS, locale: "de" })} />
      <ToolShell slug="hex-file-compare" locale="de">
        <HexCompareTool />
        <AdSlot id="de-hex-file-compare-results" />

        <AnswerBox>
          Dieses Tool vergleicht zwei Firmware-Dateien Adresse für Adresse. Jede
          darf Intel HEX, Motorola S-Record oder eine Binärdatei sein. Zeilenlänge,
          Reihenfolge der Records und Format spielen keine Rolle: Gleich sind zwei
          Dateien, wenn sie dieselben Bytes an dieselben Adressen schreiben.
        </AnswerBox>

        <Section title="Warum ein Textvergleich nicht reicht">
          <p>
            Jeder Linker und jedes Programmiergerät schneidet die Records anders:
            16 oder 32 Bytes pro Zeile, die Abschnitte in anderer Reihenfolge, mal
            HEX, mal S19. Ein Textvergleich markiert dann jede Zeile, obwohl der
            Inhalt gleich ist. Hier werden beide Dateien zuerst eingelesen und alle
            Prüfsummen geprüft, erst danach wird verglichen, was an jeder Adresse
            steht.
          </p>
        </Section>

        <Section title="Beispiel">
          <p>
            „Beispiel zeigen“ lädt zwei Stände eines kleinen Programms: Version 1.1
            als Intel HEX, Version 1.2 als S19 mit längeren Zeilen. Keine Zeile
            stimmt überein, verschieden sind aber nur 15 Bytes.
          </p>
          <DataWell>
            0x08000044&nbsp;&nbsp;1 Byte&nbsp;&nbsp;&nbsp;01 → 02 (Versionsnummer)
            <br />
            0x080000A8&nbsp;&nbsp;2 Bytes&nbsp;&nbsp;E8 03 → 10 27 (1000 → 10000)
            <br />
            0x08000140&nbsp;&nbsp;8 Bytes&nbsp;&nbsp;nur in B (Code angehängt)
            <br />
            0x0800F800&nbsp;&nbsp;4 Bytes&nbsp;&nbsp;nur in A (Einstellungen fehlen in der neuen Datei)
          </DataWell>
        </Section>

        <Section title="Steht diese Firmware auf dem Chip?">
          <p>
            Lesen Sie den Flash mit dem Programmiergerät aus und vergleichen Sie das
            Ergebnis mit Ihrer HEX-Datei. Das Ausgelesene enthält auch den leeren
            Flash, also 0xFF, die HEX-Datei lässt ihn weg. Deshalb zählen fehlende
            Bytes hier als 0xFF. Schalten Sie das aus, wenn Sie wissen wollen, welche
            Adressen überhaupt in einer Datei vorkommen.
          </p>
          <p>
            Eine BIN-Datei kennt keine Adressen. Sie wird an den Anfang der anderen
            Datei gelegt oder an die Adresse, die Sie eintragen. Ist auf einmal alles
            verschieden, stimmt meist diese Adresse nicht.
          </p>
        </Section>

        <AdSlot id="de-hex-file-compare-content" />

        <Faq items={FAQS} />
        <RelatedTools locale="de" slugs={["hex-srec-bin", "hex-file-viewer", "custom-crc"]} />
      </ToolShell>
    </>
  );
}
