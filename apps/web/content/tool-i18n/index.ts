// Merges every batch into one lookup. Later batches win on a key clash, which
// only happens when two batches translate the same English phrase — and then
// either answer is right.

import { SITE_LOCALES, type SiteLocale } from "@/content/i18n";
import type { ToolDict } from "./types";
import { SHARED } from "./shared";
import { BATCH_A } from "./batch-a";
import { BATCH_B } from "./batch-b";
import { BATCH_MF4 } from "./batch-mf4";
import { BATCH_C } from "./batch-c";
import { BATCH_D } from "./batch-d";
import { BATCH_TDMS } from "./batch-tdms";
import { BATCH_E } from "./batch-e";
import { BATCH_DBC } from "./batch-dbc";
import { BATCH_F } from "./batch-f";
import { BATCH_G } from "./batch-g";
import { BATCH_CAN_TIMING } from "./batch-can-timing";
import { BATCH_H } from "./batch-h";
import { BATCH_CANLOG } from "./batch-canlog";
import { BATCH_I } from "./batch-i";
import { BATCH_J } from "./batch-j";
import { BATCH_K } from "./batch-k";
import { BATCH_STDF } from "./batch-stdf";
import { BATCH_L } from "./batch-l";
import { BATCH_M } from "./batch-m";
import { BATCH_N } from "./batch-n";
import { BATCH_E2E } from "./batch-e2e";
import { BATCH_O } from "./batch-o";
import { BATCH_P } from "./batch-p";
import { BATCH_Q } from "./batch-q";
import { BATCH_R } from "./batch-r";
import { BATCH_S } from "./batch-s";
import { BATCH_T } from "./batch-t";

const SOURCES = [
  SHARED,
  BATCH_A,
  BATCH_B,
  BATCH_MF4,
  BATCH_C,
  BATCH_D,
  BATCH_TDMS,
  BATCH_E,
  BATCH_DBC,
  BATCH_F,
  BATCH_G,
  BATCH_CAN_TIMING,
  BATCH_H,
  BATCH_CANLOG,
  BATCH_I,
  BATCH_J,
  BATCH_K,
  BATCH_STDF,
  BATCH_L,
  BATCH_M,
  BATCH_N,
  BATCH_E2E,
  BATCH_O,
  BATCH_P,
  BATCH_Q,
  BATCH_R,
  BATCH_S,
  BATCH_T,
];

const MERGED: Record<SiteLocale, ToolDict> = Object.fromEntries(
  SITE_LOCALES.map((locale) => [
    locale,
    Object.assign({}, ...SOURCES.map((s) => s[locale] ?? {})),
  ]),
) as Record<SiteLocale, ToolDict>;

/** Look a string up for a locale, falling back to the English source text. */
export function toolText(locale: SiteLocale, english: string): string {
  return MERGED[locale]?.[english] ?? english;
}

/** Keys that have a translation in a locale — used by the coverage check. */
export function translatedKeys(locale: SiteLocale): string[] {
  return Object.keys(MERGED[locale] ?? {});
}

/** Every string the dictionary knows about, in English. */
export function sharedVocabulary(): string[] {
  return Object.keys(MERGED.ko);
}
