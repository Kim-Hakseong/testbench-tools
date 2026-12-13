// "On site without a laptop?" card: one quiet line pointing a tool page to the
// TECHSENSE iPhone/iPad app that solves the same problem in the field.
// The link goes through /go/<key>?src=<page>, a redirect Worker that only adds
// one to a daily counter (no cookies, no addresses). English pages only.

interface AppEntry {
  key: string;
  name: string;
  text: string;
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

const BY_SLUG: Record<string, AppEntry> = {
  "tdms-viewer": VIEWER,
  "tdms-to-csv": VIEWER,
  "modbus-address-converter": REGISTER,
  "modbus-frame-decoder": REGISTER,
  "crc-16-modbus": REGISTER,
};

export function AppCard({ slug }: { slug: string }) {
  const entry = BY_SLUG[slug];
  if (!entry) return null;
  return (
    <aside className="mt-6 rounded-card border border-line-soft bg-surface p-4" data-app-card={entry.key}>
      <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-mute">On site without a laptop?</div>
      <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-body">
        {entry.text}{" "}
        <a
          href={`/go/${entry.key}?src=${slug}`}
          rel="nofollow noopener"
          className="font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink"
        >
          {entry.name} on the App Store →
        </a>{" "}
        <span className="text-mute">By TECHSENSE.</span>
      </p>
    </aside>
  );
}
