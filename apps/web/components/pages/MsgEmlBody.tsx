import Link from "next/link";
import type { Metadata } from "next";
import { Faq, Section } from "@/components/tool/AeoBlocks";
import { MSG_EML, MSG_EML_LANGS, MSG_EML_PRO_USD, MSG_EML_STORE, msgEmlPath, type MsgEmlLang } from "@/content/msg-eml-page";
import { JsonLd, storeAppJsonLd } from "@/lib/jsonld";

const NAME = "MSG/EML Viewer";
const DIR = "/apps/msg-eml-viewer";
const LINK = "text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink";
const card = (lang: MsgEmlLang) => `/og/msg-eml-viewer${lang === "en" ? "" : `-${lang}`}.png`;

export function msgEmlMetadata(lang: MsgEmlLang): Metadata {
  const t = MSG_EML[lang];
  const url = msgEmlPath(lang);
  return {
    title: { absolute: t.title },
    description: t.description,
    alternates: {
      canonical: url,
      languages: { ...Object.fromEntries(MSG_EML_LANGS.map((l) => [l, msgEmlPath(l)])), "x-default": msgEmlPath("en") },
    },
    openGraph: { url, images: [card(lang)], siteName: "TestBench.tools", locale: t.ogLocale, title: t.title, description: t.cardDescription, type: "website" },
  };
}

export function MsgEmlBody({ lang }: { lang: MsgEmlLang }) {
  const t = MSG_EML[lang];
  // The app has no French, Italian or Spanish, so those pages show it in English.
  const shots = lang === "de" || lang === "ja" ? lang : "en";
  const apps = lang === "de" || lang === "ja" ? `/${lang}/apps/` : "/apps/";

  return (
    <article className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6">
      <JsonLd
        data={storeAppJsonLd({
          name: NAME,
          description: t.description,
          url: msgEmlPath(lang),
          lang,
          image: `${DIR}/icon.png`,
          storeUrl: MSG_EML_STORE,
          operatingSystem: "iOS 17.0 or later, iPadOS 17.0 or later",
          category: "BusinessApplication",
          proPriceUsd: MSG_EML_PRO_USD,
          faqs: t.faqs,
        })}
      />
      <nav aria-label="Breadcrumb" className="font-mono text-xs text-mute">
        <Link href={apps} className="transition-colors hover:text-body">
          Apps
        </Link>
        <span className="mx-1.5">/</span>
        <span>{NAME}</span>
      </nav>

      <div className="mt-6 flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${DIR}/icon.png`} width={72} height={72} alt="" className="shrink-0 rounded-2xl border border-line-soft" />
        <h1 className="text-4xl sm:text-5xl">{NAME}</h1>
      </div>
      <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-body">{t.lead}</p>
      <p className="mt-5">
        <a
          href={`/go/msg-eml-viewer?src=msg-eml-page-${lang}`}
          rel="nofollow noopener"
          className="inline-block rounded-btn bg-ink px-4 py-2 text-sm font-medium text-canvas transition hover:opacity-90 active:scale-[0.98]"
        >
          {t.store}
        </a>
      </p>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-mute">{t.terms}</p>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {MSG_EML_LANGS.filter((l) => l !== lang).map((l) => (
          <a key={l} href={msgEmlPath(l)} hrefLang={l} lang={l} className="text-mute underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink">
            {MSG_EML[l].label}
          </a>
        ))}
      </p>

      <div className="mt-8 flex snap-x gap-4 overflow-x-auto pb-3" tabIndex={0} role="group" aria-label={t.shotsLabel}>
        {(["winmail", "msg", "headers"] as const).map((name, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={name}
            src={`${DIR}/${shots}-${name}.webp`}
            width={560}
            height={1215}
            alt={t.shots[i]}
            className="h-auto w-[240px] shrink-0 snap-start rounded-3xl border border-line-strong sm:w-[256px]"
          />
        ))}
      </div>

      <Section title={t.opens.title}>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[8rem_1fr]">
          {t.opens.items.map((i) => (
            <div key={i.name} className="sm:contents">
              <dt className="font-mono text-[13px] leading-6 text-ink">{i.name}</dt>
              <dd>{i.text}</dd>
            </div>
          ))}
        </dl>
        <p>{t.opens.not}</p>
      </Section>

      <Section title={t.plans.title}>
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            { name: t.plans.free, items: t.plans.freeItems },
            { name: t.plans.pro, items: t.plans.proItems },
          ].map((p) => (
            <div key={p.name} className="rounded-card border border-line-soft bg-surface p-5">
              <h3 className="text-base font-medium text-ink">{p.name}</h3>
              <ul className="mt-3 list-disc space-y-2 pl-5">
                {p.items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p>{t.plans.price}</p>
      </Section>

      <Section title={t.help.title}>
        {t.help.cases.map((c) => (
          <div key={c.title} className="pt-3">
            <h3 className="text-base font-medium text-ink">{c.title}</h3>
            <ol className="mt-2 list-decimal space-y-2 pl-5">
              {c.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <p className="mt-2">{c.after}</p>
          </div>
        ))}
        <p className="pt-3">
          {t.sender.before}{" "}
          <a href={t.sender.href} className={LINK}>
            {t.sender.link}
          </a>
        </p>
      </Section>

      <Faq items={t.faqs} title={t.faqTitle} />

      <Section title={t.privacy.title}>
        <p>{t.privacy.text}</p>
        <p>
          <a href={t.privacy.href} className={LINK}>
            {t.privacy.link}
          </a>
        </p>
      </Section>

      <Section title={t.web.title}>
        <p>
          {t.web.text}{" "}
          <a href={t.web.href} className={LINK}>
            {t.web.link}
          </a>
        </p>
      </Section>

      <Section title={t.contact.title}>
        <p>
          {t.contact.before}{" "}
          <a href="mailto:contact@testbench.tools?subject=MSG%2FEML%20Viewer" className={LINK}>
            contact@testbench.tools
          </a>
          {lang === "ja" ? "" : ". "}
          {lang === "ja" && <br />}
          {t.contact.after}
        </p>
      </Section>

      <p className="mt-12 border-t border-line-soft pt-5 text-sm leading-6 text-mute">{t.trademark}</p>
    </article>
  );
}
