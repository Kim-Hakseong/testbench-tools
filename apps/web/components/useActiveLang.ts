"use client";

import { useCallback, useSyncExternalStore } from "react";
import { chromeLang, type SiteLocale } from "@/content/i18n";

const CHANGED = "tb-lang";
/** The choice made on this page, for browsers that refuse localStorage. */
let chosen: string | null = null;

function storedLang(): string | null {
  try {
    return localStorage.getItem("lang") ?? chosen;
  } catch {
    return chosen;
  }
}

/** Remembers the visitor's language and tells everything on the page that shows text. */
export function rememberLang(lang: SiteLocale): void {
  chosen = lang;
  try {
    // "en" is stored explicitly so the root-path auto-detect respects it
    localStorage.setItem("lang", lang);
  } catch {
    // storage unavailable: the choice lasts until the page is left
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(changed: () => void): () => void {
  window.addEventListener(CHANGED, changed);
  window.addEventListener("storage", changed); // chosen in another tab
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener("storage", changed);
  };
}

/**
 * The language the chrome should speak.
 *
 * Localized routes (/ko/, /ja/ …) always win: their body really is in that
 * language, so the header must match. English routes are different — most tool
 * pages exist only in English, so a Korean visitor gets dropped onto one and
 * would otherwise lose their language along with every nav link. There, and
 * only there, the stored choice takes over, and follows it when it changes:
 * choosing English on an English page loads no other page.
 */
export function useActiveLang(routeLang: SiteLocale): SiteLocale {
  const now = useCallback(() => chromeLang(routeLang, storedLang()), [routeLang]);
  return useSyncExternalStore(subscribe, now, () => routeLang);
}
