import { APPLE_APPS, APPLE_TEXT } from "@/content/apple-apps";
import type { SiteLocale } from "@/content/i18n";

/** The part of /apps/ with our apps in Apple's App Store, below the Windows programs. */
export function AppleApps({ locale }: { locale: SiteLocale }) {
  const t = APPLE_TEXT[locale];
  const src = locale === "en" ? "apps" : `apps-${locale}`;
  return (
    <section id="app-store" className="mt-12 border-t border-line-soft pt-8">
      <h2 className="tb-display text-3xl">{t.heading}</h2>
      <p className="mt-3 max-w-2xl text-[15px] text-mute">{t.intro}</p>
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {APPLE_APPS.map((app) => {
          const page = app.page && (app.page[locale] ?? app.page.en);
          const note = [app.limit && t.limit[app.limit], app.notChina && locale === "zh" && t.notChina].filter(Boolean).join(" ");
          return (
            <div
              key={app.key}
              data-apple-app={app.key}
              className="flex flex-col rounded-card border border-line-soft bg-surface p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-line-strong"
            >
              <h3 className="tb-display text-2xl">
                {page ? (
                  <a href={page} className="transition-colors hover:text-ink">
                    {app.name}
                  </a>
                ) : (
                  app.name
                )}
              </h3>
              <p className="mt-2 text-sm text-mute">{app.text[locale]}</p>
              <p className="mt-3 font-mono text-xs text-mute">
                {app.platforms} · {t.terms[app.terms]}
              </p>
              {note && <p className="mt-2 text-xs text-body">{note}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-4">
                <a
                  href={app.href.startsWith("/go/") ? `${app.href}?src=${src}` : app.href}
                  rel="nofollow noopener"
                  aria-label={`${app.name}: ${t.button}`}
                  className="inline-flex items-center rounded-btn border border-line-strong px-3.5 py-1.5 text-sm font-medium text-ink transition-colors hover:border-mute"
                >
                  {t.button}
                </a>
                {page && (
                  <a href={page} className="text-sm text-body underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink">
                    {t.more}
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
