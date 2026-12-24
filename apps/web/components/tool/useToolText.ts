"use client";

import { useCallback, useContext, useEffect, useState } from "react";
import type { SiteLocale } from "@/content/i18n";
import { ToolTextContext, type ToolTextFn } from "@/components/tool/ToolTextContext";
import { useActiveLang } from "@/components/useActiveLang";

/** The dictionaries of all languages, 70 KB compressed: fetched only once somebody needs one. */
let loaded: ToolTextFn | null = null;

/**
 * Translator for strings inside a tool widget.
 *
 * Call it with the English text as the key — `t("Direction")` — so a component
 * that has not been converted yet, or a string with no translation, renders
 * exactly what it renders today. On an English page the language comes from the
 * visitor's stored choice via the same rule the chrome uses, and the text is
 * English until the dictionaries have arrived. Pages under /ko/tools/ and
 * /de/tools/ bring both the language and the dictionaries (ToolTextRoute).
 */
export function useToolText(routeLang?: SiteLocale): (english: string) => string {
  const route = useContext(ToolTextContext);
  const lang = useActiveLang(routeLang ?? route?.lang ?? "en");
  const [fetched, setFetched] = useState<ToolTextFn | null>(() => loaded);
  const text = route?.text ?? fetched;

  useEffect(() => {
    if (lang === "en" || text) return;
    let gone = false;
    import("@/content/tool-i18n/index")
      .then((m) => {
        loaded = m.toolText;
        if (!gone) setFetched(() => m.toolText);
      })
      .catch(() => {}); // offline: the widget stays in English
    return () => { gone = true; };
  }, [lang, text]);

  return useCallback((english: string) => (text ? text(lang, english) : english), [lang, text]);
}
