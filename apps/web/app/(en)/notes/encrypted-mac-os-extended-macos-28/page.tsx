import type { Metadata } from "next";
import { Callout, H2, NoteShell, P, Quoted } from "@/components/notes/NoteShell";
import { JsonLd, noteJsonLd } from "@/lib/jsonld";
import { noteBySlug } from "@/content/notes";

const NOTE = noteBySlug("encrypted-mac-os-extended-macos-28")!;
const EN = `/notes/${NOTE.slug}/`;
const LINK = "text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink";
const STEPS = "mt-4 list-decimal space-y-2 pl-6 text-[15px] leading-7 text-body";

export const metadata: Metadata = {
  alternates: { canonical: EN, languages: { en: EN, de: `/de${EN}`, "x-default": EN } },
  title: NOTE.title,
  description: NOTE.description,
  openGraph: { url: EN, images: [`/og/note-${NOTE.slug}.png`], siteName: "TestBench.tools", type: "article", publishedTime: NOTE.published },
};

export default function Page() {
  return (
    <>
      <JsonLd data={noteJsonLd(NOTE)} />
      <NoteShell slug={NOTE.slug}>
        <Callout>
          Your Mac can still read these disks today, up to and including macOS 27. Use that:
          check your disks, then convert them or copy the files. The programs for this are on
          the Mac already and are free. Do it before you install macOS 28.
        </Callout>

        <P>
          Apple has not named a date for macOS 28. A new version has come every autumn, so
          autumn 2027 is likely. Disks that are not encrypted are not affected: macOS 28 still
          opens them. Encrypted disks in Apple&apos;s newer format, APFS, are fine too.
        </P>

        <H2>Check your disks</H2>
        <ol className={STEPS}>
          <li>Connect the disk and enter its password.</li>
          <li>Open Disk Utility. In the menu bar, choose View, then Show Only Volumes.</li>
          <li>Select the disk&apos;s name on the left and read the line under its name on the right.</li>
        </ol>
        <P>If the line contains both “Mac OS Extended” and “Encrypted”, the disk is affected. For example:</P>
        <Quoted>CoreStorage Logical Volume • Mac OS Extended (Case-sensitive, Journaled, Encrypted)</Quoted>
        <P>
          Check every disk you own, also the ones in the drawer. Your Mac may warn you about a disk
          that is connected, but it cannot know about the others.
        </P>

        <H2>An ordinary disk: convert it</H2>
        <P>
          First copy what you cannot afford to lose to another place. Then, in Disk Utility, select
          the disk as above, choose Edit, then Convert to APFS, and confirm. The files stay on the
          disk, and it stays encrypted.
        </P>
        <P>
          If a Mac with a system older than macOS 10.13 must read the disk too, decrypt it instead,
          because such a Mac cannot open APFS. Control-click the disk in the Finder, choose Decrypt
          and enter the password. This can take many hours. The disk is then no longer protected by
          a password.
        </P>

        <H2>A Time Machine disk: copy the files you want</H2>
        <P>
          Apple says that neither converting nor decrypting works for encrypted Time Machine backup
          disks. The old backups cannot be moved into the new format. You have two free choices, and
          it is best to use both.
        </P>
        <P>
          <strong>Copy the files.</strong> Restore them with Time Machine, or open the disk in the
          Finder and go to Backups.backupdb, then your Mac&apos;s name, then a date. Copy what you need
          to another disk. Each date looks like a full backup, but the dates share all files that did
          not change. If you copy several dates, those files are stored several times. The latest date,
          plus anything you deleted later, is usually enough.
        </P>
        <P>
          <strong>Keep the disk, and a Mac that can read it.</strong> A Mac that stays on macOS 27 or
          older still opens it. Hard disks do not last forever, so do not let this be the only copy of
          something important.
        </P>
        <P>
          For new backups, use another disk and let Time Machine set it up. Erase the old disk only
          when you are sure that nothing on it is missing elsewhere.
        </P>

        <H2>Do not rely on an image of the disk</H2>
        <P>
          It seems a good idea to copy the whole disk into one image file and keep that. We tried it
          with a test disk on macOS 27.2.1 in December 2026: the Mac called the disk incompatible
          and did not open it. Copy the files themselves.
        </P>
        <P>
          This is about a copy of a whole encrypted disk. Whether the encrypted images that Disk
          Utility makes are affected as well, Apple does not say.
        </P>

        <H2>If your Mac already has macOS 28</H2>
        <P>
          The files are still on the disk. Connect it to a Mac with macOS 27 or older and copy them
          there. If a Mac offers to initialize the disk, do not accept: that erases it. People who are
          used to the command line can also read such disks on Linux with the free program{" "}
          <a href="https://github.com/libyal/libfvde" rel="noopener" className={LINK}>libfvde</a>.
        </P>

        <H2>Sources</H2>
        <ul className="mt-4 list-disc space-y-2 pl-6 text-[15px] leading-7 text-body">
          <li>
            <a href="https://support.apple.com/en-us/125615" rel="noopener" className={LINK}>Apple: About support for encrypted Mac OS Extended disks in macOS 28 or later</a>
          </li>
          <li>
            <a href="https://support.apple.com/guide/mac-help/mh11422/mac" rel="noopener" className={LINK}>Apple: Restore files with Time Machine</a>
          </li>
          <li>
            <a href="https://eclecticlight.co/2026/06/17/what-to-do-with-your-encrypted-hfs-disks/" rel="noopener" className={LINK}>The Eclectic Light Company: What to do with your encrypted HFS+ disks</a>
          </li>
        </ul>
        <P>Checked on 25 December 2026. macOS 28 is not out yet, so details can still change.</P>
      </NoteShell>
    </>
  );
}
