// Priced jobs under the MTBF calculator. Links go through /hire/go?src=<name>, the same
// daily click counter as the other custom-build notices.
import { MTBF_OFFERS } from "@/content/mtbf-offers";

const linkCls = "text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink";

export function MtbfOffers({ locale }: { locale: "en" | "ko" }) {
  const t = MTBF_OFFERS[locale];
  return (
    <aside className="mt-4 rounded-card border border-line-soft bg-surface p-4" data-custom-build-cta="mtbf-calculator">
      <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-mute">{t.heading}</div>
      <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-body">{t.free}</p>
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        {t.offers.map((o) => (
          <section key={o.src} className="flex min-w-0 flex-col rounded-card border border-line-strong p-3" data-offer={o.src}>
            <h2 className="text-[15px] font-medium text-ink">{o.name}</h2>
            <p className="mt-1 font-mono text-[15px] text-ink">{o.price}</p>
            <dl className="mt-2 space-y-2 text-[13px] leading-snug text-body">
              {(["get", "need", "days", "scope"] as const).map((k) => (
                <div key={k}>
                  <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-mute">{t.labels[k]}</dt>
                  <dd className="mt-0.5">{o[k]}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-auto space-y-2 pt-3 text-[14px]">
              {"sample" in o && (
                <p>
                  <a href={o.sampleHref} className={linkCls}>
                    {o.sample}
                  </a>
                </p>
              )}
              <p>
                <a href={`/hire/go?src=${o.src}&lang=${locale}`} rel="nofollow noopener" className={`font-medium ${linkCls}`}>
                  {o.link}
                </a>
              </p>
            </div>
          </section>
        ))}
      </div>
      <p className="mt-3 max-w-2xl text-[13px] leading-snug text-mute">{t.order}</p>
    </aside>
  );
}
