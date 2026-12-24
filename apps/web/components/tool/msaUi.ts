"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useActiveLang } from "@/components/useActiveLang";
import { useToolText } from "@/components/tool/useToolText";
import type { SiteLocale } from "@/content/i18n";
import { splitTable, type Cell, type MsaNote, type Verdict } from "@testbench/bench-core/src/msa";
import type { XlsxAnswer } from "@/workers/xlsx.worker";

export type Say = (template: string, params?: Record<string, string | number>) => string;

/** Texts and numbers in the language of the page. */
export interface MsaText {
  t: (english: string) => string;
  say: Say;
  note: (n: MsaNote) => string;
  /** So many significant digits, without separators between thousands. */
  num: (v: number | null | undefined, digits?: number) => string;
  /** So many places behind the decimal sign. */
  fix: (v: number | null | undefined, places: number) => string;
  p: (v: number | null | undefined) => string;
}

export function useMsaText(routeLang: SiteLocale): MsaText {
  const t = useToolText(routeLang);
  const lang = useActiveLang(routeLang);
  return useMemo(() => {
    const say: Say = (template, params = {}) => t(template).replace(/\{(\w+)\}/g, (all, k: string) => (k in params ? String(params[k]) : all));
    const locale = lang === "zh" ? "zh-CN" : lang;
    const num = (v: number | null | undefined, digits = 4): string => {
      if (v === null || v === undefined) return "–";
      if (!Number.isFinite(v)) return "∞";
      const a = Math.abs(v);
      if (a !== 0 && (a < 1e-4 || a >= 1e9)) return new Intl.NumberFormat(locale, { notation: "scientific", maximumSignificantDigits: digits }).format(v);
      return new Intl.NumberFormat(locale, { useGrouping: false, maximumSignificantDigits: Math.max(digits, a >= 1 ? Math.floor(Math.log10(a)) + 1 : 0) }).format(v);
    };
    const fix = (v: number | null | undefined, places: number): string =>
      v === null || v === undefined ? "–" : !Number.isFinite(v) ? "∞" : new Intl.NumberFormat(locale, { useGrouping: false, minimumFractionDigits: places, maximumFractionDigits: places }).format(v);
    const p = (v: number | null | undefined): string => (v === null || v === undefined ? "–" : v < 0.001 ? `< ${fix(0.001, 3)}` : fix(v, 3));
    return { t, say, num, fix, p, note: (n) => say(n.template, n.params) };
  }, [t, lang]);
}

export const button =
  "rounded-btn border border-line-strong px-3 py-1.5 text-sm text-body transition-colors hover:border-mute hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";
export const mainButton =
  "rounded-btn bg-ink px-4 py-2 text-sm font-medium text-canvas transition hover:opacity-90 active:scale-[0.98]";
export const field =
  "min-w-0 rounded-btn border border-line-strong bg-well px-2.5 py-1.5 text-sm text-ink outline-none transition-colors focus:border-mute";
export const area =
  "w-full rounded-btn border border-line-strong bg-well px-3 py-2 font-mono text-[12px] leading-relaxed text-ink outline-none transition-colors placeholder:text-mute focus:border-mute";
export const th = "whitespace-nowrap px-3 py-2 text-left text-xs font-medium text-mute";
export const td = "whitespace-nowrap px-3 py-1.5";

export const VERDICT_WORD: Record<Verdict, string> = { ok: "OK", marginal: "Marginal", bad: "Not OK", flat: "No variation", check: "Check data" };
export const VERDICT_CLASS: Record<Verdict, string> = { ok: "text-ok", marginal: "text-warn", bad: "text-err", flat: "text-warn", check: "text-warn" };

/** Text files of Excel come in the encoding of the country when they are not UTF-8. */
export function decodeText(bytes: Uint8Array, lang: string): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    const country = [lang, ...navigator.languages.map((l) => l.slice(0, 2))].map((l) => ({ ko: "euc-kr", ja: "shift_jis", zh: "gb18030" })[l]).find(Boolean);
    return new TextDecoder(country ?? "windows-1252").decode(bytes);
  }
}

export interface OpenedTable {
  file: string;
  sheets: { name: string; rows: Cell[][]; cut: boolean }[];
}

const MOST_BYTES = 60_000_000;
const TIME_LIMIT = 45_000;

const PROBLEMS = {
  "encrypted-or-xls": "This is an old .xls file or a workbook with a password. Save it as .xlsx without a password, or paste the cells.",
  "not-xlsx": "This file is neither an Excel workbook (.xlsx) nor a text table (.csv, .txt).",
  ods: "This is an OpenDocument sheet. Save it as .xlsx or .csv, or paste the cells.",
  "too-large": "This file is too large for this page.",
  damaged: "This file could not be read. It may be damaged.",
  slow: "This file takes too long to read, so it was stopped. It may be damaged.",
} as const;

/** Reads a chosen file. A new one, or leaving the page, ends the one before. */
export function useTableFile(done: (table: OpenedTable) => void, routeLang: SiteLocale) {
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const lang = useActiveLang(routeLang);
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);

  const open = useCallback(async (file: File) => {
    stop.current();
    let current = true;
    stop.current = () => { current = false; };
    setProblem("");
    setBusy(file.name);
    const end = (code: keyof typeof PROBLEMS | null) => {
      if (!current) return;
      current = false;
      setBusy("");
      if (code) setProblem(PROBLEMS[code]);
    };
    if (file.size > MOST_BYTES) return end("too-large");
    try {
      const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      const archive = (head[0] === 0x50 && head[1] === 0x4b) || (head[0] === 0xd0 && head[1] === 0xcf);
      if (!archive) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!current) return;
        const text = decodeText(bytes, lang);
        if (/[\u0000-\u0008]/.test(text.slice(0, 4000))) return end("not-xlsx");
        const rows = splitTable(text);
        end(null);
        return done({ file: file.name, sheets: [{ name: "", rows, cut: false }] });
      }
      const worker = new Worker(new URL("../../workers/xlsx.worker.ts", import.meta.url));
      const timer = window.setTimeout(() => { worker.terminate(); end("slow"); }, TIME_LIMIT);
      const leave = () => { clearTimeout(timer); worker.terminate(); };
      stop.current = () => { current = false; leave(); };
      worker.onerror = (e) => { e.preventDefault(); leave(); end("damaged"); };
      worker.onmessage = (e: MessageEvent<XlsxAnswer>) => {
        leave();
        if (!current) return;
        if ("problem" in e.data) return end(e.data.problem);
        const { sheets } = e.data;
        end(null);
        done({ file: file.name, sheets: sheets.filter((s) => s.rows.length > 0).map(({ name, rows, cut }) => ({ name, rows, cut })) });
      };
      worker.postMessage(file);
    } catch {
      end("damaged");
    }
  }, [done, lang]);
  return { open, busy, problem };
}

/** The width of an element, for charts that draw in real pixels. */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const e = ref.current;
    if (!e) return;
    const see = () => setWidth(Math.floor(e.clientWidth));
    see();
    const o = new ResizeObserver(see);
    o.observe(e);
    return () => o.disconnect();
  }, []);
  return [ref, width];
}

export function download(name: string, text: string, type = "text/csv") {
  // The mark makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob([`\ufeff${text}`], { type: `${type};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const escapeHtml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
