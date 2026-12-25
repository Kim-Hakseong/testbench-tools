import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { TdmsToCsvTool } from "@/components/tool/TdmsToCsvTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "TDMS-Datei öffnen und in Excel oder CSV umwandeln";

export const metadata: Metadata = {
  alternates: toolAlternates("tdms-to-csv", "de"),
  title: TITLE,
  description:
    "TDMS-Dateien von LabVIEW und DAQmx im Browser öffnen und als Excel-Arbeitsmappe oder CSV speichern: mit Zeitspalte, Einheiten und angewandter Skalierung, auf Wunsch mit Dezimalkomma. Ohne Upload, ohne Installation.",
  openGraph: {
    url: "/de/tools/tdms-to-csv/", images: ["/og/tdms-to-csv-de.png"], siteName: "TestBench.tools", locale: "de_DE", title: TITLE, type: "website",
    description: "TDMS-Dateien im Browser öffnen und als Excel oder CSV speichern, mit Zeitspalte. Ohne Upload.",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "Kann ich TDMS ohne LabVIEW in Excel öffnen?",
    a: "Ja. Öffnen Sie die Datei auf dieser Seite, wählen Sie die Kanäle und drücken Sie „Excel“. Weder LabVIEW noch das Add-in von NI ist nötig.",
  },
  {
    q: "Wozu gibt es die Datei .tdms_index?",
    a: "Sie ist ein Verzeichnis zum schnelleren Suchen und enthält keine Messwerte. Zum Umwandeln brauchen Sie nur die .tdms-Datei.",
  },
  {
    q: "Wie groß darf die Datei sein?",
    a: "Öffnen lassen sich auch Dateien mit mehreren Gigabyte, denn die Messwerte werden erst beim Speichern gelesen. Das Ergebnis muss aber in den Speicher des Browsers passen. Bei vielen Millionen Werten speichern Sie die Kanäle nacheinander.",
  },
  {
    q: "Woher kommt die Zeitspalte?",
    a: "Aus dem Abtastintervall (wf_increment) des Kanals. Sie wählen Sekunden oder Datum und Uhrzeit in UTC. Kanäle ohne Abtastintervall bekommen keine Zeitspalte.",
  },
  {
    q: "Werden die Messdaten hochgeladen?",
    a: "Nein. Der Browser liest die Datei auf Ihrem Rechner. Das funktioniert auch ohne Netzwerkverbindung, sobald die Seite geladen ist.",
  },
];

const PY_SNIPPET = `# pip install nptdms pandas openpyxl
from pathlib import Path
from nptdms import TdmsFile

for pfad in Path("messungen").glob("*.tdms"):
    tabelle = TdmsFile.read(pfad).as_dataframe(time_index=False)
    tabelle.to_csv(pfad.with_suffix(".csv"), sep=";", decimal=",")`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "TDMS in Excel oder CSV umwandeln", description: metadata.description!, slug: "tdms-to-csv", faqs: FAQS, locale: "de" })} />
      <ToolShell slug="tdms-to-csv" locale="de">
        <TdmsToCsvTool comma />
        <AdSlot id="de-tdms-to-csv-results" />

        <AnswerBox>
          Diese Seite öffnet TDMS-Messdateien von National Instruments und speichert sie
          als Excel-Arbeitsmappe oder CSV. Sie wählen die Kanäle, die Zeitspalte wird aus
          Startzeit und Abtastintervall der Datei berechnet. Rohwerte aus DAQmx werden mit der
          Skalierung aus der Datei in physikalische Einheiten umgerechnet. Die Datei bleibt auf
          Ihrem Rechner.
        </AnswerBox>

        <Section title="Womit lässt sich eine TDMS-Datei öffnen?">
          <p>
            TDMS ist ein Binärformat, ein Texteditor oder Excel allein kann es nicht lesen.
            Je nach Aufgabe kommen diese Wege infrage:
          </p>
          <ParamsTable
            locale="de"
            rows={[
              { name: "Diese Seite", value: "Excel oder CSV, ohne Installation", note: "auch auf Rechnern ohne Administratorrechte" },
              { name: "NI-Add-in für Excel", value: "Öffnen direkt in Excel", note: "Installation, nur Excel für Windows" },
              { name: "DIAdem, LabVIEW", value: "Auswertung und Berichte", note: "Lizenz nötig" },
              { name: "Python mit npTDMS", value: "viele Dateien auf einmal", note: "Beispiel unten" },
            ]}
          />
          <p>
            Wollen Sie die Kurven erst ansehen, öffnen Sie die Datei im TDMS Viewer dieser
            Website: Er zeigt Kanäle, Einheiten und Eigenschaften.
          </p>
        </Section>

        <Section title="Was in der Excel-Datei steht">
          <p>
            Jede Gruppe bekommt ein eigenes Blatt, in der ersten Zeile stehen Kanalname und
            Einheit. Die Eigenschaften der Datei stehen auf einem weiteren Blatt. Ein
            Tabellenblatt fasst 1.048.576 Zeilen, längere Gruppen gehen auf dem nächsten Blatt
            weiter.
          </p>
          <p>
            Für CSV ist hier das Dezimalkomma mit Semikolon als Trennzeichen voreingestellt, so
            öffnet ein deutsches Excel die Datei ohne Import-Dialog. Für Python, MATLAB und
            andere Programme wählen Sie den Punkt.
          </p>
          <DataWell>
            Time [s];Motor/Current [A];Motor/Voltage [V];Motor/Vibration [g]
            <br />
            8,001;1,7626953125;267,822265625;-0,003509521484375
            <br />
            8,002;2,808837890625;311,6455078125;0,01434326171875
          </DataWell>
          <p>
            Das ist ein Ausschnitt der Beispielmessung. Sie ist in 16-Bit-Werten gespeichert:
            Ein Programm, das die Skalierung übergeht, zeigt 4602 statt 2,81 A.
          </p>
        </Section>

        <AdSlot id="de-tdms-to-csv-content" />

        <Section title="Viele Dateien mit Python umwandeln">
          <CodeSnippet language="Python" code={PY_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools locale="de" slugs={["tdms-viewer", "mf4-viewer", "csv-waveform-plotter"]} />
      </ToolShell>
    </>
  );
}
