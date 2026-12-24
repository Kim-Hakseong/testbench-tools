import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, ExampleShot, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { MdfViewerTool } from "@/components/tool/MdfViewerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "MF4-Datei öffnen – online ansehen, als CSV speichern";

export const metadata: Metadata = {
  alternates: toolAlternates("mf4-viewer", "de"),
  title: TITLE,
  description:
    "MF4- und MDF-Dateien ohne CANape oder INCA öffnen: Kanäle im Browser zeichnen und in CSV für Excel umwandeln. Auch INCA-.dat. Kostenlos, ohne Upload.",
  openGraph: { url: "/de/tools/mf4-viewer/",
    images: ["/og/mf4-viewer-de.png"], siteName: "TestBench.tools", locale: "de_DE", title: TITLE, description: "MF4, MDF und INCA-.dat im Browser öffnen, Kanäle zeichnen, als CSV speichern. Ohne Upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Wie öffne ich eine MF4-Datei ohne CANape oder INCA?",
    a: "Wählen Sie die Datei oben auf dieser Seite aus. Ihre Kanäle erscheinen als Liste; kreuzen Sie an, was Sie sehen möchten. Eine Installation, eine Lizenz oder ein Konto ist nicht nötig.",
  },
  {
    q: "Wird meine Messung hochgeladen?",
    a: "Nein. Der Browser liest die Datei stückweise auf Ihrem Gerät, und es gibt auf dieser Website keine Stelle, die Dateien annimmt. Sie können das prüfen: Seite öffnen, Netzwerk trennen, dann die Datei öffnen.",
  },
  {
    q: "Wie wandle ich MF4 in CSV für Excel um?",
    a: "Kanäle ankreuzen, das Zeitraster wählen und auf Speichern klicken. Für ein deutsches Excel wählen Sie vorher „1,5 – Spalten durch Semikolon getrennt“, dann öffnet ein Doppelklick die Datei richtig.",
  },
  {
    q: "Warum hat die CSV leere Zellen?",
    a: "Die Kanäle einer MF4-Datei sind in Gruppen aufgezeichnet, und jede Gruppe hat eigene Zeitstempel. Bei einer Zeile je Zeitstempel bleibt ein Kanal leer, wo nur eine andere Gruppe aufgezeichnet wurde. Mit einem festen Zeitraster entsteht eine volle Tabelle: Jede Zeile enthält dann den letzten aufgezeichneten Wert.",
  },
  {
    q: "Ich sehe nur Kanäle wie CAN_DataFrame. Wo sind die Signale?",
    a: "Die Datei ist eine Busaufzeichnung. Sie enthält die rohen Botschaften mit ID und Bytes, nicht die Signale darin. Um die Bytes in Signale zu übersetzen, braucht man die passende DBC-Datei. Die rohen Botschaften lassen sich hier ansehen und exportieren.",
  },
  {
    q: "Öffnet die Seite auch .mdf-Dateien von SQL Server?",
    a: "Nein. SQL Server verwendet dieselbe Endung für Datenbanken, mit Messdaten hat das nichts zu tun.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "MF4-Viewer und CSV-Konverter", description: metadata.description!, slug: "mf4-viewer", faqs: FAQS, locale: "de" })} />
      <ToolShell slug="mf4-viewer" locale="de">
        <MdfViewerTool />
        <AdSlot id="mf4-viewer-de-results" />

        <AnswerBox>
          Diese Seite öffnet MF4- und ältere MDF-Dateien, das Messdatenformat von
          CANape, INCA, Fahrzeug-Datenloggern und Simulink. Sie zeigt alle Kanäle
          mit Einheit, zeichnet die angekreuzten über einer gemeinsamen Zeitachse
          und schreibt sie in eine CSV-Datei. Die Messung bleibt auf Ihrem Rechner
          und wird nur gelesen, nie verändert.
        </AnswerBox>

        <Section title="Beispielergebnis">
          <ExampleShot src="/examples/mf4-viewer-de.webp" width={1690} height={1091} alt="Im Browser geöffnete MF4-Datei: links die Kanalliste, daneben die Kurven von EngineSpeed und VehicleSpeed über zehn Minuten">
            Die eingebaute Beispielmessung: zehn Minuten einer erfundenen Fahrt, 8 Kanäle in 3 Gruppen, Drehzahl und Geschwindigkeit auf einer Zeitachse.
          </ExampleShot>
        </Section>

        <Section title="So geht es">
          <p>
            Ziehen Sie die Datei auf das Feld, oder öffnen Sie zuerst die
            Beispielmessung: zehn Minuten einer erfundenen Fahrt mit Kanälen im
            Abstand von 20 ms, 100 ms und 1 s. Wer auf einen Kanal in der Liste
            zeigt, sieht seinen Kommentar.
          </p>
          <p>
            Ziehen Sie mit der Maus über eine Kurve, um einen Abschnitt zu
            vergrößern; alle Kurven gehen mit. Für jede Bildspalte werden der
            kleinste und der größte Wert gezeichnet, damit auch eine einzelne
            Spitze unter einer Million Messwerten sichtbar bleibt. Minimum,
            Maximum und Mittelwert gelten für den sichtbaren Abschnitt.
          </p>
        </Section>

        <Section title="Welches Zeitraster für die CSV?">
          <p>
            Eine MF4-Datei ist keine einzelne Tabelle. Eine schnelle Gruppe ist
            vielleicht alle 10 ms aufgezeichnet, eine langsame jede Sekunde.
          </p>
          <p>
            <strong className="font-medium text-ink">Eine Zeile je Zeitstempel</strong> ändert
            nichts: Jeder Messwert steht genau einmal in der Tabelle, dazwischen
            bleiben Zellen leer. Das ist die richtige Wahl, wenn es auf genaue
            Werte ankommt.
          </p>
          <p>
            <strong className="font-medium text-ink">Ein festes Zeitraster</strong>, etwa
            0,1 s, ergibt eine volle Tabelle für ein Diagramm in Excel. Zwischen
            zwei Messwerten gilt der frühere, gemittelt wird nicht. Ist das Raster
            gröber als die Aufzeichnung, fallen Messwerte weg, auch kurze Spitzen.
          </p>
        </Section>

        <AdSlot id="mf4-viewer-de-content" />

        <Section title="Was gelesen wird">
          <p>
            MDF 4.0 bis 4.2 (.mf4), auch gepackt und unsortiert, sowie MDF 2 und 3
            (.mdf, .dat). Umrechnungen in physikalische Werte und Texttabellen
            werden angewendet. Dateien, die ein Logger nach einem Stromausfall
            offen hinterlassen hat, werden so weit gelesen, wie sie reichen. Als
            ungültig markierte Messwerte bleiben leer. Nicht gelesen werden die
            neuen Packverfahren von MDF 4.3 (Zstandard, LZ4); die Seite weist dann
            darauf hin.
          </p>
          <p>
            Verglichen wurde mit asammdf, einem unabhängigen Programm: 29
            öffentliche Dateien, die meisten von CANedge-Loggern, und 47 selbst
            erzeugte in neun Versionen des Formats. MDF 3 wurde an Dateien geprüft,
            die asammdf geschrieben hat, nicht an solchen direkt aus INCA.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools locale="de" slugs={["tdms-viewer", "can-frame-decoder", "csv-waveform-plotter"]} />
      </ToolShell>
    </>
  );
}
