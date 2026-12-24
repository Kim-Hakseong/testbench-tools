import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, ExampleShot, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CanLogTool } from "@/components/tool/CanLogTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "BLF-Datei öffnen – online in CSV oder ASC umwandeln";

export const metadata: Metadata = {
  alternates: toolAlternates("blf-to-csv", "de"),
  title: TITLE,
  description:
    "BLF- und ASC-Dateien ohne CANoe öffnen: CAN-Logs im Browser in CSV oder ASC umwandeln und Signale mit der DBC-Datei dekodieren. Kostenlos, ohne Upload.",
  openGraph: { url: "/de/tools/blf-to-csv/",
    images: ["/og/blf-to-csv-de.png"], siteName: "TestBench.tools", locale: "de_DE", title: TITLE, description: "BLF, ASC, TRC und candump im Browser in CSV umwandeln, Signale mit einer DBC-Datei dekodieren. Ohne Upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Wie öffne ich eine BLF-Datei ohne CANoe oder CANalyzer?",
    a: "Wählen Sie die Datei oben auf dieser Seite aus. Sie sehen jeden Identifier des Logs mit Anzahl, Periode und letzten Daten und können das Log als CSV oder ASC speichern. Eine Installation ist nicht nötig.",
  },
  {
    q: "Wie bekomme ich eine CSV mit dekodierten Signalen?",
    a: "Legen Sie die BLF-Datei und ihre DBC-Datei zusammen ab, oder fügen Sie die DBC danach hinzu. Kreuzen Sie die Signale an und speichern Sie. Die CSV hat eine Zeitspalte und je Signal eine Spalte in physikalischen Einheiten.",
  },
  {
    q: "Wird mein Log hochgeladen?",
    a: "Nein. Der Browser liest beide Dateien auf Ihrem Rechner, und es gibt auf dieser Website keine Stelle, die Dateien annimmt. Sie können vor dem Öffnen die Netzwerkverbindung trennen, um das zu prüfen.",
  },
  {
    q: "Öffnet die Seite auch andere BLF- oder ASC-Dateien?",
    a: "Nur CAN-Logs. ASC-Dateien aus Vermessung, Geoinformation oder der CAD-Welt haben zwar dieselbe Endung, aber einen anderen Inhalt; die Seite sagt dann, dass sie die Datei nicht kennt.",
  },
  {
    q: "Warum hat die CSV leere Zellen?",
    a: "Bei einer Zeile je Botschaft haben nur die Signale dieser Botschaft einen Wert. Wählen Sie ein festes Zeitraster, um eine volle Tabelle zu bekommen: Jede Zeile enthält dann den letzten Wert jedes Signals.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "BLF in CSV und ASC umwandeln", description: metadata.description!, slug: "blf-to-csv", faqs: FAQS, locale: "de" })} />
      <ToolShell slug="blf-to-csv" locale="de">
        <CanLogTool />
        <AdSlot id="blf-to-csv-de-results" />

        <AnswerBox>
          BLF ist das binäre Logformat von Vector CANoe und CANalyzer. Diese Seite
          öffnet solche Logs im Browser, zeigt, was auf dem Bus los ist, und
          speichert sie als CSV oder im Textformat ASC. Mit einer DBC-Datei
          schreibt sie die Signale in physikalischen Einheiten statt der rohen
          Bytes. Logs im Format ASC, PEAK TRC und candump gehen genauso.
        </AnswerBox>

        <Section title="Beispielergebnis">
          <ExampleShot src="/examples/blf-to-csv-de.webp" width={1690} height={1285} alt="Im Browser geöffnetes BLF-Log: fünf CAN-Botschaften mit ihren Perioden und die dekodierten Signale von EngineData">
            Das eingebaute Beispiel-Log mit seiner DBC-Datei: 3.320 Botschaften in 20 Sekunden, die Periode jeder Botschaft und die Signale, bereit zum Speichern.
          </ExampleShot>
        </Section>

        <Section title="Vom Log zur Tabelle">
          <p>
            Probieren Sie es mit dem Beispiel-Log: 20 Sekunden eines erfundenen
            Fahrzeugs auf zwei Kanälen, samt Datenbank. Ein Klick auf einen
            Identifier zeigt die Signale der Botschaft mit ihren letzten Werten.
            Für ein deutsches Excel wählen Sie beim Speichern „1,5 – Spalten durch
            Semikolon getrennt“.
          </p>
          <p>
            Bei einem festen Zeitraster wird nicht interpoliert: Jede Zeile enthält
            den Wert, der zuletzt auf dem Bus war. Vor der ersten Botschaft bleibt
            die Zelle leer.
          </p>
        </Section>

        <Section title="Fehler auf dem Bus finden">
          <p>
            Die Liste der Identifier hilft auch ohne DBC-Datei. Eine Botschaft, die
            alle 10 ms kommen soll, aber eine längste Lücke von 200 ms hat, war
            unterbrochen. Ein Identifier mit nur ein oder zwei Botschaften ist oft
            ein falscher. Die Zahl der Error-Frames steht neben dem Dateinamen.
          </p>
        </Section>

        <AdSlot id="blf-to-csv-de-content" />

        <Section title="Formate">
          <p>
            Gelesen werden Vector BLF (gepackt und ungepackt, CAN und CAN FD, auch
            abgebrochene Aufzeichnungen bis zur Bruchstelle), Vector ASC, PEAK TRC
            1.0 bis 2.1 und candump. Geschrieben werden CSV, ASC und candump, aber
            nicht BLF. LIN, FlexRay, Ethernet und Busstatistik werden gezählt und
            nicht gezeigt.
          </p>
          <p>
            Verglichen wurde mit python-can, einem unabhängigen Programm: 42 Logs
            mit 88.305 Botschaften wurden gleich gelesen. Die echten Logs darunter
            sind kleine Testdateien, die meisten Botschaften sind erzeugt. In CANoe
            selbst wurde die ASC-Ausgabe nicht ausprobiert.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools locale="de" slugs={["dbc-viewer", "mf4-viewer", "csv-waveform-plotter"]} />
      </ToolShell>
    </>
  );
}
