// Small "custom build" notice under a tool. The link goes through /hire/go?src=<slug>, a
// Worker that only adds one to a daily counter and redirects to the Contact form.
// Operator: TECHSENSE. Shown on selected tool pages only.
import { CB } from "@/content/custom-build";

const SLUGS = {
  en: new Set([
    "crc-16-ccitt",
    "adc-calculator",
    "arinc-429-decoder",
    "crc-8",
    "measurement-accuracy",
    "two-point-calibration",
    "thermocouple-calculator",
    "custom-crc",
    "ntc-thermistor-calculator",
    "crc-identifier",
    "pt100-calculator",
    "mil-1553-command-word",
    "plc-analog-scaling",
    "hex-srec-bin",
    "q-format",
    "endianness-converter",
    "can-bit-timing",
    "bcd-converter",
    "mtbf-calculator",
  ]),
  ko: new Set(["adc-calculator", "pt100-calculator"]),
};

export function CustomBuildCta({ slug, locale }: { slug: string; locale: "en" | "ko" }) {
  if (!SLUGS[locale].has(slug)) return null;
  const t = CB[locale];
  // The MTBF calculator offers a written report instead of a custom tool (English page only).
  const report = slug === "mtbf-calculator" ? CB.en.report : null;
  return (
    <aside className="mt-4 rounded-card border border-line-soft bg-surface p-4" data-custom-build-cta={slug}>
      <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-mute">{report?.heading ?? t.heading}</div>
      <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-body">{report?.core ?? t.core}</p>
      <p className="mt-2 max-w-2xl text-[13px] leading-snug text-mute">
        {report?.note ?? `${t.notOffered} ${t.delivery}`} {t.operator}
      </p>
      {report && (
        <p className="mt-2 text-[14px]">
          <a href={report.sampleHref} className="text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink">
            {report.sample}
          </a>
        </p>
      )}
      <p className="mt-2 text-[14px]">
        <a
          href={`/hire/go?src=${slug}&lang=${locale}`}
          rel="nofollow noopener"
          className="font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink"
        >
          {report?.link ?? t.toolLink}
        </a>
      </p>
    </aside>
  );
}
