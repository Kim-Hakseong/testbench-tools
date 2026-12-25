import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { RtdTable } from "@/components/tool/RtdTable";
import { Pt100Tool } from "@/components/tool/Pt100Tool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "Pt100-Rechner – Widerstand in Temperatur, mit Tabelle";

export const metadata: Metadata = {
  alternates: toolAlternates("pt100-calculator", "de"),
  title: TITLE,
  description:
    "Pt100 und Pt1000 online umrechnen: Widerstand in Temperatur und zurück, −200 bis 850 °C nach DIN EN 60751, mit Grenzabweichung für Klasse A und B und Widerstandstabelle.",
  openGraph: {
    url: "/de/tools/pt100-calculator/", images: ["/og/pt100-calculator-de.png"], siteName: "TestBench.tools", locale: "de_DE", title: TITLE, type: "website",
    description: "Widerstand in Temperatur und zurück für Pt100 und Pt1000, −200 bis 850 °C, mit Tabelle.",
  },
};

const FAQS: FaqItem[] = [
  {
    q: "Welche Temperatur hat ein Pt100 bei 110 Ω?",
    a: "25,68 °C. Tragen Sie den Widerstand oben ein, um andere Werte umzurechnen. Dezimalkomma und Dezimalpunkt werden beide angenommen.",
  },
  {
    q: "Welchen Widerstand hat ein Pt100 bei 20 °C?",
    a: "107,79 Ω, ein Pt1000 hat 1077,9 Ω. Bei 0 °C sind es genau 100 und 1000 Ω, daher die Namen.",
  },
  {
    q: "Woran erkenne ich, ob ein Fühler ein Pt100 oder ein Pt1000 ist?",
    a: "Messen Sie ihn bei Raumtemperatur mit dem Multimeter: Etwa 108 Ω bedeuten Pt100, etwa 1080 Ω Pt1000. Liegt der Wert weit daneben, ist es ein anderer Typ, zum Beispiel ein NTC oder ein KTY.",
  },
  {
    q: "Gilt die Tabelle auch für amerikanische Sensoren?",
    a: "Nur wenn sie den Temperaturkoeffizienten 0,00385 haben, wie ihn DIN EN 60751 festlegt. Ältere Sensoren mit 0,00392 haben eine andere Kennlinie und lägen bei 100 °C um fast 2 °C daneben.",
  },
  {
    q: "Werden meine Eingaben übertragen?",
    a: "Nein. Gerechnet wird in Ihrem Browser.",
  },
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "Pt100-Rechner", description: metadata.description!, slug: "pt100-calculator", faqs: FAQS, locale: "de" })} />
      <ToolShell slug="pt100-calculator" locale="de">
        <Pt100Tool toT />
        <AdSlot id="de-pt100-calculator-results" />

        <AnswerBox>
          Geben Sie den gemessenen Widerstand ein, der Rechner nennt die Temperatur des
          Pt100 oder Pt1000, und umgekehrt. Er rechnet mit der Kennlinie der DIN EN 60751 von −200
          bis 850 °C und zeigt die zulässige Abweichung der Klassen A und B dazu.
        </AnswerBox>

        <Section title="Pt100-Tabelle: Widerstand von −200 bis 850 °C">
          <p>
            Die Werte folgen der Kennlinie der Norm. Beim Pt1000 ist der Widerstand
            zehnmal so groß. Die letzte Spalte nennt die Grenzabweichung der Klasse B.
          </p>
          <RtdTable />
        </Section>

        <Section title="Formel">
          <p>
            Ab 0 °C ist die Kennlinie eine quadratische Gleichung, darunter kommt ein Glied
            vierten Grades hinzu:
          </p>
          <DataWell>
            t ≥ 0 °C: R = R₀ · (1 + A·t + B·t²)
            <br />
            t &lt; 0 °C: R = R₀ · (1 + A·t + B·t² + C·(t − 100 °C)·t³)
            <br />
            A = 3,9083·10⁻³ °C⁻¹ · B = −5,775·10⁻⁷ °C⁻² · C = −4,183·10⁻¹² °C⁻⁴
            <br />
            <br />
            Beispiel: R = 108,5 Ω → t = <span className="text-ok">21,82 °C</span>
          </DataWell>
          <p>
            Für den Alltag reicht oft die Faustformel: Bei Raumtemperatur ändert sich ein Pt100
            um etwa 0,39 Ω je Grad. Über einen größeren Bereich ist die Kennlinie aber gekrümmt.
            Wer mit fester Steigung 0,385 Ω je Grad rechnet, liest bei 400 °C
            rund 18 °C zu wenig ab.
          </p>
        </Section>

        <Section title="Genauigkeitsklassen">
          <ParamsTable
            locale="de"
            rows={[
              { name: "Klasse AA", value: "± (0,1 + 0,0017 · |t|) °C", note: "bei 100 °C: ± 0,27 °C" },
              { name: "Klasse A", value: "± (0,15 + 0,002 · |t|) °C", note: "bei 100 °C: ± 0,35 °C" },
              { name: "Klasse B", value: "± (0,3 + 0,005 · |t|) °C", note: "bei 100 °C: ± 0,80 °C" },
              { name: "Klasse C", value: "± (0,6 + 0,01 · |t|) °C", note: "bei 100 °C: ± 1,60 °C" },
            ]}
          />
          <p>
            Die Klassen gelten nur in einem Teil des Temperaturbereichs, der von der Bauart
            abhängt: bei Klasse A für drahtgewickelte Sensoren von −100 bis 450 °C, für
            Dünnschichtsensoren von −30 bis 300 °C. Maßgeblich ist das Datenblatt des Fühlers.
          </p>
        </Section>

        <AdSlot id="de-pt100-calculator-content" />

        <Section title="Leitungswiderstand bei Zwei-, Drei- und Vierleiterschaltung">
          <p>
            In Zweileiterschaltung misst das Gerät die Zuleitung mit. Ein Ohm täuscht bei einem
            Pt100 rund 2,6 °C vor, bei einem Pt1000 nur 0,26 °C. Mit 0,5 mm² Kupfer hat eine zehn
            Meter lange Leitung hin und zurück etwa 0,7 Ω, das sind beim Pt100 fast 2 °C zu viel.
            Die Dreileiterschaltung gleicht das aus, wenn alle Adern gleich sind, die
            Vierleiterschaltung immer.
          </p>
        </Section>

        <Faq items={FAQS} />
        <RelatedTools locale="de" slugs={["adc-calculator", "thermocouple-calculator", "ntc-thermistor-calculator"]} />
      </ToolShell>
    </>
  );
}
