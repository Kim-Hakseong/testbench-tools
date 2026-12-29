"use client";

import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
// Imported by path: no other tool page needs this worksheet.
import {
  emptyFmecaRow, fmecaCsv, fmecaFromCsv, fmecaFromSheet, fmecaMatrix, fmecaSheet, fmecaView, fmecaWorkbookRows, formatCriticality, isBlankRow, isUnstartedRow, writeXlsx,
  FMECA_FIELDS, FMECA_HEADERS, FMECA_LEVELS, FMECA_LIMIT, FMECA_SEVERITY, FMECA_SORTS,
  type FmecaField, type FmecaImport, type FmecaItemCr, type FmecaProblem, type FmecaRow, type FmecaSort,
} from "@testbench/bench-core/src/fmeca";
import { buttonCls, fieldCls, saveBlob } from "@/components/tool/filekit";
import { readWorkbook } from "./bomFile";
import { FmecaMatrix } from "./FmecaMatrix";
import { FMECA_TEXT, type FmecaLang, type FmecaWords } from "./fmecaText";

const PAGE = 50;
const FILE_LIMIT = 20 * 1024 * 1024;
const SHOWN_ISSUES = 8;
const SHOWN_CR = 100;
const RPN_FIELDS: FmecaField[] = ["s", "o", "d"];
const NUMBERS: FmecaField[] = ["beta", "alpha", "lambda", "time", "s", "o", "d"];
const WIDTH: Partial<Record<FmecaField, string>> = {
  id: "w-20", item: "w-40", severity: "w-40", level: "w-44", beta: "w-24", alpha: "w-24", lambda: "w-28", time: "w-24", s: "w-14", o: "w-14", d: "w-14",
};

interface Item { key: number; row: FmecaRow }

/** The calculation example of MIL-STD-1629A, Appendix A, 50.6: Cm 1.08 and 0.72, Cr 1.80 (times 10^6). */
function example(t: FmecaWords): FmecaRow[] {
  return ([["II", "0.3"], ["II", "0.2"], ["IV", "0.5"]] as const).map(([severity, alpha], i) => emptyFmecaRow({
    id: String(i + 1), item: t.exampleName, mode: t.exampleMode(i + 1), severity, source: t.exampleSource,
    beta: "0.5", alpha, lambda: "7.2", time: "1",
  }));
}

const lastNumber = (items: Item[]) => items.reduce((max, { row }) => (/^\d{1,9}$/.test(row.id.trim()) ? Math.max(max, Number(row.id)) : max), 0);

interface RowProps {
  item: Item;
  /** Place in the worksheet, from 1. */
  n: number;
  /** What is wrong with the row, in words; empty when nothing is. */
  why: string;
  risk: number | null;
  cm: string;
  cr: string;
  rpn: boolean;
  t: FmecaWords;
  set: (key: number, field: FmecaField, value: string) => void;
  addMode: (key: number) => void;
  remove: (key: number) => void;
}

const fieldsShown = (rpn: boolean) => FMECA_FIELDS.filter((f) => rpn || !RPN_FIELDS.includes(f));
const cellCls = `${fieldCls} w-full !px-1.5 !py-1 text-[13px]`;

const RowView = memo(function RowView({ item: { key, row }, n, why, risk, cm, cr, rpn, t, set, addMode, remove }: RowProps) {
  const label = (f: FmecaField) => `${t.cols[f]}, ${t.row} ${n}`;
  const control = (f: FmecaField) => {
    if (f === "severity" || f === "level") {
      const options = f === "severity" ? FMECA_SEVERITY.map((c) => [c.id, `${c.id} ${t.severities[c.id]}`]) : FMECA_LEVELS.map((l) => [l.id, `${l.id} ${t.levels[l.id]}`]);
      return (
        <select value={row[f]} aria-label={label(f)} data-fmeca={f} onChange={(e) => set(key, f, e.target.value)} className={cellCls}>
          <option value="">—</option>
          {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
          {/* What a file said stays visible until it is changed. */}
          {row[f] && !options.some(([v]) => v === row[f]) && <option value={row[f]}>{row[f]}</option>}
        </select>
      );
    }
    if (NUMBERS.includes(f)) return <input inputMode="decimal" value={row[f]} aria-label={label(f)} data-fmeca={f} onChange={(e) => set(key, f, e.target.value)} className={cellCls} />;
    return <textarea rows={2} value={row[f]} aria-label={label(f)} data-fmeca={f} onChange={(e) => set(key, f, e.target.value)} className={`${cellCls} block resize-y`} />;
  };
  const computed = "whitespace-nowrap border-t border-line-soft px-2 py-1 text-right font-mono text-[13px] tabular-nums text-ink";
  return (
    <tr className="align-top" data-fmeca-row={key}>
      <th scope="row" className="sticky left-0 z-10 border-t border-r border-line-soft bg-surface px-1.5 py-1 text-left font-normal">
        <span className={`font-mono text-xs ${why ? "text-err" : "text-mute"}`} title={why || undefined}>{n}{why ? " !" : ""}</span>
        <span className="mt-1 flex flex-col items-start gap-1">
          <button type="button" className={`${buttonCls} !px-1.5 !py-0.5 text-[11px]`} aria-label={`${t.addModeLabel} ${n}`} onClick={() => addMode(key)}>{t.addMode}</button>
          <button type="button" className={`${buttonCls} !px-1.5 !py-0.5 text-[11px]`} aria-label={`${t.removeLabel} ${n}`} onClick={() => remove(key)}>{t.remove}</button>
        </span>
      </th>
      {fieldsShown(rpn).map((f) => (
        <td key={f} className="border-t border-line-soft p-1"><div className={WIDTH[f] ?? "w-44"}>{control(f)}</div></td>
      ))}
      <td className={computed} data-fmeca-cm>{cm}</td>
      <td className={computed} data-fmeca-cr>{cr}</td>
      {rpn && <td className={computed} data-fmeca-rpn>{risk ?? "—"}</td>}
    </tr>
  );
});

export function FmecaTool({ locale = "en" }: { locale?: FmecaLang }) {
  const t = FMECA_TEXT[locale];
  const [items, setItems] = useState<Item[]>(() => example(t).map((row, i) => ({ key: i + 1, row })));
  /** Counts the changes of which rows there are, not of what is in them: the order is set then. */
  const [version, setVersion] = useState(0);
  const [sort, setSort] = useState<FmecaSort>("sheet");
  const [find, setFind] = useState("");
  const [severity, setSeverity] = useState("");
  const [page, setPage] = useState(0);
  const [million, setMillion] = useState(true);
  const [rpn, setRpn] = useState(false);
  const [allTime, setAllTime] = useState("");
  const [rate, setRate] = useState<"part" | "line">("part");
  const [by, setBy] = useState<"cr" | "level">("cr");
  const [notice, setNotice] = useState<string[]>([]);
  const [problem, setProblem] = useState("");
  const [before, setBefore] = useState<Item[] | null>(null);
  const [dirty, setDirty] = useState(false);
  /** The example as loaded: added rows take its place. */
  const untouched = useRef(true);
  const nextKey = useRef(100);
  const focus = useRef("");
  const table = useRef<HTMLDivElement>(null);
  const sheetFile = useRef<HTMLInputElement>(null);
  const ratesFile = useRef<HTMLInputElement>(null);
  const current = useRef(items);
  current.current = items;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const touched = () => {
    untouched.current = false;
    setDirty(true);
  };
  const keyed = (rows: FmecaRow[]): Item[] => rows.map((row) => ({ key: nextKey.current++, row }));

  /** Puts other rows in the sheet, keeping the previous ones for "Undo". */
  const replace = useCallback((next: Item[], keep = true) => {
    setBefore(keep ? current.current : null);
    setItems(next);
    setVersion((v) => v + 1);
    setNotice([]);
    setProblem("");
  }, []);

  const showAll = () => {
    setSort("sheet");
    setFind("");
    setSeverity("");
  };

  const set = useCallback((key: number, field: FmecaField, value: string) => {
    untouched.current = false;
    setDirty(true);
    // "Undo" would now also take back what is typed here.
    setBefore(null);
    setItems((was) => was.map((i) => (i.key === key ? { key, row: { ...i.row, [field]: value } } : i)));
  }, []);

  const insert = useCallback((at: number, row: FmecaRow, field: FmecaField) => {
    if (current.current.length >= FMECA_LIMIT) return setProblem(FMECA_TEXT[locale].full);
    const key = nextKey.current++;
    untouched.current = false;
    setDirty(true);
    replace([...current.current.slice(0, at), { key, row }, ...current.current.slice(at)]);
    showAll();
    setPage(Math.floor(at / PAGE));
    focus.current = `[data-fmeca-row="${key}"] [data-fmeca="${field}"]`;
  }, [locale, replace]);

  const addMode = useCallback((key: number) => {
    const at = current.current.findIndex((i) => i.key === key);
    const from = current.current[at]?.row;
    if (!from) return;
    const { item, func, phase, source, lambda, time } = from;
    insert(at + 1, emptyFmecaRow({ id: String(lastNumber(current.current) + 1), item, func, phase, source, lambda, time }), "mode");
  }, [insert]);

  const remove = useCallback((key: number) => {
    untouched.current = false;
    setDirty(true);
    replace(current.current.filter((i) => i.key !== key));
  }, [replace]);

  useEffect(() => {
    if (!focus.current) return;
    const el = table.current?.querySelector<HTMLElement>(focus.current);
    if (el) {
      focus.current = "";
      el.focus();
    }
  });

  // The order is worked out when it is asked for, so that a row does not move while it is typed in.
  const order = useMemo(() => {
    const rows = current.current.map((i) => i.row);
    return fmecaView(rows, fmecaSheet(rows), sort, find, severity).map((n) => current.current[n]!.key);
  }, [sort, find, severity, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const typed = useDeferredValue(items);
  const sheet = useMemo(() => fmecaSheet(typed.map((i) => i.row)), [typed]);
  const computedOf = useMemo(() => new Map(typed.map((i, n) => [i.key, n])), [typed]);
  const places = useMemo(() => new Map(items.map((i, n) => [i.key, n])), [items]);
  const matrix = useMemo(() => fmecaMatrix(typed.map((i) => i.row), sheet, by, million ? 1e6 : 1), [typed, sheet, by, million]);

  const number = (v: number | null | undefined) => (v === null || v === undefined ? "—" : formatCriticality(million ? v * 1e6 : v));
  const crText = (g: FmecaItemCr | undefined) => (!g || g.cr === null ? "—" : `${g.missing ? "≥ " : ""}${number(g.cr)}`);
  const times = million ? " × 10⁶" : "";

  const pages = Math.max(1, Math.ceil(order.length / PAGE));
  const at = Math.min(page, pages - 1);
  const visible = order.slice(at * PAGE, (at + 1) * PAGE);

  function goTo(n: number, problemCode: FmecaProblem) {
    const item = typed[n];
    if (!item) return;
    showAll();
    setPage(Math.floor((places.get(item.key) ?? 0) / PAGE));
    const field: FmecaField = problemCode === "item-missing" ? "item" : problemCode === "mode-missing" ? "mode" : problemCode === "duplicate-id" ? "id"
      : problemCode === "rpn-bad" ? "s" : problemCode.split("-")[0] as FmecaField;
    if (field === "s") setRpn(true);
    focus.current = `[data-fmeca-row="${item.key}"] [data-fmeca="${field}"]`;
    // The page may stay as it is, so that nothing would be drawn again.
    setVersion((v) => v + 1);
  }

  async function openSheet(chosen: File) {
    setProblem("");
    setNotice([]);
    if (chosen.size > FILE_LIMIT) return setProblem(t.fileProblem.tooLarge);
    let read: FmecaImport;
    try {
      const start = new Uint8Array(await chosen.slice(0, 4).arrayBuffer());
      if ((start[0] === 0x50 && start[1] === 0x4b) || (start[0] === 0xd0 && start[1] === 0xcf)) {
        const answer = await readWorkbook(chosen);
        if ("problem" in answer) return setProblem(t.fileProblem[answer.problem === "encrypted-or-xls" ? "oldExcel" : "unreadable"]);
        // The first visible sheet that is a worksheet of this kind.
        const tries = answer.sheets.filter((s) => !s.hidden).map((s) => fmecaFromSheet(s.rows));
        read = tries.find((r) => r.ok) ?? tries[0] ?? { ok: false, problem: "no-rows" };
      } else {
        const bytes = new Uint8Array(await chosen.arrayBuffer());
        if (bytes[0] !== 0xff && bytes[0] !== 0xfe && bytes.includes(0)) return setProblem(t.fileProblem.unreadable);
        read = fmecaFromCsv(bytes);
      }
    } catch {
      return setProblem(t.fileProblem.unreadable);
    }
    if (!read.ok) return setProblem(t.fileProblem[read.problem]);
    replace(keyed(read.rows));
    showAll();
    setPage(0);
    untouched.current = false;
    setDirty(false);
    if (read.rows.some((r) => r.s || r.o || r.d)) setRpn(true);
    setNotice([t.opened(read.rows.length), ...(read.ignored.length ? [t.ignored(read.ignored.join(", "))] : [])]);
  }

  async function openRates(chosen: File) {
    setProblem("");
    setNotice([]);
    if (chosen.size > FILE_LIMIT) return setProblem(t.fileProblem.tooLarge);
    let board;
    try {
      const text = await chosen.text();
      const { fmecaFromMtbfProject, FmecaMtbfError } = await import("@testbench/bench-core/src/fmecamtbf");
      try {
        board = fmecaFromMtbfProject(text, rate);
      } catch (e) {
        return setProblem(t.ratesProblem[e instanceof FmecaMtbfError ? e.problem : "not-project"]);
      }
    } catch {
      return setProblem(t.fileProblem.unreadable);
    }
    const kept = untouched.current ? [] : current.current.filter((i) => !isUnstartedRow(i.row));
    if (kept.length + board.rows.length > FMECA_LIMIT) return setProblem(t.full);
    const first = lastNumber(kept) + 1;
    replace([...kept, ...keyed(board.rows.map((row, i) => ({ ...row, id: String(first + i) })))]);
    showAll();
    setPage(Math.floor(kept.length / PAGE));
    touched();
    setNotice([
      t.added(board.rows.length, board.environment),
      ...(board.unclassified ? [t.addedUnclassified(board.unclassified)] : []),
      ...(board.excluded ? [t.addedExcluded(board.excluded)] : []),
      ...(board.several ? [t.addedSeveral(board.several, rate === "part")] : []),
    ]);
  }

  const filled = () => items.map((i) => i.row).filter((r) => !isBlankRow(r));

  function exportCsv() {
    saveBlob(new Blob([fmecaCsv(filled(), million)], { type: "text/csv;charset=utf-8" }), "fmeca-worksheet.csv");
    setDirty(false);
  }

  async function exportXlsx() {
    const rows = filled();
    const all = fmecaSheet(rows);
    const scale = million ? 1e6 : 1;
    const blob = await writeXlsx([
      { name: "FMECA", rows: fmecaWorkbookRows(rows, million), widths: FMECA_FIELDS.map((f) => (NUMBERS.includes(f) || f === "id" ? 12 : 28)) },
      {
        name: "Item criticality",
        rows: [
          [FMECA_HEADERS.item, FMECA_HEADERS.severity, FMECA_HEADERS.phase, million ? "Cr x 10^6" : "Cr", "Failure modes", "Failure modes without Cm"],
          ...all.cr.map((g) => [g.item, g.severity, g.phase, g.cr === null ? "" : g.cr * scale, g.modes, g.missing]),
        ],
        widths: [32, 14, 28, 14, 14, 24],
      },
    ]);
    saveBlob(blob, "fmeca-worksheet.xlsx");
    setDirty(false);
  }

  const issues: { n: number; codes: FmecaProblem[] }[] = [];
  sheet.rows.forEach((r, n) => { if (r.problems.length) issues.push({ n, codes: r.problems }); });
  const notes = sheet.notes.map((n) =>
    n.kind === "lambda-differs" ? { tone: "text-body", text: t.lambdaDiffers(n.item, n.values.join(", ")) }
      : { tone: n.kind === "alpha-over" ? "text-err" : "text-mute", text: (n.kind === "alpha-over" ? t.alphaOver : t.alphaUnder)(`${n.item}${n.phase ? t.inPhase(n.phase) : ""}`, String(Number(n.sum.toPrecision(6)))) });
  notes.sort((a, b) => Number(b.tone === "text-err") - Number(a.tone === "text-err"));

  const label = "block font-mono text-[11px] text-mute";
  const head = "sticky top-0 z-20 border-b border-line-strong bg-elevated px-2 py-1.5 text-left align-bottom text-xs font-medium text-ink";

  return (
    <div className="space-y-5 rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-end gap-2">
        <button type="button" className={buttonCls} onClick={() => { replace(keyed(example(t))); showAll(); setPage(0); untouched.current = true; setDirty(false); }}>{t.example}</button>
        <button type="button" className={buttonCls} data-fmeca-clear onClick={() => { replace(keyed([emptyFmecaRow({ id: "1" })])); showAll(); setPage(0); untouched.current = true; setDirty(false); }}>{t.clear}</button>
        <button type="button" className={`${buttonCls} max-w-full`} onClick={() => sheetFile.current?.click()}>{t.open}</button>
        <input ref={sheetFile} type="file" accept=".csv,.tsv,.txt,.xlsx,.xlsm,text/csv" className="hidden" aria-label={t.open} data-fmeca-file
          onChange={(e) => { const chosen = e.target.files?.[0]; e.target.value = ""; if (chosen) void openSheet(chosen); }} />
        <button type="button" className={buttonCls} onClick={exportCsv}>{t.exportCsv}</button>
        <button type="button" className={buttonCls} onClick={() => void exportXlsx()}>{t.exportXlsx}</button>
        <button type="button" className={buttonCls} disabled={!before} onClick={() => { if (!before) return; replace(before, false); touched(); }}>{t.undo}</button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <button type="button" className={`${buttonCls} max-w-full`} onClick={() => ratesFile.current?.click()}>{t.rates}</button>
        <input ref={ratesFile} type="file" accept=".json,application/json" className="hidden" aria-label={t.rates} data-fmeca-rates
          onChange={(e) => { const chosen = e.target.files?.[0]; e.target.value = ""; if (chosen) void openRates(chosen); }} />
        <label className={`${label} min-w-0`}>
          {t.rateOf}
          <select value={rate} onChange={(e) => setRate(e.target.value as "part" | "line")} className={`${fieldCls} mt-0.5 block`}>
            <option value="part">{t.ratePart}</option>
            <option value="line">{t.rateLine}</option>
          </select>
        </label>
      </div>
      <p className="!mt-2 text-xs text-ok">{t.local} <span className="text-mute">{t.notKept}</span></p>
      {notice.length > 0 && <p role="status" className="break-words text-sm text-body">{notice.join(" ")}</p>}
      {problem && <p role="alert" className="text-sm text-err">{problem}</p>}

      <div className="grid grid-cols-2 items-end gap-2 md:grid-cols-4">
        <label className={`${label} min-w-0`}>
          {t.find}
          <input type="search" value={find} placeholder={t.findHint} data-fmeca-find onChange={(e) => { setFind(e.target.value); setPage(0); }} className={`${fieldCls} mt-0.5 w-full`} />
        </label>
        <label className={`${label} min-w-0`}>
          {t.severityFilter}
          <select value={severity} data-fmeca-severity onChange={(e) => { setSeverity(e.target.value); setPage(0); }} className={`${fieldCls} mt-0.5 w-full`}>
            <option value="">{t.all}</option>
            {FMECA_SEVERITY.map((c) => <option key={c.id} value={c.id}>{c.id} {t.severities[c.id]}</option>)}
            <option value="-">{t.none}</option>
          </select>
        </label>
        <label className={`${label} min-w-0`}>
          {t.sort}
          <select value={sort} data-fmeca-sort onChange={(e) => { setSort(e.target.value as FmecaSort); setPage(0); }} className={`${fieldCls} mt-0.5 w-full`}>
            {FMECA_SORTS.map((s) => <option key={s} value={s}>{t.sorts[s]}</option>)}
          </select>
        </label>
        <label className={`${label} min-w-0`}>
          {t.allTime}
          <span className="mt-0.5 flex gap-1">
            <input inputMode="decimal" value={allTime} data-fmeca-all-time onChange={(e) => setAllTime(e.target.value)} className={`${fieldCls} w-full`} />
            <button type="button" className={buttonCls} disabled={!allTime.trim()} onClick={() => { replace(items.map((i) => (isUnstartedRow(i.row) ? i : { key: i.key, row: { ...i.row, time: allTime.trim() } }))); touched(); }}>{t.apply}</button>
          </span>
        </label>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-body">
        <label className="flex items-center gap-2"><input type="checkbox" checked={million} onChange={(e) => setMillion(e.target.checked)} />{t.times}</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={rpn} data-fmeca-show-rpn onChange={(e) => setRpn(e.target.checked)} />{t.showRpn}</label>
      </div>

      <section className="space-y-2">
        <div ref={table} className="max-h-[70vh] overflow-auto rounded-btn border border-line-soft" data-fmeca-table>
          <table className="border-separate border-spacing-0">
            <thead>
              <tr>
                <th scope="col" className={`${head} left-0 !z-30`}>{t.row}</th>
                {fieldsShown(rpn).map((f) => <th key={f} scope="col" className={head}>{t.cols[f]}</th>)}
                <th scope="col" className={head}>{t.cm}{times}</th>
                <th scope="col" className={head}>{t.cr}{times}</th>
                {rpn && <th scope="col" className={head}>{t.rpn}</th>}
              </tr>
            </thead>
            <tbody>
              {visible.map((key) => {
                const n = places.get(key);
                if (n === undefined) return null;
                const c = computedOf.get(key);
                const result = c === undefined ? undefined : sheet.rows[c];
                return (
                  <RowView key={key} item={items[n]!} n={n + 1} why={result?.problems.map((p) => t.problems[p]).join("; ") ?? ""} risk={result?.rpn ?? null} cm={number(result?.cm)}
                    cr={crText(c === undefined ? undefined : sheet.cr[sheet.group[c]!])} rpn={rpn} t={t} set={set} addMode={addMode} remove={remove} />
                );
              })}
            </tbody>
          </table>
          {!visible.length && <p className="p-3 text-sm text-mute">{t.noRows}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={buttonCls} data-fmeca-add onClick={() => insert(items.length, emptyFmecaRow({ id: String(lastNumber(items) + 1) }), "item")}>{t.addRow}</button>
          {pages > 1 && (
            <>
              <button type="button" className={buttonCls} disabled={at === 0} onClick={() => setPage(at - 1)}>{t.previous}</button>
              <button type="button" className={buttonCls} disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>{t.next}</button>
            </>
          )}
          <span className="font-mono text-xs text-mute" data-fmeca-shown>{t.shown(at * PAGE + 1, at * PAGE + visible.length, order.length, items.length)}</span>
        </div>
        <p className="text-xs text-mute">{t.betaHint}</p>
      </section>

      <section aria-live="polite" data-fmeca-checks>
        <h3 className="mb-1 text-sm font-medium text-ink">{t.checks}</h3>
        {!issues.length && !notes.length && <p className="text-sm text-mute">{t.checksNone}</p>}
        <ul className="space-y-0.5 text-xs">
          {notes.slice(0, SHOWN_ISSUES).map((n) => <li key={n.text} className={`break-words ${n.tone}`}>{n.text}</li>)}
          {notes.length > SHOWN_ISSUES && <li className="text-mute">{t.more(notes.length - SHOWN_ISSUES)}</li>}
          {issues.slice(0, SHOWN_ISSUES).map((i) => (
            <li key={i.n} className="break-words text-body">
              <button type="button" className="underline underline-offset-4" onClick={() => goTo(i.n, i.codes[0]!)}>{t.rowProblem(i.n + 1)}</button>
              : {i.codes.map((c) => t.problems[c]).join("; ")}
            </li>
          ))}
          {issues.length > SHOWN_ISSUES && <li className="text-mute">{t.more(issues.length - SHOWN_ISSUES)}</li>}
        </ul>
      </section>

      <section data-fmeca-cr-table>
        <h3 className="mb-1 text-sm font-medium text-ink">{t.crHead}{times}</h3>
        {!sheet.cr.length ? <p className="text-sm text-mute">{t.crNone}</p> : (
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-mute">
                <tr>{[t.crItem, t.crCategory, t.crPhase, t.crValue, t.crModes].map((h) => <th key={h} scope="col" className="py-1 pr-3 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {sheet.cr.slice(0, SHOWN_CR).map((g) => (
                  <tr key={JSON.stringify([g.item, g.severity, g.phase])} className="border-t border-line-soft align-top">
                    <td className="break-all py-1 pr-3">{g.item}</td>
                    <td className="py-1 pr-3">{g.severity}</td>
                    <td className="py-1 pr-3">{g.phase || "—"}</td>
                    <td className="whitespace-nowrap py-1 pr-3 font-mono text-ink">{crText(g)}</td>
                    <td className="py-1">{g.modes}{g.missing ? <span className="text-xs text-mute"> · {t.crMissing(g.missing)}</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {sheet.cr.length > SHOWN_CR && <p className="text-xs text-mute">{t.crMore(sheet.cr.length - SHOWN_CR)}</p>}
        <p className="mt-1 text-xs text-mute">{t.crNote}</p>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium text-ink">{t.matrixHead}</h3>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-body" role="radiogroup" aria-label={t.matrixHead}>
          {(["cr", "level"] as const).map((v) => (
            <label key={v} className="flex items-center gap-2"><input type="radio" name="fmeca-matrix" checked={by === v} data-fmeca-by={v} onChange={() => setBy(v)} />{v === "cr" ? `${t.matrixCr}${times}` : t.matrixLevel}</label>
          ))}
        </div>
        <FmecaMatrix matrix={matrix} by={by} t={t} />
        {matrix.left > 0 && <p className="text-xs text-mute">{t.matrixLeft(matrix.left, by)}</p>}
        <p className="text-xs text-mute">{t.matrixNote}{by === "cr" && sheet.cr.some((g) => g.missing && g.cr !== null) ? ` ${t.matrixStar}` : ""}</p>
      </section>
    </div>
  );
}
