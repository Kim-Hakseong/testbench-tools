import { createContext } from "react";
import type { SiteLocale } from "@/content/i18n";

export type ToolTextFn = (locale: SiteLocale, english: string) => string;

/** Set on tool pages written in another language than English, null on the others. */
export const ToolTextContext = createContext<{ lang: SiteLocale; text: ToolTextFn } | null>(null);
