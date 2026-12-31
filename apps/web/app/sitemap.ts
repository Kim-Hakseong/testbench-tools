import type { MetadataRoute } from "next";
import { TOOLS } from "@/content/tools-meta";
import { LOCALE_PREFIX, SITE_LOCALES } from "@/content/i18n";
import links from "@/content/links.json";
import { MSG_EML_LANGS, msgEmlPath } from "@/content/msg-eml-page";
import { NOTES } from "@/content/notes";
import { NOCTRA_WAITLIST } from "@/content/noctra";
import store from "@/content/store-links.json";
import lastmod from "@/content/lastmod.json";

const SITE = "https://testbench.tools";

export const dynamic = "force-static";

/**
 * Real last-modified dates, generated from git history by scripts/make-lastmod.mjs.
 * Added 2026-08-24: nine tool pages were sitting at "Discovered — currently not
 * indexed" or unknown to Google, never once crawled. A sitemap with no <lastmod>
 * gives the crawler nothing to prioritise on. These are genuine commit dates —
 * stamping "today" on every page each build would be a freshness claim that is
 * false, and crawlers learn to discount sitemaps that do it.
 */
const dates: Record<string, string> = lastmod;
const when = (key: string) => (dates[key] ? new Date(dates[key]) : undefined);

export default function sitemap(): MetadataRoute.Sitemap {
  const hub = when("__hub");
  const urls: MetadataRoute.Sitemap = [
    { url: `${SITE}/`, priority: 1, lastModified: hub },
    { url: `${SITE}/ko/`, priority: 0.8, lastModified: hub },
    { url: `${SITE}/ja/`, priority: 0.8, lastModified: hub },
    { url: `${SITE}/de/`, priority: 0.8, lastModified: hub },
    { url: `${SITE}/zh/`, priority: 0.8, lastModified: hub },
  ];

  // Shared chrome pages exist in every locale
  const appsWhen = when("__apps");
  for (const loc of SITE_LOCALES) {
    const p = LOCALE_PREFIX[loc];
    urls.push({ url: `${SITE}${p}apps/`, priority: 0.6, lastModified: appsWhen });
    urls.push({ url: `${SITE}${p}about/`, priority: 0.3 });
    urls.push({ url: `${SITE}${p}contact/`, priority: 0.3 });
    urls.push({ url: `${SITE}${p}privacy/`, priority: 0.3 });
    urls.push({ url: `${SITE}${p}mcp/`, priority: 0.6, lastModified: when("__mcp") });
    for (const app of links.apps) {
      urls.push({ url: `${SITE}${p}apps/${app.slug}/`, priority: 0.5, lastModified: appsWhen });
    }
  }

  for (const tool of TOOLS.filter((t) => t.status === "live")) {
    const modified = when(tool.slug);
    if (tool.locale !== "ko") {
      urls.push({ url: `${SITE}/tools/${tool.slug}/`, priority: 0.8, lastModified: modified });
    }
    if (tool.deName) {
      urls.push({ url: `${SITE}/de/tools/${tool.slug}/`, priority: 0.8, lastModified: modified });
    }
    if (tool.jaName) {
      urls.push({ url: `${SITE}/ja/tools/${tool.slug}/`, priority: 0.8, lastModified: modified });
    }
    if (tool.locale !== "en") {
      urls.push({ url: `${SITE}/ko/tools/${tool.slug}/`, priority: 0.7, lastModified: modified });
    }
  }

  // Notes are English; one also has a German page.
  const notesWhen = when("__notes");
  urls.push({ url: `${SITE}/notes/`, priority: 0.6, lastModified: notesWhen });
  for (const note of NOTES) {
    urls.push({ url: `${SITE}/notes/${note.slug}/`, priority: 0.7, lastModified: notesWhen });
    if (note.de) urls.push({ url: `${SITE}/de/notes/${note.slug}/`, priority: 0.7, lastModified: notesWhen });
  }

  // ひかえ帳, a Japanese app: static pages in public/, Japanese only.
  for (const [path, priority] of [["", 0.6], ["1percent/", 0.8], ["shohizei/", 0.8], ["nefuda/", 0.8], ["privacy/", 0.2]] as const) {
    urls.push({ url: `${SITE}/apps/hikaecho/${path}`, priority, lastModified: when("__hikaecho") });
  }

  // The iPhone app MSG/EML Viewer, one page in each of six languages.
  for (const lang of MSG_EML_LANGS) {
    urls.push({ url: `${SITE}${msgEmlPath(lang)}`, priority: 0.7, lastModified: when("__msg-eml") });
  }

  // The Mac apps' own pages, from the day the apps are on sale.
  for (const app of ["rowhatch", "barhatch", "dokhae"] as const) {
    if (store[app]) urls.push({ url: `${SITE}/apps/${app}/`, priority: 0.6, lastModified: when(`__${app}`) });
  }

  // Noctra pages exist in English and Korean only.
  for (const prefix of ["", "/ko"]) {
    urls.push({ url: `${SITE}${prefix}/noctra/`, priority: 0.5, lastModified: when("__noctra") });
    for (const p of NOCTRA_WAITLIST) {
      urls.push({ url: `${SITE}${prefix}/noctra/${p.slug}/`, priority: 0.4, lastModified: when("__noctra") });
    }
  }

  return urls;
}
