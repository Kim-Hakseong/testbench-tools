"use client";

// The lines of the derating check with their inputs and results. The list comes
// from the page (its own BOM import) or from the MTBF calculator; what is typed
// here is kept apart, by line, so that either list can stand under it.

import { memo, useCallback, useMemo, useState } from "react";
import {
  DERATING_CATEGORIES, DERATING_CHOICES, DERATING_INPUTS, DERATING_SOURCES, deratingCsv, deratingSummary, deratingWorksheet, marginOf, ratingsFromText, stressOf,
  type DeratingCategory, type DeratingCheck, type DeratingField, type DeratingInputs, type DeratingItem, type DeratingResult,
} from "@testbench/bench-core/src/derating";
import { saveBlob } from "@/components/tool/filekit";
import { DERATING_TEXT, type DeratingLang } from "./deratingText";

const PAGE = 50;

const inputCls =
  "mt-1 w-full min-w-0 rounded-btn border border-line-strong bg-well px-2.5 py-2 font-mono text-sm text-ink outline-none transition-colors focus:border-mute";
export const actionCls =
  "rounded-btn border border-line-strong px-3 py-2 text-sm text-body transition-colors hover:border-mute hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";

export interface DeratingRow {
  key: number;
  item: DeratingItem;
}

export interface DeratingEdit {
  category?: DeratingCategory | "";
  inputs: DeratingInputs;
}
export type DeratingEdits = Record<number, DeratingEdit>;

/** The line as listed with what has been typed over it. */
function merged(item: DeratingItem, edit: DeratingEdit | undefined): DeratingItem {
  if (!edit) return item;
  const category = edit.category ?? item.category;
  const read = category === item.category ? {} : ratingsFromText(item, category);
  const listed = Object.fromEntries(Object.entries(item.inputs).filter(([k]) => category === item.category || !item.fromText.includes(k as DeratingField)));
  const inputs: DeratingInputs = { ...read, ...listed, ...edit.inputs };
  const fromText = (Object.keys(inputs) as DeratingField[]).filter((f) => !(f in edit.inputs) && (f in read || (category === item.category && item.fromText.includes(f))));
  return {
    ...item, category, inputs, fromText,
    why: category ? "" : edit.category === "" ? "unknown" : item.why,
    guessed: edit.category === undefined && item.guessed,
  };
}

const figure = (n: number) => String(Number(n.toPrecision(4)));
const amount = (n: number, unit: DeratingCheck["unit"]) => `${figure(n)} ${unit}`;

interface LineProps {
  row: DeratingRow;
  result: DeratingResult | null;
  open: boolean;
  lang: DeratingLang;
  onInput: (key: number, field: DeratingField, value: string) => void;
  onCategory: (key: number, category: DeratingCategory | "") => void;
  onOpen: (key: number) => void;
  onRef?: (key: number, ref: string) => void;
  onRemove?: (key: number) => void;
}

const Line = memo(function Line({ row, result, open, lang, onInput, onCategory, onOpen, onRef, onRemove }: LineProps) {
  const t = DERATING_TEXT[lang];
  const { key, item } = row;
  const id = (s: string) => `derating-${key}-${s}`;
  const text = [item.value, item.description, item.mpn, item.package].filter(Boolean).join(" · ");
  const failed = result?.status === "fail" || result?.status === "invalid";

  const field = (f: DeratingField) => {
    const label = (item.category && t.fieldsOf[`${item.category}.${f}`]) || t.fields[f];
    const choices = DERATING_CHOICES[f];
    const value = item.inputs[f] ?? "";
    return (
      <div key={f} className="flex min-w-0 flex-col justify-end">
        <label htmlFor={id(f)} className="font-mono text-xs text-mute">
          {label}
          {item.fromText.includes(f) && <span className="ml-1 text-warn">({t.fromText})</span>}
        </label>
        {choices ? (
          <select id={id(f)} data-field={f} value={value || choices[0]} className={inputCls} onChange={(e) => onInput(key, f, e.target.value)}>
            {value && !choices.includes(value) && <option>{value}</option>}
            {choices.map((c) => <option key={c} value={c}>{t.choices[`${f}.${c}`] ?? (c || "—")}</option>)}
          </select>
        ) : (
          <input id={id(f)} data-field={f} value={value} spellCheck={false} autoComplete="off" className={inputCls} onChange={(e) => onInput(key, f, e.target.value)} />
        )}
      </div>
    );
  };

  return (
    <li className={`rounded-btn border bg-elevated p-3 ${failed ? "border-err/60" : "border-line-soft"}`} data-line data-status={result?.status ?? "not-screened"}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          {onRef ? (
            <>
              <label htmlFor={id("ref")} className="font-mono text-xs text-mute">{t.reference}</label>
              <input id={id("ref")} value={item.ref} spellCheck={false} className={inputCls} onChange={(e) => onRef(key, e.target.value)} />
            </>
          ) : (
            <p className="break-all font-mono text-sm text-ink">{item.ref}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {result && (
            <span className={`rounded-full border px-2 py-0.5 font-mono text-[11px] uppercase ${failed ? "border-err text-err" : result.status === "pass" ? "border-ok text-ok" : "border-line-strong text-mute"}`}>
              {t.status[result.status]}
            </span>
          )}
          <button type="button" aria-expanded={open} className={actionCls} onClick={() => onOpen(key)}>{open ? t.hide : t.details}</button>
          {onRemove && <button type="button" aria-label={`${t.remove} ${item.ref}`} className={actionCls} onClick={() => onRemove(key)}>{t.remove}</button>}
        </div>
      </div>
      {text && <p className="mt-1 break-words font-mono text-xs text-mute">{text}</p>}

      <div className="mt-2 flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <label htmlFor={id("category")} className="font-mono text-xs text-mute">
            {t.category}
            {item.guessed && <span className="ml-2 rounded-full border border-line-strong px-2 py-0.5 text-[10px] uppercase">{t.guess}</span>}
          </label>
          <select id={id("category")} value={item.category} className={inputCls} onChange={(e) => onCategory(key, e.target.value as DeratingCategory | "")}>
            <option value="">{t.choose}</option>
            {DERATING_CATEGORIES.map((c) => <option key={c} value={c}>{t.categories[c]}</option>)}
          </select>
        </div>
        {item.guessed && item.category && <button type="button" className={actionCls} onClick={() => onCategory(key, item.category)}>{t.confirm}</button>}
      </div>
      {!item.category && item.why && <p className={`mt-2 text-sm ${item.why === "unknown" ? "text-err" : "text-mute"}`}>{t.why[item.why]}</p>}

      {open && item.category && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
          {DERATING_INPUTS[item.category].map(field)}
          {field("temp")}
        </div>
      )}

      {result && (
        <ul className="mt-3 space-y-1.5 font-mono text-xs">
          {result.checks.map((c) => {
            const source = DERATING_SOURCES[c.source];
            const stress = stressOf(c);
            const margin = marginOf(c);
            return (
              <li key={c.id} data-check={c.id} data-result={c.status} className="break-words">
                <span className={c.status === "fail" || c.status === "invalid" ? "text-err" : c.status === "pass" ? "text-ok" : "text-mute"}>
                  {t.checks[c.id]}: {t.checkStatus[c.status]}
                </span>
                <span className="text-body">
                  {c.applied !== null && ` · ${t.applied} ${amount(c.applied, c.unit)}`}
                  {c.applied !== null && c.rated !== null && c.unit !== "°C" && stress !== null && ` ${t.of} ${amount(c.rated, c.unit)} (${figure(stress * 100)}%)`}
                  {c.limit !== null && ` · ${t.limit} ${amount(c.limit, c.unit)}`}
                  {c.factor !== null && c.limit !== null && ` (× ${figure(c.factor)})`}
                  {margin !== null && ` · ${t.margin} ${amount(margin, c.unit)}`}
                </span>
                <span className="text-mute"> · {t.section} {source.section}, {source.table.replace(/ \(.*/, "")}, {t.page_} {source.page}</span>
              </li>
            );
          })}
        </ul>
      )}
      {result && open && result.notes.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-mute">
          {result.notes.map((n) => <li key={n}>{t.notes[n]}</li>)}
        </ul>
      )}
    </li>
  );
});

type Filter = "all" | "fail" | "open" | "uncovered" | "guessed";

export function DeratingList({ lang, rows, edits, setEdits, ambient, onAmbient, onRef, onRemove, actions, openKeys }: {
  lang: DeratingLang;
  rows: DeratingRow[];
  edits: DeratingEdits;
  setEdits: React.Dispatch<React.SetStateAction<DeratingEdits>>;
  ambient: string;
  onAmbient: (value: string) => void;
  onRef?: (key: number, ref: string) => void;
  onRemove?: (key: number) => void;
  /** Buttons of the page around the list. */
  actions?: React.ReactNode;
  /** Lines that start open. */
  openKeys?: number[];
}) {
  const t = DERATING_TEXT[lang];
  const [open, setOpen] = useState(() => new Set(openKeys));
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(0);

  const all = useMemo(() => rows.map((r) => ({ key: r.key, item: merged(r.item, edits[r.key]) })), [rows, edits]);
  const items = useMemo(() => all.map((r) => r.item), [all]);
  const summary = useMemo(() => deratingSummary(items, ambient), [items, ambient]);

  const entries = all.map((row, i) => ({ row, result: summary.results[i]! }));
  const matches: Record<Filter, (e: (typeof entries)[number]) => boolean> = {
    all: () => true,
    fail: (e) => e.result?.status === "fail" || e.result?.status === "invalid",
    open: (e) => (e.result ? e.result.status === "partial" || e.result.status === "empty" : e.row.item.why === "unknown"),
    uncovered: (e) => !e.result && e.row.item.why !== "unknown",
    guessed: (e) => e.row.item.guessed && !!e.row.item.category,
  };
  const shown = entries.filter(matches[filter]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const at = Math.min(page, pages - 1);

  const onInput = useCallback((key: number, field: DeratingField, value: string) => {
    setEdits((p) => ({ ...p, [key]: { ...p[key], inputs: { ...p[key]?.inputs, [field]: value } } }));
  }, [setEdits]);
  const onCategory = useCallback((key: number, category: DeratingCategory | "") => {
    setEdits((p) => ({ ...p, [key]: { inputs: p[key]?.inputs ?? {}, category } }));
    if (category) setOpen((o) => (o.has(key) ? o : new Set(o).add(key)));
  }, [setEdits]);
  const onOpen = useCallback((key: number) => setOpen((o) => {
    const next = new Set(o);
    if (!next.delete(key)) next.add(key);
    return next;
  }), []);

  const download = (text: string, name: string) => saveBlob(new Blob([text], { type: "text/csv;charset=utf-8" }), name);

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor="derating-ambient" className="font-mono text-xs text-mute">{t.ambient}</label>
          <input id="derating-ambient" value={ambient} spellCheck={false} autoComplete="off" className={inputCls} onChange={(e) => onAmbient(e.target.value)} />
          {!ambient.trim() && <p className="mt-1 text-xs text-warn">{t.ambientNone}</p>}
          <p className="mt-3 text-xs text-body">{t.screening}</p>
        </div>
        <div className="min-w-0 space-y-2" aria-live="polite" data-summary>
          <p className="font-mono text-xs text-mute">{t.summary(rows.length)}</p>
          <ul className="grid grid-cols-2 gap-2">
            {(["fail", "pass", "partial", "empty", "invalid", "uncovered", "unknown", "notFitted"] as const)
              .filter((k) => summary[k] > 0 || k === "fail" || k === "pass")
              .map((k) => (
                <li key={k} data-count={k} className={`rounded-btn border px-3 py-2 ${k === "fail" && summary.fail ? "border-err/60" : "border-line-soft"}`}>
                  <span className={`block font-mono text-xl ${k === "fail" && summary.fail ? "text-err" : "text-ink"}`}>{summary[k]}</span>
                  <span className="text-xs text-mute">{t.counts[k]}</span>
                </li>
              ))}
          </ul>
          {summary.guessed > 0 && <p className="text-xs text-body">{t.guessedNote(summary.guessed)}</p>}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {actions}
        <button type="button" className={actionCls} disabled={!rows.length} onClick={() => download(deratingWorksheet(items), "derating-worksheet.csv")}>{t.worksheet}</button>
        <button type="button" className={actionCls} disabled={!summary.fail} onClick={() => download(deratingCsv(items, ambient, true), "derating-violations.csv")}>{t.violations}</button>
        <button type="button" className={actionCls} disabled={!rows.length} onClick={() => download(deratingCsv(items, ambient, false), "derating-results.csv")}>{t.results}</button>
      </div>
      <p className="text-xs text-mute">{t.howTo}</p>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(matches) as Filter[]).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} className={`${actionCls} ${filter === f ? "border-mute text-ink" : ""}`} onClick={() => { setFilter(f); setPage(0); }}>
            {t.filters[f]} ({entries.filter(matches[f]).length})
          </button>
        ))}
      </div>

      <ul className="space-y-3">
        {shown.slice(at * PAGE, (at + 1) * PAGE).map(({ row, result }) => (
          <Line key={row.key} row={row} result={result} open={open.has(row.key)} lang={lang} onInput={onInput} onCategory={onCategory} onOpen={onOpen} onRef={onRef} onRemove={onRemove} />
        ))}
      </ul>

      {pages > 1 && (
        <nav className="flex flex-wrap items-center gap-2 text-sm text-mute">
          <button type="button" className={actionCls} disabled={at === 0} onClick={() => setPage(at - 1)}>{t.previous}</button>
          <span>{t.page(at * PAGE + 1, Math.min(shown.length, (at + 1) * PAGE), shown.length)}</span>
          <button type="button" className={actionCls} disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>{t.next}</button>
        </nav>
      )}
    </>
  );
}
