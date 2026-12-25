"use client";

import { usePathname, useRouter } from "next/navigation";
import { rememberLang } from "@/components/useActiveLang";
import { TOOLS } from "@/content/tools-meta";
import { NOCTRA_WAITLIST, noctraPath } from "@/content/noctra";
import {
  LOCALE_LABEL,
  LOCALE_PREFIX,
  localizedPath,
  SITE_LOCALES,
  type SiteLocale,
} from "@/content/i18n";

// Tool and Noctra paths that also exist under /ko/, tool paths under /de/ and /ja/, and
// the page of the iPhone app under /de/ and /ja/
const MAIL_APP = "/apps/msg-eml-viewer/";
const PATHS = {
  ko: new Set<string>([
    ...TOOLS.filter((t) => t.locale !== "en" && t.status === "live").map(
      (t) => `/tools/${t.slug}/`,
    ),
    noctraPath("en"),
    ...NOCTRA_WAITLIST.map((p) => noctraPath("en", p.slug)),
  ]),
  de: new Set<string>([MAIL_APP, ...TOOLS.filter((t) => t.deName).map((t) => `/tools/${t.slug}/`)]),
  ja: new Set<string>([MAIL_APP, ...TOOLS.filter((t) => t.jaName).map((t) => `/tools/${t.slug}/`)]),
};

/**
 * Language selector. Remembers the choice (localStorage "lang") so the
 * first-visit auto-detect on the root path respects it. Navigates to the
 * same page when it exists in the target locale, otherwise to that
 * locale's hub.
 */
export function LangSwitch({ current }: { current: SiteLocale }) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";

  function onChange(next: SiteLocale) {
    rememberLang(next);
    // strip the current locale prefix to get the base (EN) path
    // (/fr/, /it/ and /es/ hold one page each and are no site languages)
    let base = pathname.replace(/^\/(fr|it|es)\//, "/");
    for (const l of SITE_LOCALES) {
      const prefix = LOCALE_PREFIX[l];
      if (l !== "en" && (base === prefix || base === prefix.slice(0, -1))) {
        base = "/";
        break;
      }
      if (l !== "en" && base.startsWith(prefix)) {
        base = base.slice(prefix.length - 1);
        break;
      }
    }
    if (!base.endsWith("/")) base += "/";
    const to = localizedPath(next, base, PATHS);
    // English chosen on an English page: the texts change in place (useActiveLang).
    if (to !== pathname && to !== `${pathname}/`) router.push(to);
  }

  return (
    <select
      value={current}
      onChange={(e) => onChange(e.target.value as SiteLocale)}
      aria-label="Language"
      className="rounded-btn border border-line-strong bg-surface px-2 py-1 font-mono text-xs text-body outline-none transition-colors hover:border-mute"
    >
      {SITE_LOCALES.map((l) => (
        <option key={l} value={l}>
          {LOCALE_LABEL[l]}
        </option>
      ))}
    </select>
  );
}
