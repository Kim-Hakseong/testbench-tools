import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { CrcModels } from "@/components/tool/CrcModels";
import { CustomCrcTool } from "@/components/tool/CustomCrcTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { toolAlternates } from "@/lib/i18n";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "CRC-Rechner – CRC-16, Modbus, CRC-8, CRC-32 berechnen";

export const metadata: Metadata = {
  alternates: toolAlternates("custom-crc", "de"),
  title: TITLE,
  description:
    "CRC online berechnen: Modbus RTU, CRC-16 CCITT, XMODEM, CRC-8, CRC-32 und weitere, insgesamt 51 Modelle, oder mit eigenem Polynom. Für HEX und ASCII, mit Bytefolge zum Senden.",
  openGraph: { url: "/de/tools/custom-crc/",
    images: ["/og/custom-crc-de.png"], siteName: "TestBench.tools", locale: "de_DE", title: TITLE, description: "CRC-16 Modbus und CCITT, CRC-8, CRC-32 und 47 weitere Modelle berechnen, auch mit eigenem Polynom.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Wie berechne ich die CRC für Modbus RTU?",
    a: "Wählen Sie unter „Voreinstellung laden“ CRC-16/MODBUS und geben Sie das Telegramm von der Slave-Adresse bis zum letzten Datenbyte in HEX ein. An das Telegramm hängen Sie die Bytes aus der Zeile „Bytes (Little-Endian)“ an, denn Modbus sendet das niederwertige Byte zuerst. Für 01 03 00 00 00 0A ist die CRC 0xCDC5, gesendet wird C5 CD.",
  },
  {
    q: "Warum liefert mein Gerät eine andere CRC-16?",
    a: "Der Name CRC-16 legt die Rechnung nicht fest. Bei gleichem Polynom ergeben ein anderer Startwert, gespiegelte Bits oder ein anderes End-XOR andere Ergebnisse. Oft sind auch nur die beiden Bytes vertauscht: Vergleichen Sie beide Reihenfolgen.",
  },
  {
    q: "Ich weiß nicht, welche CRC mein Gerät verwendet. Was nun?",
    a: "Mit einem Telegramm, dessen CRC stimmt, findet der CRC Identifier das Modell: Er probiert alle Modelle der Liste durch. Zwei oder drei Telegramme schließen zufällige Treffer aus.",
  },
  {
    q: "Welche CRC-8 ist die richtige?",
    a: "SMBus verwendet das Polynom 0x07, 1-Wire-Sensoren wie der DS18B20 0x31 gespiegelt (CRC-8/MAXIM), Sensoren von Sensirion 0x31 mit Startwert 0xFF (CRC-8/NRSC-5). Im Auto sind SAE J1850 mit 0x1D und AUTOSAR mit 0x2F üblich.",
  },
  {
    q: "Kann ich die CRC einer Datei berechnen?",
    a: "Ja. Wählen Sie die Datei oder ziehen Sie sie auf den Rechner, jedes Modell der Liste ist möglich, nicht nur CRC-32. Firmware im HEX-Format wandeln Sie vorher in BIN um, sonst gilt die CRC dem Text der Records.",
  },
  {
    q: "Werden meine Daten übertragen?",
    a: "Nein. Gerechnet wird in Ihrem Browser.",
  },
];

const C_SNIPPET = `#include <stdint.h>
#include <stddef.h>

/* CRC-16 für Modbus RTU: Polynom 0x8005 (gespiegelt 0xA001), Startwert 0xFFFF */
uint16_t modbus_crc16(const uint8_t *data, size_t len)
{
    uint16_t crc = 0xFFFF;
    for (size_t i = 0; i < len; i++) {
        crc ^= data[i];
        for (int b = 0; b < 8; b++)
            crc = (crc & 1) ? (uint16_t)((crc >> 1) ^ 0xA001) : (uint16_t)(crc >> 1);
    }
    return crc;   /* 01 03 00 00 00 0A -> 0xCDC5 */
}

/* Im Telegramm steht das niederwertige Byte zuerst:
 * telegramm[n]     = crc & 0xFF;   (C5)
 * telegramm[n + 1] = crc >> 8;     (CD) */`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "CRC-Rechner", description: metadata.description!, slug: "custom-crc", faqs: FAQS, locale: "de" })} />
      <ToolShell slug="custom-crc" locale="de">
        <CustomCrcTool start="CRC-16/MODBUS" />
        <AdSlot id="custom-crc-de-results" />

        <AnswerBox>
          Der Rechner bestimmt die CRC-Prüfsumme von HEX- oder ASCII-Daten sofort
          bei der Eingabe. Voreingestellt ist CRC-16 für Modbus RTU. In der Liste
          stehen 51 Modelle, darunter CCITT, XMODEM, CRC-8 und CRC-32; Breite,
          Polynom, Startwert, Spiegelung und End-XOR lassen sich auch frei
          einstellen.
        </AnswerBox>

        <Section title="Beispiel: Modbus RTU">
          <p>
            Die Anfrage liest zehn Holding-Register ab Adresse 0 von Slave 1.
            Eingegeben wird sie ohne die beiden CRC-Bytes.
          </p>
          <DataWell>
            Eingabe: 01 03 00 00 00 0A
            <br />
            CRC-16/MODBUS: 0xCDC5
            <br />
            Telegramm: 01 03 00 00 00 0A <span className="text-ok">C5 CD</span>
          </DataWell>
          <p>
            Zum Prüfen eines empfangenen Telegramms geben Sie es mit CRC ein: Ist
            es fehlerfrei, ergibt CRC-16/MODBUS genau 0x0000.
          </p>
        </Section>

        <Section title="Fünf Werte legen eine CRC fest">
          <p>
            Die <strong className="font-medium text-ink">Breite</strong> ist die Zahl der
            Bits, das <strong className="font-medium text-ink">Polynom</strong> der
            Divisor. Der <strong className="font-medium text-ink">Startwert</strong> steht
            zu Beginn im Register. <strong className="font-medium text-ink">RefIn und
            RefOut</strong> spiegeln die Bits jedes Eingabebytes und des Ergebnisses,{" "}
            <strong className="font-medium text-ink">XorOut</strong> wird am Ende
            verknüpft. Steht in einer Anleitung ein Polynom wie 0xA001, ist es schon
            gespiegelt: Hier gehört dann 0x8005 hinein, mit RefIn und RefOut. Der
            Rechner weist darauf hin, wenn Sie die gespiegelte Form eingeben.
          </p>
        </Section>

        <AdSlot id="custom-crc-de-content" />

        <Section title="Alle Modelle mit Prüfwert">
          <p>
            Der Prüfwert ist die CRC des ASCII-Textes <code>123456789</code>. Liefert
            Ihr eigener Code diesen Wert, stimmt das Modell. Namen und Werte folgen
            dem RevEng-Katalog; die automatischen Tests dieser Website vergleichen sie
            bei jeder Änderung.
          </p>
          <CrcModels locale="de" />
        </Section>

        <Section title="C-Code für Modbus RTU">
          <CodeSnippet language="C" code={C_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools locale="de" slugs={["crc-identifier", "modbus-frame-decoder", "autosar-e2e"]} />
      </ToolShell>
    </>
  );
}
