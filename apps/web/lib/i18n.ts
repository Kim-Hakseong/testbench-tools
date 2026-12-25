import type { Metadata } from "next";
import { LOCALE_PREFIX, type SiteLocale } from "@/content/i18n";
import { TOOLS } from "@/content/tools-meta";

const HUB_LANGUAGES = {
  en: "/",
  ko: "/ko/",
  ja: "/ja/",
  de: "/de/",
  "zh-CN": "/zh/",
  "x-default": "/",
};

/** hreflang set for the hub — all five locales + x-default (English). */
export function hubAlternates(locale: SiteLocale): Metadata["alternates"] {
  return {
    canonical: LOCALE_PREFIX[locale],
    languages: HUB_LANGUAGES,
  };
}

/**
 * hreflang alternates for a tool page: every language the catalogue says this
 * tool has a page in, mutual, with x-default = English.
 */
export function toolAlternates(slug: string, locale: "en" | "ko" | "de" | "ja"): Metadata["alternates"] {
  const tool = TOOLS.find((t) => t.slug === slug);
  if (!tool) throw new Error(`Unknown tool slug: ${slug}`);
  const en = `/tools/${slug}/`;
  const languages: Record<string, string> = { en };
  if (tool.locale !== "en") languages.ko = `/ko/tools/${slug}/`;
  if (tool.deName) languages.de = `/de/tools/${slug}/`;
  if (tool.jaName) languages.ja = `/ja/tools/${slug}/`;
  const canonical = languages[locale];
  if (!canonical) throw new Error(`${slug} has no ${locale} page in tools-meta.ts`);
  return { canonical, languages: { ...languages, "x-default": en } };
}

/** Older name of the same. */
export const toolAlternatesDe = toolAlternates;

/** The same for a tool with an English, a Korean and a German page. */
export function toolAlternatesKoDe(slug: string, locale: "en" | "ko" | "de"): Metadata["alternates"] {
  const languages = { en: `/tools/${slug}/`, ko: `/ko/tools/${slug}/`, de: `/de/tools/${slug}/` };
  return { canonical: languages[locale], languages: { ...languages, "x-default": languages.en } };
}

/** ko-only pages (XGT): a self-referencing ko tag only — no English variant. */
export function koOnlyAlternates(slug: string): Metadata["alternates"] {
  const ko = `/ko/tools/${slug}/`;
  return { canonical: ko, languages: { ko, "x-default": ko } };
}

/**
 * hreflang for a shared chrome page that exists in every locale (about,
 * contact, privacy, apps). `page` is the path segment, e.g. "about".
 */
export function sharedAlternates(page: string, locale: SiteLocale): Metadata["alternates"] {
  const url = (l: SiteLocale) => `${LOCALE_PREFIX[l]}${page}/`;
  return {
    canonical: url(locale),
    languages: {
      en: url("en"),
      ko: url("ko"),
      ja: url("ja"),
      de: url("de"),
      "zh-CN": url("zh"),
      "x-default": url("en"),
    },
  };
}
