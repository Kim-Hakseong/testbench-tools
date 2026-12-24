// "On site without a laptop?" card: one quiet line pointing a tool page to the
// TECHSENSE iPhone/iPad app that solves the same problem in the field.
// The link goes through /go/<key>?src=<page>, a redirect Worker that only adds
// one to a daily counter (no cookies, no addresses). English pages, and the
// mail page also in German. The Mac apps link straight to the App Store, once
// content/store-links.json has their link; until then they show nothing.
import store from "@/content/store-links.json";

interface AppEntry {
  key: string;
  name: string;
  text: string;
  heading?: string;
  link?: string;
  /** Counted as this page, where that is not the slug. */
  src?: string;
  /** Direct App Store link, for apps the redirect does not know. Empty: no card. */
  href?: string;
  /** Our own page about the app. */
  more?: { href: string; label: string };
}

const VIEWER: AppEntry = {
  key: "testbench-viewer",
  name: "TestBench Viewer",
  text: "Need to open a TDMS file where no PC with LabVIEW is around? TestBench Viewer reads TDMS files on iPhone and iPad: groups, channels, properties, a zoomable plot and CSV export.",
};

const REGISTER: AppEntry = {
  key: "register-pocket",
  name: "Register Pocket",
  text: "Need to read Modbus registers at the machine without the laptop? Register Pocket reads, records and (behind a lock) writes Modbus TCP registers from iPhone and iPad.",
};

const MAIL = { key: "msg-eml-viewer", name: "MSG/EML Viewer" };

const MAIL_EN: AppEntry = {
  ...MAIL,
  heading: "On an iPhone or iPad?",
  text: "Our app MSG/EML Viewer opens the same files there. Opening mails, previewing attachments and saving an attachment are free; saving all of them at once and a few other extras are a one-time purchase.",
  more: { href: "/apps/msg-eml-viewer/", label: "Help and more about the app" },
};

const MAIL_DE: AppEntry = {
  ...MAIL,
  heading: "Auf dem iPhone oder iPad?",
  text: "Unsere App MSG/EML Viewer öffnet dort dieselben Dateien. Mails öffnen, Anhänge ansehen und einzeln speichern ist kostenlos; alle Anhänge auf einmal zu speichern und einige weitere Extras gibt es als einmaligen Kauf.",
  link: "im App Store",
  src: "winmail-dat-opener-de",
  more: { href: "/de/apps/msg-eml-viewer/", label: "Hilfe und mehr zur App" },
};

const ROWHATCH: AppEntry = {
  key: "rowhatch",
  name: "Rowhatch",
  heading: "On a Mac?",
  text: "Our app Rowhatch opens the same files on a Mac. Browsing, sorting and filtering are free; exporting every row to Excel, CSV, JSON or SQL is a one-time purchase.",
  link: "in the Mac App Store",
  href: store.rowhatch,
  more: { href: "/apps/rowhatch/", label: "Help and more about the app" },
};

const BARHATCH: AppEntry = {
  key: "barhatch",
  name: "Barhatch",
  heading: "Making codes on a Mac?",
  text: "Our app Barhatch makes GS1-128, GS1 DataMatrix, EAN and QR codes as print files, and sheets of labels from a list. The first 3 codes are free; after that it is a one-time purchase.",
  link: "in the Mac App Store",
  href: store.barhatch,
  more: { href: "/apps/barhatch/", label: "Help and more about the app" },
};

const BY_SLUG: Record<string, AppEntry> = {
  "tdms-viewer": VIEWER,
  "tdms-to-csv": VIEWER,
  "modbus-address-converter": REGISTER,
  "modbus-frame-decoder": REGISTER,
  "crc-16-modbus": REGISTER,
  "winmail-dat-opener": MAIL_EN,
  "mdb-viewer": ROWHATCH,
  "gs1-barcode-decoder": BARHATCH,
};

/** Pages that place the card themselves, right under the tool. */
export const CARD_IN_PAGE = new Set(["winmail-dat-opener", "mdb-viewer", "gs1-barcode-decoder"]);

export function AppCard({ slug, locale = "en" }: { slug: string; locale?: "en" | "de" }) {
  const entry = locale === "de" && slug === "winmail-dat-opener" ? MAIL_DE : BY_SLUG[slug];
  if (!entry || entry.href === "") return null;
  return (
    <aside className="mt-6 rounded-card border border-line-soft bg-surface p-4" data-app-card={entry.key}>
      <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-mute">{entry.heading ?? "On site without a laptop?"}</div>
      <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-body">
        {entry.text}{" "}
        <a
          href={entry.href ?? `/go/${entry.key}?src=${entry.src ?? slug}`}
          rel="nofollow noopener"
          className="font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink"
        >
          {entry.name} {entry.link ?? "on the App Store"} →
        </a>{" "}
        <span className="text-mute">{locale === "de" ? "Von TECHSENSE." : "By TECHSENSE."}</span>
      </p>
      {entry.more && (
        <p className="mt-2 text-[14px]">
          <a href={entry.more.href} className="text-body underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink">
            {entry.more.label}
          </a>
        </p>
      )}
    </aside>
  );
}
