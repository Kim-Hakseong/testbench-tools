"use client";

import { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import {
  columnNames, findDecimal, findLayout, gageRr, GRR_DEFAULTS, rankTests, readLimits, readTests, splitTable, toNumber,
  type AnovaRow, type Cell, type DecimalSign, type GrrOptions, type GrrResult, type LimitTable, type Shares, type TableLayout,
} from "@testbench/bench-core/src/msa";
import type { SiteLocale } from "@/content/i18n";
import { ErrorBars, LineChart } from "@/components/tool/MsaCharts";
import { printHtml } from "@/components/tool/odfClient";
import { area, button, download, escapeHtml, field, mainButton, td, th, useMsaText, useTableFile, VERDICT_CLASS, VERDICT_WORD, type MsaText, type OpenedTable } from "@/components/tool/msaUi";

const EXAMPLE = "/samples/gage-rr-example.csv";
const ROWS_SHOWN = 25;
const LONGEST_PASTE = 8_000_000;

const SOURCE: Record<AnovaRow["source"], string> = {
  part: "Part", operator: "Operator / station", interaction: "Part × operator", repeatability: "Repeatability", total: "Total",
};
const SHARE_ROWS: { key: keyof Shares; name: string }[] = [
  { key: "grr", name: "Gage R&R" }, { key: "repeatability", name: "Repeatability" }, { key: "reproducibility", name: "Operator / station" }, { key: "part", name: "Part to part" }, { key: "total", name: "Total" },
];
const CAUSE = { repeatability: "Repeatability", operator: "Operator / station" };

/** The sheet with the most complete tests in it, so that a workbook with a cover sheet opens at the data. */
function dataSheet(table: OpenedTable): number {
  let best = 0;
  let most = 0;
  table.sheets.forEach((s, i) => {
    // Sheets with results also have numbers, but no complete study.
    const n = readTests(s.rows, findLayout(s.rows)).tests.filter((x) => gageRr(x).study !== null).length;
    if (n > most) { most = n; best = i; }
  });
  return best;
}

function Pick({ label, value, onChange, children }: { label: string; value: string | number; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-mute">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={field}>{children}</select>
    </label>
  );
}

function Amount({ label, value, onChange, step = "any" }: { label: string; value: number; onChange: (v: number) => void; step?: string }) {
  const [text, setText] = useState(String(value));
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-mute">
      {label}
      <input type="number" min="0" step={step} inputMode="decimal" value={text} className={field}
        onChange={(e) => { setText(e.target.value); const v = Number(e.target.value); if (e.target.value !== "" && v > 0) onChange(v); }} />
    </label>
  );
}

/** Shares of the variation: the calculated method, and the range method beside it. */
function ShareTable({ shares, text, width }: { shares: Shares; text: MsaText; width: number }) {
  const { t, num, fix } = text;
  return (
    <div className="overflow-x-auto rounded-btn border border-line-soft">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-line-soft"><th className={th}>{t("Source")}</th><th className={`${th} text-right`}>{t("Std. dev.")}</th><th className={`${th} text-right`}>{num(width)} × SD</th><th className={`${th} text-right`}>{t("% contribution")}</th><th className={`${th} text-right`}>{t("% study variation")}</th><th className={`${th} text-right`}>{t("% tolerance")}</th></tr></thead>
        <tbody>
          {SHARE_ROWS.map(({ key, name }) => {
            const s = shares[key];
            const inner = key === "repeatability" || key === "reproducibility";
            return (
              <tr key={key} className="border-b border-line-soft last:border-0">
                <td className={`${td} ${inner ? "pl-7 text-body" : "font-medium text-ink"}`}>{t(name)}</td>
                <td className={`${td} text-right font-mono text-ink`}>{num(s.sd)}</td><td className={`${td} text-right font-mono text-body`}>{num(s.sd * width)}</td>
                <td className={`${td} text-right font-mono text-body`}>{fix(s.contribution, 2)}</td><td className={`${td} text-right font-mono text-body`}>{fix(s.study, 2)}</td><td className={`${td} text-right font-mono text-body`}>{fix(s.tolerance, 2)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AnovaTable({ rows, text }: { rows: AnovaRow[]; text: MsaText }) {
  const { t, num, p } = text;
  return (
    <div className="overflow-x-auto rounded-btn border border-line-soft">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-line-soft"><th className={th}>{t("Source")}</th><th className={`${th} text-right`}>{t("df")}</th><th className={`${th} text-right`}>{t("Sum of squares")}</th><th className={`${th} text-right`}>{t("Mean square")}</th><th className={`${th} text-right`}>F</th><th className={`${th} text-right`}>p</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.source} className="border-b border-line-soft last:border-0">
              <td className={`${td} text-ink`}>{t(SOURCE[r.source])}</td><td className={`${td} text-right font-mono text-body`}>{r.df}</td>
              <td className={`${td} text-right font-mono text-body`}>{num(r.ss, 5)}</td><td className={`${td} text-right font-mono text-body`}>{r.ms === null ? "" : num(r.ms, 5)}</td>
              <td className={`${td} text-right font-mono text-body`}>{r.f === null ? "" : num(r.f, 5)}</td><td className={`${td} text-right font-mono text-body`}>{r.p === null ? "" : p(r.p)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const unitOf = (r: GrrResult): string => (r.test.unit ? ` [${r.test.unit}]` : "");

/** Everything about one test. */
function Detail({ r, options, text, limits, setLimits }: { r: GrrResult; options: GrrOptions; text: MsaText; limits: [string, string]; setLimits: (l: [string, string]) => void }) {
  const { t, say, num, fix, p, note } = text;
  const [table, setTable] = useState<"used" | "with" | "without">("used");
  const s = r.study;
  const anova = s && (table === "with" && s.withInteraction ? s.withInteraction : table === "without" ? s.withoutInteraction : s.pooled ? s.withoutInteraction : s.withInteraction!);
  return (
    <section aria-label={r.test.name} className="mt-6 border-t border-line-soft pt-5" data-detail>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-lg font-medium text-ink [overflow-wrap:anywhere]">{r.test.name}{unitOf(r)}</h3>
        <span className={`text-sm font-medium ${VERDICT_CLASS[r.verdict]}`}>{t(VERDICT_WORD[r.verdict])}{r.used !== null && ` · ${fix(r.used, 1)} % ${t(r.usedIs === "tolerance" ? "of the tolerance" : "of the study variation")}`}</span>
      </div>
      {r.notes.map((n, i) => <p key={i} className="mt-1 text-sm text-mute [overflow-wrap:anywhere]">{note(n)}</p>)}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        {([0, 1] as const).map((i) => (
          <label key={i} className="flex flex-col gap-1 text-xs text-mute">{t(i === 0 ? "Lower limit (LSL)" : "Upper limit (USL)")}
            <input value={limits[i]} inputMode="decimal" className={`${field} w-32 font-mono`} aria-invalid={toNumber(limits[i], ".") === undefined && toNumber(limits[i], ",") === undefined}
              onChange={(e) => setLimits(i === 0 ? [e.target.value, limits[1]] : [limits[0], e.target.value])} />
          </label>
        ))}
        {s && (s.guardedLsl !== null || s.guardedUsl !== null) && (
          <p className="pb-1.5 text-sm text-body">{t("With guard band:")} <span className="font-mono text-ink">{s.guardedLsl === null ? "–" : num(s.guardedLsl, 6)} … {s.guardedUsl === null ? "–" : num(s.guardedUsl, 6)}</span></p>
        )}
      </div>
      {s && anova && (
        <>
          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <LineChart title={t(s.operators.length > 1 ? "Mean of each part, by operator or station" : "Mean of each part")} labels={s.parts} series={s.operators.map((o, i) => ({ name: o || t("one operator"), y: s.means[i]! }))} xName={t("Part")} yName={t("Mean")} text={text} />
            <LineChart title={t("Range of the repeats")} labels={s.parts} series={s.operators.map((o, i) => ({ name: o || t("one operator"), y: s.ranges[i]!, points: true }))} levels={[{ y: s.rangeLimit, name: t("Upper limit"), dashed: true }]} fromZero xName={t("Part")} yName={t("Range")} text={text} />
          </div>
          <p className="mt-2 text-xs text-mute">{t("Parallel lines in the chart of the means: all measure alike. A point above the limit in the chart of the ranges: that repeat went wrong, look at it before you trust the study.")}</p>
          <h4 className="mt-5 text-sm font-medium text-ink">{t("Where the variation comes from (ANOVA)")}</h4>
          <div className="mt-2"><ShareTable shares={s.anova} text={text} width={options.width} /></div>
          <p className="mt-2 text-sm text-body">
            {t("Distinct categories (ndc)")}: <span className="font-mono text-ink">{s.ndc ?? "–"}</span>
            {s.repeatabilityRange && <> · {t("95 % range of the repeatability")}: <span className="font-mono text-ink">{num(s.repeatabilityRange[0])} … {num(s.repeatabilityRange[1])}</span></>}
          </p>
          <h4 className="mt-5 text-sm font-medium text-ink">{t("ANOVA table")}</h4>
          {s.withInteraction && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {([["used", "As calculated"], ["with", "With interaction"], ["without", "Without interaction"]] as const).map(([k, name]) => (
                <button key={k} type="button" aria-pressed={table === k} onClick={() => setTable(k)} className={`${button} ${table === k ? "border-mute text-ink" : ""}`}>{t(name)}</button>
              ))}
              <span className="text-xs text-mute">{say(s.pooled ? "Interaction p = {p}: pooled with the repeatability." : "Interaction p = {p}: kept.", { p: p(s.interactionP) })}</span>
            </div>
          )}
          <div className="mt-2"><AnovaTable rows={anova.rows} text={text} /></div>
          <details className="mt-4 rounded-btn border border-line-soft px-3 py-2">
            <summary className="cursor-pointer text-sm text-ink">{t("Average-and-range method, for comparison")}</summary>
            <div className="mt-3"><ShareTable shares={s.range} text={text} width={options.width} /></div>
            <p className="mt-2 text-xs text-mute">{t("Older reports use this method. It cannot see an interaction, so its result differs a little from the ANOVA.")}</p>
          </details>
          <details className="mt-2 rounded-btn border border-line-soft px-3 py-2">
            <summary className="cursor-pointer text-sm text-ink">{t("Numbers behind the charts")}</summary>
            <div className="mt-3 max-h-80 overflow-auto">
              <table className="text-sm"><thead><tr className="border-b border-line-soft"><th className={th}>{t("Operator")}</th><th className={th}>{t("Part")}</th><th className={th}>{t("Readings")}</th><th className={`${th} text-right`}>{t("Mean")}</th><th className={`${th} text-right`}>{t("Range")}</th></tr></thead>
                <tbody>{s.operators.flatMap((o, i) => s.parts.map((part, k) => (
                  <tr key={`${i}-${k}`} className="border-b border-line-soft last:border-0"><td className={`${td} text-body`}>{o || "–"}</td><td className={`${td} text-body`}>{part}</td><td className={`${td} font-mono text-body`}>{s.readings[i]![k]!.map((v) => num(v, 8)).join("  ")}</td><td className={`${td} text-right font-mono text-ink`}>{num(s.means[i]![k], 7)}</td><td className={`${td} text-right font-mono text-ink`}>{num(s.ranges[i]![k])}</td></tr>
                )))}</tbody></table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

export function MsaGrrPanel({ routeLang }: { routeLang: SiteLocale }) {
  const text = useMsaText(routeLang);
  const { t, say, fix, num, note } = text;
  const [pasted, setPasted] = useState("");
  const [table, setTable] = useState<OpenedTable | null>(null);
  const [sheet, setSheet] = useState(0);
  const [given, setGiven] = useState<Partial<TableLayout>>({});
  const [options, setOptions] = useState<GrrOptions>(GRR_DEFAULTS);
  const [limitText, setLimitText] = useState("");
  const [edits, setEdits] = useState<Record<string, [string, string]>>({});
  const [chosen, setChosen] = useState("");
  const [all, setAll] = useState(false);
  const [message, setMessage] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const detail = useRef<HTMLDivElement>(null);

  const fresh = useCallback(() => { setGiven({}); setEdits({}); setLimitText(""); setChosen(""); setAll(false); setMessage(""); }, []);
  const opened = useCallback((o: OpenedTable) => { fresh(); setPasted(""); setTable(o); setSheet(dataSheet(o)); }, [fresh]);
  const file = useTableFile(opened, routeLang);
  const { busy, problem } = file;
  // Results of the file before must not stand below the message about this one.
  const open = (f: File) => { fresh(); setTable(null); setPasted(""); return file.open(f); };

  async function example() {
    try {
      const r = await fetch(EXAMPLE);
      if (!r.ok) throw new Error();
      await open(new File([await r.blob()], "gage-rr-example.csv"));
    } catch {
      setMessage(t("The example could not be loaded. Is there a connection?"));
    }
  }
  function paste(v: string) {
    setTable(null);
    // The columns stay as chosen while someone corrects a number, but not for another table.
    if (Math.abs(v.length - pasted.length) > 40) fresh();
    setPasted(v.slice(0, LONGEST_PASTE));
  }

  const slowText = useDeferredValue(pasted);
  const rows = useMemo<Cell[][]>(() => (table ? table.sheets[sheet]?.rows ?? [] : slowText.trim() === "" ? [] : splitTable(slowText)), [table, sheet, slowText]);
  const guess = useMemo(() => findLayout(rows), [rows]);
  const decimal = useMemo(() => findDecimal(rows), [rows]);
  const layout = useMemo<TableLayout>(() => ({ ...guess, ...given }), [guess, given]);
  const names = useMemo(() => columnNames(rows, layout.header), [rows, layout.header]);
  const slowLimits = useDeferredValue(limitText);
  const typed = useMemo(() => {
    const { limits, bad } = readLimits(slowLimits);
    const merged: LimitTable = new Map(limits);
    const either = (s: string) => toNumber(s, layout.decimal) ?? toNumber(s, layout.decimal === "." ? "," : ".") ?? null;
    for (const [name, [lsl, usl]] of Object.entries(edits)) merged.set(name, { lsl: either(lsl), usl: either(usl), unit: limits.get(name)?.unit });
    return { limits: merged, bad };
  }, [slowLimits, edits, layout.decimal]);
  const read = useMemo(() => readTests(rows, layout, typed.limits), [rows, layout, typed]);
  const results = useMemo(() => rankTests(read.tests.map((x) => gageRr(x, options))), [read, options]);

  const count = (v: GrrResult["verdict"]) => results.filter((r) => r.verdict === v).length;
  const [ok, marginal, bad] = [count("ok"), count("marginal"), count("bad")];
  const check = results.length - ok - marginal - bad;
  const judged = results.filter((r) => r.used !== null);
  const picked = results.find((r) => r.test.name === chosen) ?? judged[0] ?? results[0];
  const shape = judged[0]?.study;
  const shown = all ? results : results.slice(0, ROWS_SHOWN);
  const choose = (name: string) => { setChosen(name); requestAnimationFrame(() => detail.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })); };

  /** With the decimal sign of the data, so that the same program reads it back. */
  function sheetOf(separator: string): string {
    const n = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? "" : layout.decimal === "," ? String(v).replace(".", ",") : String(v));
    const cell = (s: string) => (s.includes(separator) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : separator === "\t" ? s.replace(/\t/g, " ") : s);
    const head = ["Test", "Unit", "Verdict", "% tolerance", "% study variation", "ndc", "Mean", "Gage R&R SD", "Repeatability SD", "Operator SD", "Part SD", "Interaction p", "LSL", "USL", "LSL with guard band", "USL with guard band", "Note"];
    return [head.map(t), ...results.map((r) => {
      const s = r.study;
      return [r.test.name, r.test.unit, t(VERDICT_WORD[r.verdict]), n(s?.anova.grr.tolerance), n(s?.anova.grr.study), n(s?.ndc), n(s?.mean), n(s?.anova.grr.sd), n(s?.anova.repeatability.sd), n(s?.anova.reproducibility.sd), n(s?.anova.part.sd), n(s?.interactionP), n(r.test.lsl), n(r.test.usl), n(s?.guardedLsl), n(s?.guardedUsl), r.notes.map(note).join(" ")];
    })].map((r) => r.map(cell).join(separator)).join("\r\n");
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(sheetOf("\t"));
      setMessage(t("Copied. Paste it into Excel or an e-mail."));
    } catch {
      setMessage(t("The browser did not allow copying. Use the CSV file instead."));
    }
  }
  function print() {
    const e = escapeHtml;
    const rowsOf = (list: (string | number)[][]) => list.map((r) => `<tr>${r.map((c, i) => `<td${i > 1 ? ' class="n"' : ""}>${e(String(c))}</td>`).join("")}</tr>`).join("");
    const headOf = (h: string[]) => `<tr>${h.map((c, i) => `<th${i > 1 ? ' class="n"' : ""}>${e(c)}</th>`).join("")}</tr>`;
    const s = picked?.study;
    const charts = [...(detail.current?.querySelectorAll("figure") ?? [])].map((f) => f.outerHTML).join("");
    const share = (x: Shares) => `<table>${headOf([t("Source"), "", t("Std. dev."), t("% contribution"), t("% study variation"), t("% tolerance")])}${rowsOf(SHARE_ROWS.map(({ key, name }) => [t(name), "", num(x[key].sd), fix(x[key].contribution, 2), fix(x[key].study, 2), fix(x[key].tolerance, 2)]))}</table>`;
    printHtml(`<!doctype html><meta charset="utf-8"><title>${e(t("Gage R&R report"))}</title><style>
:root{--tb-series-1:#257de0;--tb-series-2:#f47230;--tb-series-3:#00b894;--tb-mute:#555;--tb-border-soft:#ddd;--tb-border-structural:#bbb;--tb-surface:#fff;--tb-err:#c00}
@page{margin:14mm}body{font:10pt/1.4 system-ui,sans-serif;color:#111}h1{font-size:16pt;margin:0 0 2mm}h2{font-size:12pt;margin:7mm 0 2mm;break-after:avoid}table{border-collapse:collapse;width:100%;font-size:8.5pt}td,th{border-bottom:1px solid #ccc;padding:1mm 1.5mm;text-align:left}th{border-bottom:1px solid #555}.n{text-align:right;white-space:nowrap}tr,figure,.k{break-inside:avoid}figure{margin:3mm 0}figure ul{display:flex;gap:5mm;list-style:none;padding:0;margin:1mm 0;font-size:8.5pt}.sr-only{display:none}.m{color:#555}</style>
<h1>${e(t("Gage R&R report"))}</h1><p class="m">${e([table?.file, new Date().toLocaleDateString(), shape && say("{p} parts, {o} operators or stations, {t} trials", { p: shape.parts.length, o: shape.operators.length, t: shape.trials })].filter(Boolean).join(" · "))}</p>
<p>${e(headline)}</p><p class="m">${e(`${say("OK up to {good} %, not OK above {bad} %. Width: {width} standard deviations. ANOVA.", { good: num(options.good), bad: num(options.bad), width: num(options.width) })} ${t("Interaction")}: ${t({ auto: "pool if not significant", keep: "always keep", pool: "always pool" }[options.interaction])}${options.interaction === "auto" ? ` (p > ${num(options.alpha)})` : ""}`)}</p>
<table>${headOf([t("Test"), t("Verdict"), t("% tolerance"), t("% study variation"), "ndc", t("Gage R&R SD"), "LSL", "USL"])}${rowsOf(results.map((r) => [r.test.name + unitOf(r), t(VERDICT_WORD[r.verdict]), fix(r.study?.anova.grr.tolerance, 1), fix(r.study?.anova.grr.study, 1), r.study?.ndc ?? "–", num(r.study?.anova.grr.sd), num(r.test.lsl, 8), num(r.test.usl, 8)]))}</table>
${picked && s ? `<div class="k"><h2>${e(picked.test.name + unitOf(picked))}: ${e(t(VERDICT_WORD[picked.verdict]))}</h2>${share(s.anova)}</div>${charts}` : ""}
<p class="m">testbench.tools/tools/gage-rr-calculator</p>`);
  }

  const headline = results.length === 0 ? "" : judged.length === 0 ? t("No test could be judged. The notes in the table say why.")
    : bad > 0 ? say(bad === 1 ? "1 of {n} tests is measured too poorly for its limits." : "{bad} of {n} tests are measured too poorly for their limits.", { bad, n: results.length })
      : marginal > 0 ? say("No test is bad, {m} of {n} are marginal.", { m: marginal, n: results.length }) : check > 0 ? say("All {n} tests that could be judged are OK.", { n: judged.length }) : t(results.length === 1 ? "The measurement is good enough for its limits." : "All tests are OK.");
  const columnPick = (role: "part" | "operator" | "trial" | "test" | "value", label: string, none: string | null) => (
    <Pick label={label} value={layout[role]} onChange={(v) => setGiven((g) => ({ ...g, [role]: Number(v) }))}>
      {none !== null && <option value={-1}>{none}</option>}
      {names.slice(0, 2000).map((n, i) => <option key={i} value={i}>{n}</option>)}
    </Pick>
  );
  const currentLimits: [string, string] = picked ? edits[picked.test.name] ?? [picked.test.lsl === null ? "" : num(picked.test.lsl, 12), picked.test.usl === null ? "" : num(picked.test.usl, 12)] : ["", ""];
  const list = layout.test >= 0;

  return (
    <div>
      <div onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) void open(f); }}
        className={`rounded-card border border-dashed p-3 transition-colors ${dragOver ? "border-ok bg-elevated" : "border-line-strong"}`}>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={mainButton} onClick={() => input.current?.click()}>{t("Open CSV or Excel file")}</button>
          <button type="button" className={button} onClick={() => void example()}>{t("Example: 24 tests, 3 stations")}</button>
          {(table || pasted) && <button type="button" className={button} onClick={() => { fresh(); setTable(null); setPasted(""); }}>{t("Clear")}</button>}
          <span className="font-mono text-xs text-ok">{t("Your data never leaves your browser.")}</span>
          {/* No `accept`: phones grey out files whose ending they do not know. */}
          <input ref={input} type="file" className="hidden" aria-label={t("Open CSV or Excel file")} onChange={(e) => { const f = e.target.files?.[0]; if (f) void open(f); e.target.value = ""; }} />
        </div>
        {table ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-body">
            <span className="font-mono text-ink [overflow-wrap:anywhere]">{table.file}</span>
            {table.sheets.length > 1 && <select value={sheet} aria-label={t("Sheet")} className={field} onChange={(e) => { fresh(); setSheet(Number(e.target.value)); }}>{table.sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</select>}
            <span className="text-mute">{say("{r} rows, {c} columns", { r: rows.length, c: names.length })}</span>
            {table.sheets[sheet]?.cut && <span className="text-warn">{t("Only the first part of this very large sheet was read.")}</span>}
          </div>
        ) : (
          <textarea value={pasted} onChange={(e) => paste(e.target.value)} rows={6} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" className={`${area} mt-3`} aria-label={t("Paste your data")}
            placeholder={`${t("Or paste cells from Excel. One row per run, one column per test:")}\n\nPart\tOperator\tTrial\t5 V rail\tRipple\nSN101\tKim\t1\t5.012\t21.4\nSN101\tKim\t2\t5.013\t20.9\nSN102\tKim\t1\t4.987\t23.0`} />
        )}
      </div>
      <div aria-live="polite">
        {busy && <p className="mt-3 font-mono text-xs text-mute">{say("Reading {name}…", { name: busy })}</p>}
        {problem && <p className="mt-3 rounded-btn border border-err/40 px-3 py-2 text-sm text-err" role="alert">{t(problem)}</p>}
      </div>

      {rows.length > 0 && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {columnPick("part", t("Part"), null)}
            {columnPick("operator", t("Operator or station"), t("only one"))}
            {columnPick("trial", t("Trial number"), t("no such column"))}
            <Pick label={t("Tests are in")} value={list ? "list" : "wide"} onChange={(v) => setGiven((g) => {
              const free = names.map((_, i) => i).filter((i) => ![layout.part, layout.operator, layout.trial].includes(i));
              return v === "wide" ? { ...g, test: -1, value: -1 } : { ...g, test: free[0] ?? 0, value: free[1] ?? 0 };
            })}>
              <option value="wide">{t("columns")}</option>
              <option value="list">{t("rows")}</option>
            </Pick>
            {list && columnPick("test", t("Name of the test"), null)}
            {list && columnPick("value", t("Reading"), null)}
            <Pick label={t("Decimal sign")} value={layout.decimal} onChange={(v) => setGiven((g) => ({ ...g, decimal: v as DecimalSign }))}>
              <option value=".">{t("point (1.5)")}</option><option value=",">{t("comma (1,5)")}</option>
            </Pick>
          </div>
          {!decimal.sure && !given.decimal && <p className="mt-2 text-sm text-warn">{t("Some numbers could be read in two ways. Please check the decimal sign.")}</p>}
          {read.notes.map((n, i) => <p key={i} className="mt-2 text-sm text-warn [overflow-wrap:anywhere]">{note(n)}</p>)}
          {read.unused.length > 0 && <p className="mt-2 text-xs text-mute [overflow-wrap:anywhere]">{say("Not used as tests: {names}", { names: read.unused.slice(0, 8).join(", ") + (read.unused.length > 8 ? " …" : "") })}</p>}

          <details className="mt-3 rounded-btn border border-line-soft px-3 py-2">
            <summary className="cursor-pointer text-sm text-ink">{t("Limits (LSL, USL)")}</summary>
            <p className="mt-2 text-xs text-mute">{t("One line per test: name, lower limit, upper limit, unit. A * as the name means all other tests. In the file, rows named LSL, USL and Unit above the column names do the same.")}</p>
            <button type="button" className={`${button} mt-2`} disabled={read.tests.length === 0} onClick={() => { setEdits({}); setLimitText(read.tests.map((x) => [x.name, x.lsl === null ? "" : String(x.lsl), x.usl === null ? "" : String(x.usl), x.unit].join("\t")).join("\n")); }}>{t("Fill in the names of the tests")}</button>
            <textarea value={limitText} onChange={(e) => setLimitText(e.target.value)} rows={5} wrap="off" spellCheck={false} className={`${area} mt-2`} aria-label={t("Limits (LSL, USL)")} placeholder={"5 V rail\t4.9\t5.1\tV\nRipple\t\t50\tmV"} />
            {typed.bad.length > 0 && <p className="mt-1 text-sm text-warn [overflow-wrap:anywhere]">{say("Not understood: {line}", { line: typed.bad[0]! })}</p>}
          </details>
          <details className="mt-2 rounded-btn border border-line-soft px-3 py-2">
            <summary className="cursor-pointer text-sm text-ink">{t("Rules")}</summary>
            <div className="mt-3 grid grid-cols-2 gap-3 pb-1 sm:grid-cols-3">
              <Pick label={t("Judge by")} value={options.judge} onChange={(v) => setOptions((o) => ({ ...o, judge: v as GrrOptions["judge"] }))}><option value="tolerance">{t("tolerance")}</option><option value="study">{t("study variation")}</option><option value="worse">{t("the worse of both")}</option></Pick>
              <Amount label={t("OK up to, %")} value={options.good} onChange={(good) => setOptions((o) => ({ ...o, good }))} />
              <Amount label={t("Not OK above, %")} value={options.bad} onChange={(b) => setOptions((o) => ({ ...o, bad: b }))} />
              <Pick label={t("Interaction")} value={options.interaction} onChange={(v) => setOptions((o) => ({ ...o, interaction: v as GrrOptions["interaction"] }))}><option value="auto">{t("pool if not significant")}</option><option value="keep">{t("always keep")}</option><option value="pool">{t("always pool")}</option></Pick>
              <Amount label={t("Significant below p =")} value={options.alpha} onChange={(alpha) => setOptions((o) => ({ ...o, alpha }))} />
              <Amount label={t("Study width, standard deviations")} value={options.width} onChange={(width) => setOptions((o) => ({ ...o, width }))} />
              <Amount label={t("Guard band, standard deviations")} value={options.guard} onChange={(guard) => setOptions((o) => ({ ...o, guard }))} />
            </div>
          </details>
        </>
      )}

      {table && rows.length === 0 && <p className="mt-4 text-sm text-warn" role="status">{t("There are no numbers.")}</p>}
      {rows.length > 0 && results.length === 0 && <p className="mt-4 text-sm text-warn" role="status">{t("No column with numbers was found. Check which column holds what.")}</p>}

      {results.length > 0 && picked && (
        <div className="mt-6" data-results>
          <p className="text-lg font-medium text-ink" aria-live="polite">{headline}</p>
          {shape && <p className="mt-0.5 text-sm text-mute">{say("{p} parts, {o} operators or stations, {t} trials", { p: shape.parts.length, o: shape.operators.length, t: shape.trials })}</p>}
          {results.length > 1 && (
            <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([["OK", ok, "text-ok"], ["Marginal", marginal, "text-warn"], ["Not OK", bad, "text-err"], ["Check data", check, "text-warn"]] as const).map(([name, n, c]) => (
                <div key={name} className="rounded-btn border border-line-soft bg-elevated px-3 py-2"><dt className={`text-xs ${n > 0 ? c : "text-mute"}`}>{t(name)}</dt><dd className="text-2xl font-medium text-ink">{n}</dd></div>
              ))}
            </dl>
          )}
          {judged.length > 1 && (
            <section className="mt-5">
              <h3 className="text-sm font-medium text-ink">{say(judged.length > 10 ? "The ten worst tests, measuring error in % of the {what}" : "Measuring error in % of the {what}", { what: t(options.judge === "study" || judged.every((r) => r.usedIs === "study") ? "study variation" : options.judge === "worse" ? "tolerance or study variation, whichever is worse" : "tolerance") })}</h3>
              <ErrorBars bars={judged.slice(0, 10).map((r) => ({ key: r.test.name, name: r.test.name, value: r.used!, verdict: t(VERDICT_WORD[r.verdict]), verdictClass: VERDICT_CLASS[r.verdict] }))} good={options.good} bad={options.bad} choose={choose} chosen={picked.test.name} text={text} />
              {options.judge === "tolerance" && judged.some((r) => r.usedIs === "study") && <p className="mt-1 text-xs text-mute">{t("Tests without limits are judged by the study variation.")}</p>}
            </section>
          )}
          <div className="mt-5 overflow-x-auto rounded-btn border border-line-soft">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line-soft"><th className={th}>{t("Test")}</th><th className={th}>{t("Verdict")}</th><th className={`${th} text-right`}>{t("% tolerance")}</th><th className={`${th} text-right`}>{t("% study variation")}</th><th className={`${th} text-right`}>ndc</th><th className={`${th} text-right`}>{t("Gage R&R SD")}</th><th className={th}>{t("Larger cause")}</th><th className={th}>{t("Note")}</th></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.test.name} className={`border-b border-line-soft last:border-0 ${r === picked ? "bg-elevated" : ""}`}>
                    <td className={`${td} max-w-[220px]`}><button type="button" className="block max-w-full truncate text-left text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink" onClick={() => choose(r.test.name)} title={r.test.name}>{r.test.name}</button></td>
                    <td className={`${td} font-medium ${VERDICT_CLASS[r.verdict]}`}>{t(VERDICT_WORD[r.verdict])}</td>
                    <td className={`${td} text-right font-mono text-ink`}>{fix(r.study?.anova.grr.tolerance, 1)}</td><td className={`${td} text-right font-mono text-body`}>{fix(r.study?.anova.grr.study, 1)}</td>
                    <td className={`${td} text-right font-mono text-body`}>{r.study?.ndc ?? "–"}</td><td className={`${td} text-right font-mono text-body`}>{num(r.study?.anova.grr.sd)}</td>
                    <td className={`${td} text-body`}>{r.larger ? t(CAUSE[r.larger]) : "–"}</td><td className="min-w-[220px] px-3 py-1.5 text-xs text-mute">{r.notes.map(note).join(" ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {results.length > ROWS_SHOWN && <button type="button" className={button} onClick={() => setAll(!all)}>{all ? t("Show fewer") : say("Show all {n} tests", { n: results.length })}</button>}
            <button type="button" className={button} onClick={() => void copy()}>{t("Copy table")}</button>
            <button type="button" className={button} onClick={() => download("gage-rr-results.csv", sheetOf(layout.decimal === "," ? ";" : ","))}>{t("Save as CSV")}</button>
            <button type="button" className={button} onClick={print}>{t("Print report")}</button>
          </div>
          {message && <p className="mt-2 text-sm text-mute" role="status">{message}</p>}
          <div ref={detail}><Detail key={picked.test.name} r={picked} options={options} text={text} limits={currentLimits} setLimits={(l) => setEdits((e) => ({ ...e, [picked.test.name]: l }))} /></div>
        </div>
      )}
      {results.length === 0 && message && <p className="mt-2 text-sm text-warn" role="status">{message}</p>}
    </div>
  );
}
