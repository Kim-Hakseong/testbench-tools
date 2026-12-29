import type { FaqItem } from "@/components/tool/AeoBlocks";
import { LOCALE_PREFIX, type SiteLocale } from "@/content/i18n";
import type { NoteMeta } from "@/content/notes";
import { TOOLS } from "@/content/tools-meta";

const SITE = "https://testbench.tools";

// Brand-scoped public repositories — used as schema.org sameAs so search and
// AI engines resolve the site and its open source to a single entity. Kept as
// the brand-named repos (not a personal profile) so the asset stays portable.
export const GITHUB_REPOS = [
  "https://github.com/Kim-Hakseong/testbench-tools",
  "https://github.com/Kim-Hakseong/testbench-frameterm",
  "https://github.com/Kim-Hakseong/testbench-modbus-workbench",
  "https://github.com/Kim-Hakseong/testbench-tdms-converter",
];

/** Site-wide Organization node — carries sameAs to the GitHub repositories. */
export function siteJsonLd(): object[] {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "TestBench.tools",
      url: SITE,
      logo: `${SITE}/icon.svg`,
      description:
        "Free, 100% client-side micro-tools for test & measurement, embedded and industrial-automation engineers.",
      sameAs: GITHUB_REPOS,
    },
  ];
}

/** SoftwareApplication + FAQPage + BreadcrumbList JSON-LD for a tool page (PRD §4). */
export function toolJsonLd(opts: {
  name: string;
  description: string;
  slug: string;
  faqs: FaqItem[];
  locale?: "en" | "ko" | "de" | "ja";
  category?: string;
}): object[] {
  const url = `${SITE}${LOCALE_PREFIX[opts.locale ?? "en"]}tools/${opts.slug}/`;
  // `@id` and `mainEntityOfPage` state, in the structured data itself, which URL
  // this content belongs to. Added 2026-08-24: three tool pages had been assigned
  // a scraper's domain as their Google-selected canonical, so every self-reference
  // the page can carry is worth carrying — the <link rel="canonical"> alone was
  // not enough to keep the original attributed to us.
  const tool = TOOLS.find((t) => t.slug === opts.slug);
  const crumb = (opts.locale === "ko" ? tool?.koName : opts.locale === "de" ? tool?.deName : opts.locale === "ja" ? tool?.jaName : undefined) ?? opts.name;
  return [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: { en: "Tools", ko: "툴", de: "Tools", ja: "ツール" }[opts.locale ?? "en"], item: `${SITE}${LOCALE_PREFIX[opts.locale ?? "en"]}` },
        { "@type": "ListItem", position: 2, name: crumb, item: url },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "@id": url,
      name: opts.name,
      description: opts.description,
      url,
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
      publisher: { "@type": "Organization", name: "TestBench.tools", url: SITE },
      applicationCategory: opts.category ?? "DeveloperApplication",
      operatingSystem: "Any (web browser)",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
      mainEntity: opts.faqs.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];
}

/**
 * SoftwareApplication node for a desktop app's detail page.
 *
 * Added 2026-08-31: these pages carried no page-level structured data at all —
 * only the site-wide Organization node — and two of them (ja/zh Modbus
 * Workbench) had been assigned a scraper's domain as their Google-selected
 * canonical, the same way three tool pages were a week earlier. Tool pages
 * already say which URL they belong to; the download pages did not, so they say
 * it now. Every value comes from content/links.json, so nothing here is a claim
 * the download page does not already make.
 */
export function appJsonLd(opts: {
  name: string;
  description: string;
  slug: string;
  locale: SiteLocale;
  platforms: string[];
  version?: string;
  downloadUrl?: string;
  repo?: string;
  sizeMb?: number;
}): object[] {
  const url = `${SITE}${LOCALE_PREFIX[opts.locale]}apps/${opts.slug}/`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "@id": url,
      name: opts.name,
      description: opts.description,
      url,
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
      applicationCategory: "DeveloperApplication",
      operatingSystem: opts.platforms.join(", "),
      ...(opts.version ? { softwareVersion: opts.version.replace(/^v/, "") } : {}),
      ...(opts.downloadUrl ? { downloadUrl: opts.downloadUrl } : {}),
      ...(opts.sizeMb ? { fileSize: `${opts.sizeMb} MB` } : {}),
      ...(opts.repo ? { codeRepository: opts.repo } : {}),
      license: "https://opensource.org/licenses/MIT",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@type": "Organization", name: "TestBench.tools", url: SITE },
    },
  ];
}

/**
 * SoftwareApplication + FAQPage for an app sold in the App Store. No rating is
 * given: the app has none yet, and none may be invented here.
 */
export function storeAppJsonLd(opts: {
  name: string;
  description: string;
  url: string;
  lang: string;
  image: string;
  storeUrl: string;
  operatingSystem: string;
  category: string;
  proPriceUsd: string;
  faqs: FaqItem[];
}): object[] {
  const url = `${SITE}${opts.url}`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "@id": url,
      name: opts.name,
      description: opts.description,
      url,
      image: `${SITE}${opts.image}`,
      mainEntityOfPage: { "@type": "WebPage", "@id": url, inLanguage: opts.lang },
      applicationCategory: opts.category,
      operatingSystem: opts.operatingSystem,
      installUrl: opts.storeUrl,
      sameAs: opts.storeUrl,
      offers: [
        { "@type": "Offer", price: "0", priceCurrency: "USD", url: opts.storeUrl },
        { "@type": "Offer", name: `${opts.name} Pro`, price: opts.proPriceUsd, priceCurrency: "USD", eligibleRegion: "US", url: opts.storeUrl },
      ],
      publisher: { "@type": "Organization", name: "TECHSENSE", url: SITE },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      inLanguage: opts.lang,
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
      mainEntity: opts.faqs.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];
}

/**
 * Article node for a field note. `citation` carries the source document, since
 * a note whose whole argument rests on one manual should say which one in the
 * structured data too, not only in the prose.
 */
export function noteJsonLd(note: NoteMeta, locale: "en" | "de" = "en"): object[] {
  const text = (locale === "de" && note.de) || note;
  const url = `${SITE}${locale === "de" ? "/de" : ""}/notes/${note.slug}/`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: text.title,
      description: text.description,
      url,
      datePublished: note.published,
      dateModified: note.published,
      inLanguage: locale,
      citation: text.source,
      author: { "@type": "Organization", name: "TestBench.tools", url: SITE },
      publisher: { "@type": "Organization", name: "TestBench.tools", url: SITE },
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
    },
  ];
}

export function JsonLd({ data }: { data: object[] }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
