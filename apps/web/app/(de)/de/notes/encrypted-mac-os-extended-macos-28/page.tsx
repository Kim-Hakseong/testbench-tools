import type { Metadata } from "next";
import { Callout, H2, NoteShell, P, Quoted } from "@/components/notes/NoteShell";
import { JsonLd, noteJsonLd } from "@/lib/jsonld";
import { noteBySlug } from "@/content/notes";

const NOTE = noteBySlug("encrypted-mac-os-extended-macos-28")!;
const TEXT = NOTE.de!;
const EN = `/notes/${NOTE.slug}/`;
const LINK = "text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink";
const STEPS = "mt-4 list-decimal space-y-2 pl-6 text-[15px] leading-7 text-body";

export const metadata: Metadata = {
  alternates: { canonical: `/de${EN}`, languages: { en: EN, de: `/de${EN}`, "x-default": EN } },
  title: TEXT.title,
  description: TEXT.description,
  openGraph: { url: `/de${EN}`, images: [`/og/note-${NOTE.slug}-de.png`], siteName: "TestBench.tools", locale: "de_DE", type: "article", publishedTime: NOTE.published },
};

export default function Page() {
  return (
    <>
      <JsonLd data={noteJsonLd(NOTE, "de")} />
      <NoteShell slug={NOTE.slug} locale="de">
        <Callout>
          Heute kann Ihr Mac diese Festplatten noch lesen, bis einschließlich macOS 27. Nutzen Sie
          das: Prüfen Sie Ihre Festplatten, dann konvertieren Sie sie oder kopieren die Dateien. Die
          Programme dafür sind auf dem Mac schon vorhanden und kostenlos. Erledigen Sie es, bevor Sie
          macOS 28 installieren.
        </Callout>

        <P>
          Apple hat für macOS 28 noch kein Datum genannt. Bisher kam jeden Herbst eine neue Version,
          wahrscheinlich ist also der Herbst 2027. Unverschlüsselte Festplatten sind nicht betroffen,
          macOS 28 öffnet sie weiterhin. Dasselbe gilt für verschlüsselte Festplatten in Apples neuerem
          Format APFS.
        </P>

        <H2>Festplatten prüfen</H2>
        <ol className={STEPS}>
          <li>Schließen Sie die Festplatte an und geben Sie ihr Passwort ein.</li>
          <li>Öffnen Sie das Festplattendienstprogramm. Wählen Sie in der Menüleiste „Darstellung“ und dann „Nur Volumes anzeigen“.</li>
          <li>Klicken Sie links auf den Namen der Festplatte und lesen Sie rechts die Zeile unter dem Namen.</li>
        </ol>
        <P>Stehen dort sowohl „Mac OS Extended“ als auch „Verschlüsselt“, ist die Festplatte betroffen. Ein Beispiel:</P>
        <Quoted>CoreStorage Logical Volume • Mac OS Extended (Case-sensitive, Journaled, Encrypted)</Quoted>
        <P>
          Prüfen Sie alle Festplatten, auch die in der Schublade. Vor einer angeschlossenen Festplatte
          warnt der Mac möglicherweise von selbst, von den anderen weiß er nichts.
        </P>

        <H2>Eine gewöhnliche Festplatte: konvertieren</H2>
        <P>
          Kopieren Sie zuerst an einen anderen Ort, was nicht verloren gehen darf. Wählen Sie dann im
          Festplattendienstprogramm die Festplatte wie oben aus, klicken Sie auf „Bearbeiten“ und „In
          APFS konvertieren“ und bestätigen Sie. Die Dateien bleiben auf der Festplatte, und sie bleibt
          verschlüsselt.
        </P>
        <P>
          Soll auch ein Mac mit einem System vor macOS 10.13 die Festplatte lesen, entschlüsseln Sie sie
          stattdessen, denn ein solcher Mac kann APFS nicht öffnen. Klicken Sie im Finder mit gedrückter
          ctrl-Taste auf die Festplatte, wählen Sie „Entschlüsseln“ und geben Sie das Passwort ein. Das
          kann viele Stunden dauern. Danach schützt kein Passwort mehr die Festplatte.
        </P>

        <H2>Eine Time-Machine-Festplatte: die wichtigen Dateien kopieren</H2>
        <P>
          Verschlüsselte Backup-Festplatten von Time Machine lassen sich laut Apple weder konvertieren
          noch entschlüsseln. Die alten Backups können nicht in das neue Format umziehen. Kostenlos
          bleiben zwei Wege, am besten gehen Sie beide.
        </P>
        <P>
          <strong>Dateien kopieren.</strong> Stellen Sie sie mit Time Machine wieder her, oder öffnen Sie
          die Festplatte im Finder und dort den Ordner Backups.backupdb, dann den Namen Ihres Mac, dann
          ein Datum. Kopieren Sie, was Sie brauchen, auf eine andere Festplatte. Jedes Datum sieht aus wie
          ein vollständiges Backup, unveränderte Dateien teilen sich die Backups aber. Kopieren Sie mehrere
          Daten, werden diese Dateien mehrfach gespeichert. Meist genügt das letzte Datum und dazu das, was
          Sie später gelöscht haben.
        </P>
        <P>
          <strong>Die Festplatte behalten, und einen Mac, der sie lesen kann.</strong> Ein Mac, der bei
          macOS 27 oder älter bleibt, öffnet sie weiterhin. Festplatten halten nicht ewig, deshalb sollte
          dort nicht die einzige Kopie von etwas Wichtigem liegen.
        </P>
        <P>
          Nehmen Sie für neue Backups eine andere Festplatte und lassen Sie Time Machine sie einrichten.
          Löschen Sie die alte erst, wenn Sie sicher sind, dass nichts davon anderswo fehlt.
        </P>

        <H2>Verlassen Sie sich nicht auf ein Image der Festplatte</H2>
        <P>
          Naheliegend wäre, die ganze Festplatte in eine einzige Image-Datei zu kopieren und diese
          aufzuheben. Wir haben das im Dezember 2026 unter macOS 27.2.1 mit einer Testfestplatte versucht:
          Der Mac stufte sie als inkompatibel ein und öffnete sie nicht. Kopieren Sie die Dateien selbst.
        </P>
        <P>
          Das gilt für die Kopie einer ganzen verschlüsselten Festplatte. Ob auch die verschlüsselten Images
          betroffen sind, die das Festplattendienstprogramm erstellt, sagt Apple nicht.
        </P>

        <H2>Wenn auf Ihrem Mac schon macOS 28 läuft</H2>
        <P>
          Die Dateien sind noch auf der Festplatte. Schließen Sie sie an einen Mac mit macOS 27 oder älter an
          und kopieren Sie die Dateien dort. Bietet ein Mac an, die Festplatte zu initialisieren, lehnen Sie
          ab: Dabei wird sie gelöscht. Wer mit der Kommandozeile umgehen kann, liest solche Festplatten auch
          unter Linux mit dem kostenlosen Programm{" "}
          <a href="https://github.com/libyal/libfvde" hrefLang="en" rel="noopener" className={LINK}>libfvde</a>.
        </P>

        <H2>Quellen</H2>
        <ul className="mt-4 list-disc space-y-2 pl-6 text-[15px] leading-7 text-body">
          <li>
            <a href="https://support.apple.com/de-de/125615" rel="noopener" className={LINK}>Apple: Informationen zur Unterstützung verschlüsselter Mac OS Extended-Laufwerke in macOS 28 oder neuer</a>
          </li>
          <li>
            <a href="https://support.apple.com/de-de/guide/mac-help/mh11422/mac" rel="noopener" className={LINK}>Apple: Dateien mit Time Machine wiederherstellen</a>
          </li>
          <li>
            <a href="https://eclecticlight.co/2026/06/17/what-to-do-with-your-encrypted-hfs-disks/" hrefLang="en" rel="noopener" className={LINK}>The Eclectic Light Company: What to do with your encrypted HFS+ disks (englisch)</a>
          </li>
        </ul>
        <P>Geprüft am 25. Dezember 2026. macOS 28 ist noch nicht erschienen, Einzelheiten können sich ändern.</P>
      </NoteShell>
    </>
  );
}
