import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, ExampleShot, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { GageRrTool } from "@/components/tool/GageRrTool";
import { GageRrWorkbook } from "@/components/tool/GageRrWorkbook";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternatesKoDe } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "Gage R&R Rechner — Messsystemanalyse, Verfahren 1, 2 und 3";

export const metadata: Metadata = {
  alternates: toolAlternatesKoDe("gage-rr-calculator", "de"),
  title: TITLE,
  description:
    "Messsystemanalyse (MSA) kostenlos online: Gage R&R mit ANOVA für hunderte Merkmale auf einmal, Cg und Cgk, Linearität, Stabilität, Kappa. Mit Excel-Vorlage, ohne Upload.",
  openGraph: { url: "/de/tools/gage-rr-calculator/", images: ["/og/gage-rr-calculator-de.png"], siteName: "TestBench.tools", title: TITLE, description: "Prüfprotokoll einfügen, hunderte Merkmale auf einmal beurteilen: ANOVA, % der Toleranz, ndc, Cg und Cgk. Ohne Upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Was sind Verfahren 1, 2 und 3 der Messsystemanalyse?",
    a: "Verfahren 1 prüft mit einem Teil, dessen Wert bekannt ist, ob das Messmittel genau und wiederholbar genug ist (Cg und Cgk). Verfahren 2 ist die Gage-R&R-Untersuchung mit mehreren Prüfern. Verfahren 3 ist dasselbe ohne Prüfereinfluss, zum Beispiel für einen automatischen Prüfplatz. Verfahren 1 hat hier einen eigenen Reiter. Für Verfahren 3 wählen Sie bei „Prüfer oder Prüfplatz“ den Eintrag „nur einer“.",
  },
  {
    q: "Wie mache ich eine Gage-R&R-Untersuchung an einem automatischen Prüfplatz?",
    a: "Nehmen Sie etwa zehn Prüflinge, die sich voneinander unterscheiden. Prüfen Sie jeden zwei- oder dreimal an jedem Platz, und legen Sie ihn dabei jedes Mal neu ein. Exportieren Sie das Protokoll mit einer Zeile je Durchlauf und einer Spalte je Merkmal, und fügen Sie es oben ein. Die Spalte mit dem Prüfplatz tritt an die Stelle des Prüfers.",
  },
  {
    q: "Welcher Gage-R&R-Wert ist in Ordnung?",
    a: "Üblich ist: bis 10 % gut, 10 bis 30 % grenzwertig, über 30 % nicht annehmbar. Beide Werte lassen sich unter „Regeln“ ändern, denn manche Kunden verlangen andere.",
  },
  {
    q: "% der Toleranz oder % der Studienstreuung?",
    a: "Für eine Prüfung auf gut oder schlecht zählt der Anteil an der Toleranz, denn er vergleicht den Messfehler mit Ihren Grenzen. Die Studienstreuung vergleicht ihn mit den Unterschieden zwischen den Prüflingen. Sind diese fast gleich, sieht auch ein guter Prüfplatz schlecht aus, und ndc wird klein. Diese Seite urteilt nach der Toleranz, sobald es Grenzen gibt. Unter „Regeln“ lässt sich das ändern.",
  },
  {
    q: "Was bedeutet es, die Wechselwirkung zusammenzufassen?",
    a: "Die Rechnung prüft zuerst, ob Teil und Prüfer sich gegenseitig beeinflussen. Lässt sich das nicht zeigen (p über 0,05), wird die Wechselwirkung zur Wiederholpräzision gezählt und die Tabelle ohne sie gerechnet. Sie können sie immer behalten oder immer zusammenfassen und beide Tabellen ansehen.",
  },
  {
    q: "Werden meine Daten hochgeladen?",
    a: "Nein. Der Browser liest und rechnet alles auf Ihrem eigenen Gerät. Diese Website kann gar keine Dateien annehmen.",
  },
  {
    q: "Was kann die Seite nicht?",
    a: "Sie braucht eine ausgewogene Untersuchung: Jeder Prüfer misst jedes Teil gleich oft. Fehlt ein Messwert, nennt die Seite die Stelle, statt zu raten. Verschachtelte Untersuchungen für zerstörende Prüfungen fehlen, ebenso Vertrauensgrenzen für den gesamten Gage-R&R-Wert.",
  },
  {
    q: "Stimmen die Ergebnisse mit Minitab überein?",
    a: "Wir haben 43 Werte mit dem Beispiel verglichen, das Minitab veröffentlicht. Sie stimmen bis zur letzten gedruckten Stelle. Minitab selbst haben wir nicht laufen lassen. Für die übrigen Prüfungen dienten statsmodels, SciPy und scikit-learn.",
  },
];

const STUDIES = [
  ["Verfahren 1 (Cg, Cgk)", "1 Teil, 25 bis 50 Messwerte", "Zuerst. Misst der Platz einen bekannten Wert genau und wiederholbar genug?"],
  ["Gage R&R (Verfahren 2)", "10 Teile, 2 bis 3 Prüfer, 2 bis 3 Wiederholungen", "Die Hauptsache: Ist auf gut und schlecht Verlass?"],
  ["Gage R&R ohne Prüfer (Verfahren 3)", "oft 25 Teile, 2 Wiederholungen", "Dasselbe für Automaten"],
  ["Linearität und Abweichung", "ab 5 Referenzteile, je ab 10 Messwerte", "Ist der Fehler an beiden Enden des Bereichs gleich?"],
  ["Stabilität", "1 Teil, 2 bis 5 Messwerte am Tag, ab 20 Tage", "Bleibt es so?"],
  ["Attributive Prüfung (gut/schlecht)", "20 bis 50 Teile, 2 bis 3 Personen, 2 bis 3 Durchgänge", "Für Sichtprüfungen und Lehren"],
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "Gage-R&R-Rechner", description: metadata.description!, slug: "gage-rr-calculator", faqs: FAQS, locale: "de" })} />
      <ToolShell slug="gage-rr-calculator" locale="de">
        <GageRrTool routeLang="de" />
        <AdSlot id="de-gage-rr-calculator-results" />

        <AnswerBox>
          Eine Gage-R&R-Untersuchung zeigt, wie viel der gemessenen Streuung vom Messen selbst kommt. Mehrere Prüfer oder
          Prüfplätze messen dieselben Teile mehrmals. Diese Seite teilt die Streuung auf in Wiederholpräzision, Prüfer und
          Teil, vergleicht den Messfehler mit Ihrer Toleranz und ordnet alle Merkmale von schlecht nach gut. Ein
          Funktionsprüfplatz mit 200 Merkmalen braucht damit ein Einfügen und nicht 200 Untersuchungen.
        </AnswerBox>

        <Section title="Beispielergebnis">
          <ExampleShot src="/examples/gage-rr-calculator-de.webp" width={1690} height={1484} alt="Gage-R&R-Ergebnis für 24 Merkmale: 9 in Ordnung, 10 grenzwertig, 5 nicht in Ordnung, mit Balken der zehn schlechtesten Merkmale">
            Das eingebaute Beispiel: 10 Teile, 3 Prüfplätze, 3 Wiederholungen, 24 Merkmale. Fünf Merkmale werden für ihre Grenzen zu schlecht gemessen, am schlechtesten LED brightness mit 44,9 % der Toleranz.
          </ExampleShot>
        </Section>

        <Section title="So bereiten Sie die Daten vor">
          <ul className="list-disc space-y-2 pl-5">
            <li><strong>Eine Zeile je Durchlauf, eine Spalte je Merkmal.</strong> Vorn stehen das Teil, der Prüfer oder Prüfplatz und, wenn Sie wollen, die Nummer der Wiederholung. Übliche Spaltennamen wie Teil, Seriennummer, Prüfer oder Prüfplatz erkennt die Seite. Liegt sie falsch, wählen Sie die Spalten selbst.</li>
            <li><strong>Grenzen</strong> stehen in Zeilen mit den Namen USG, OSG und Einheit (oder LSL, USL, Unit) über den Spaltennamen, oder Sie tragen sie unter „Grenzen“ ein. Eine Grenze genügt: Als Toleranz gilt dann der doppelte Abstand vom Mittelwert zu dieser Grenze.</li>
            <li><strong>Eine Zeile je Messwert</strong> geht auch, mit einer Spalte für den Namen des Merkmals.</li>
            <li>CSV-, Text- und .xlsx-Dateien öffnen sich direkt, auch mit Dezimalkomma und Semikolon.</li>
          </ul>
        </Section>

        <Section title="Welche Untersuchung wofür">
          <div className="overflow-x-auto rounded-card border border-line-soft">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-line-soft text-xs text-mute"><th className="px-4 py-2.5 font-medium">Untersuchung</th><th className="px-4 py-2.5 font-medium">Üblicher Umfang</th><th className="px-4 py-2.5 font-medium">Frage</th></tr></thead>
              <tbody>{STUDIES.map(([a, b, c]) => <tr key={a} className="border-b border-line-soft last:border-0"><td className="px-4 py-2.5 text-ink">{a}</td><td className="px-4 py-2.5 text-body">{b}</td><td className="px-4 py-2.5 text-mute">{c}</td></tr>)}</tbody>
            </table>
          </div>
        </Section>

        <AdSlot id="de-gage-rr-calculator-content" />

        <Section title="Sicherheitsabstand zu den Grenzen">
          <p>
            Ein Prüfling genau auf der Grenze besteht in der Hälfte der Fälle. Legt man die Prüfgrenzen um 1,645
            Standardabweichungen des Messfehlers nach innen, geht ein solcher Prüfling höchstens in 5 % der Fälle fälschlich durch. Die Seite
            rechnet diese Grenzen für jedes Merkmal aus und schreibt sie in die CSV-Datei. Der Preis: Einige gute Teile
            nahe der Grenze fallen durch.
          </p>
        </Section>

        <Section title="Dieselbe Rechnung als Excel-Vorlage" id="workbook">
          <p>
            Kostenlos, für bis zu 100 Merkmale, ohne Makros, alle Formeln sind offen. Die Texte darin sind englisch. Die Vorlage hilft, wo ein
            Browser-Werkzeug nicht erlaubt ist oder die Untersuchung in einer Datei bleiben soll. Geprüft wurde sie in
            LibreOffice, noch nicht in Microsoft Excel. Öffnen Sie in Excel zuerst das Beispiel: Das Blatt Summary muss
            9 OK, 10 Marginal und 5 Not OK zeigen.
          </p>
          <GageRrWorkbook names={["Leere Vorlage", "Mit Beispieldaten", "So wurde geprüft (englisch)"]} />
        </Section>

        <Section title="So wurden die Ergebnisse geprüft">
          <p>
            Wir haben 6.000 Merkmale in 600 Anordnungen erzeugt (2 bis 15 Teile, 1 bis 5 Prüfer, 2 bis 6 Wiederholungen), sie
            zusätzlich mit statsmodels in Python gerechnet und rund 190.000 Werte verglichen. Die übrigen Untersuchungen wurden in
            1.200 Fällen mit SciPy, statsmodels und scikit-learn verglichen. In der Endfassung gab es keine Abweichung über
            das Runden hinaus. Eine kleinere Auswahl gleicher Art läuft als automatischer Test in unserem{" "}
            <a href="https://github.com/Kim-Hakseong/testbench-tools" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">öffentlichen Quelltext</a>.
          </p>
          <p className="text-[13px] text-mute">Die Vorgaben Ihres Kunden gehen vor. Minitab ist eine Marke der Minitab, LLC. Diese Seite steht weder mit ihr noch mit der AIAG in Verbindung.</p>
        </Section>

        <Faq items={FAQS} title="Häufige Fragen" />
        <RelatedTools locale="de" slugs={["measurement-accuracy", "two-point-calibration", "csv-waveform-plotter"]} />
      </ToolShell>
    </>
  );
}
