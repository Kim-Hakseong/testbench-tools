"use client";

import { toolText } from "@/content/tool-i18n/index";
import type { SiteLocale } from "@/content/i18n";
import { ToolTextContext } from "./ToolTextContext";

/**
 * Wraps the tool pages under /ko/tools/ and /de/tools/. The dictionaries are part
 * of these pages, so the widget is written in the page's language in the HTML
 * already. English pages do not include this file: see useToolText.
 */
export function ToolTextRoute({ lang, children }: { lang: SiteLocale; children: React.ReactNode }) {
  return <ToolTextContext.Provider value={{ lang, text: toolText }}>{children}</ToolTextContext.Provider>;
}
