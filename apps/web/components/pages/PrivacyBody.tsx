import { PRIVACY, type SiteLocale } from "@/content/i18n";
import { CB } from "@/content/custom-build";
import { MSG_EML_PRIVACY } from "@/content/app-privacy";

export function PrivacyBody({ locale }: { locale: SiteLocale }) {
  const t = PRIVACY[locale];
  const app = MSG_EML_PRIVACY[locale];
  return (
    <div className="mx-auto max-w-3xl px-4 pb-16 pt-8 sm:px-6">
      <h1 className="text-4xl sm:text-5xl">{t.h1}</h1>
      <div className="mt-6 space-y-4 text-[15px] leading-relaxed text-body">
        <p className="font-mono text-xs text-mute">{t.updated}</p>
        {t.sections.map((s) => (
          <div key={s.heading}>
            <h2 className="tb-display pt-2 text-2xl">{s.heading}</h2>
            <p className="mt-2">{s.body}</p>
          </div>
        ))}
        {(locale === "en" || locale === "ko") && (
          <div>
            <h2 className="tb-display pt-2 text-2xl">{CB[locale].privacy.heading}</h2>
            <p className="mt-2">{CB[locale].privacy.body}</p>
          </div>
        )}
        <section id="msg-eml-viewer">
          <h2 className="tb-display pt-2 text-2xl">{app.heading}</h2>
          <p className="mt-2">{app.body}</p>
          {app.sections.map((s) => (
            <div key={s.heading}>
              <h3 className="mt-4 font-medium text-ink">{s.heading}</h3>
              <p className="mt-1">{s.body}</p>
            </div>
          ))}
        </section>
        <h2 className="tb-display pt-2 text-2xl">{t.contactHeading}</h2>
        <p>
          {t.contactBefore}
          <a
            href="mailto:contact@testbench.tools"
            className="font-mono underline decoration-line-strong underline-offset-4"
          >
            contact@testbench.tools
          </a>
        </p>
      </div>
    </div>
  );
}
