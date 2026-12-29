"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
// Imported by path, not through the package index: the handbook data is large
// and no other tool page should have to load it.
import {
  MTBF217_ENVIRONMENTS, asStress, bomLines, decodeBomText, emptyLine, findBomHeader, formatHours, formatRate,
  linesFromBom, loadMtbfProject, mtbfCsv, mtbfReport, mtbfSummary, parseBomText, saveMtbfProject,
  type BomMapping, type MtbfLang, type MtbfLine,
} from "@testbench/bench-core/src/mtbf217";
import { ResultCard } from "@/components/tool/ResultCard";
import { saveBlob } from "@/components/tool/filekit";
import type { XlsxAnswer } from "@/workers/xlsx.worker";
import { BomImport, MtbfLineCard, buttonCls, fieldCls, type BomFile, type Row } from "./MtbfParts";
import { MTBF_TEXT } from "./mtbfText";

const PAGE = 50;
const FILE_LIMIT = 20 * 1024 * 1024;

const sample = (ref: string, qty: string, family: string): MtbfLine => asStress(emptyLine({ ref, qty }), family);
const START: Row[] = [
  sample("U1", "1", "ic-mos-microprocessor"),
  sample("C1-C20", "20", "capacitor-CDR"),
  sample("R1-R30", "30", "resistor-RM"),
  sample("J1", "1", "connector-rectangular"),
  sample("PCB1", "1", "board-smt"),
].map((line, i) => ({ key: i + 1, line }));

type Filter = "all" | "out" | "guessed" | "toFix";

/** The sheets of a workbook as text, read in a worker so that a damaged file cannot stop the page. */
function readWorkbook(file: File): Promise<XlsxAnswer> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL("../../workers/xlsx.worker.ts", import.meta.url));
    const end = (answer: XlsxAnswer) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(answer);
    };
    const timer = setTimeout(() => end({ problem: "damaged" }), 20_000);
    worker.onmessage = (e: MessageEvent<XlsxAnswer>) => end(e.data);
    worker.onerror = () => end({ problem: "damaged" });
    worker.postMessage(file);
  });
}

export function MtbfTool({ locale = "en" }: { locale?: MtbfLang }) {
  const t = MTBF_TEXT[locale];
  const [env, setEnv] = useState(MTBF217_ENVIRONMENTS[1]!);
  const [title, setTitle] = useState("");
  const [rows, setRows] = useState<Row[]>(START);
  const [open, setOpen] = useState(() => new Set(START.map((r) => r.key)));
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(0);
  const [bom, setBom] = useState<BomFile | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [problem, setProblem] = useState("");
  const [report, setReport] = useState("");
  const nextKey = useRef(START.length + 1);
  const bomInput = useRef<HTMLInputElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  const lines = useMemo(() => rows.map((r) => r.line), [rows]);
  const summary = useMemo(() => mtbfSummary(lines, env), [lines, env]);
  // A report shows the list as it was; a change makes it stale.
  useEffect(() => setReport(""), [lines, env, title]);

  const shown = useMemo(
    () =>
      rows.map((row, i) => ({ row, result: summary.results[i]! })).filter(({ row, result }) =>
        filter === "all" ? true : filter === "out" ? row.line.method === "unclassified" : filter === "guessed" ? row.line.estimated : result.state === "error"),
    [rows, summary, filter],
  );
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const at = Math.min(page, pages - 1);
  const total = summary.errors === 0 ? summary.fpmh : null;

  const change = useCallback((key: number, edit: (line: MtbfLine) => MtbfLine) => {
    setRows((p) => p.map((r) => (r.key === key ? { key, line: edit(r.line) } : r)));
    // A line that has just been given a method shows its inputs.
    setOpen((o) => (o.has(key) ? o : new Set(o).add(key)));
  }, []);
  const remove = useCallback((key: number) => setRows((p) => p.filter((r) => r.key !== key)), []);
  const toggle = useCallback((key: number) => setOpen((o) => {
    const next = new Set(o);
    if (!next.delete(key)) next.add(key);
    return next;
  }), []);

  function show(f: Filter) {
    setFilter(f);
    setPage(0);
  }

  function add() {
    const key = nextKey.current++;
    const line = asStress(emptyLine({ ref: `X${key}` }), "resistor-RM");
    setRows((p) => [...p, { key, line }]);
    setOpen((o) => new Set(o).add(key));
    setFilter("all");
    setPage(Math.ceil((rows.length + 1) / PAGE) - 1);
  }

  function replaceList(next: MtbfLine[]) {
    const list = next.map((line) => ({ key: nextKey.current++, line }));
    setRows(list);
    setOpen(new Set());
    show("all");
  }

  async function openBom(file: File) {
    setProblem("");
    setNotes([]);
    setBom(null);
    if (file.size > FILE_LIMIT) return setProblem(t.tooLarge);
    const start = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if ((start[0] === 0x50 && start[1] === 0x4b) || (start[0] === 0xd0 && start[1] === 0xcf)) {
      const answer = await readWorkbook(file);
      if ("problem" in answer) return setProblem(answer.problem === "encrypted-or-xls" ? t.oldExcel : t.unreadable);
      const sheets = answer.sheets.filter((s) => !s.hidden && s.rows.length).map((s) => {
        const text = Array.from(s.rows, (r) => Array.from(r ?? [], (c) => (c === null || c === undefined ? "" : String(c))));
        return { name: s.name, rows: text, header: findBomHeader(text) };
      });
      if (!sheets.length) return setProblem(t.noLines);
      setBom({ name: file.name, sheets });
    } else {
      const text = decodeBomText(new Uint8Array(await file.arrayBuffer()));
      if (text.includes("\u0000")) return setProblem(t.unreadable);
      const table = parseBomText(text);
      if (!table.length) return setProblem(t.noLines);
      setBom({ name: file.name, sheets: [{ name: file.name, rows: table, header: findBomHeader(table) }] });
    }
  }

  function importBom(table: string[][], header: number, map: BomMapping) {
    const read = bomLines(table, header, map);
    replaceList(linesFromBom(read.lines));
    const odd = read.lines.filter((l) => l.warnings.includes("qty-mismatch") || l.warnings.includes("qty-bad"));
    setNotes([
      t.imported(read.lines.length),
      ...(odd.length ? [t.mismatch(odd.length, odd.slice(0, 5).map((l) => l.ref).join("; ") + (odd.length > 5 ? " …" : ""))] : []),
      ...(read.cut ? [t.cut] : []),
    ]);
    setTitle((old) => old || bom!.name.replace(/\.[^.]+$/, ""));
    setBom(null);
  }

  async function openProject(file: File) {
    setProblem("");
    setNotes([]);
    setBom(null);
    if (file.size > FILE_LIMIT) return setProblem(t.tooLarge);
    try {
      const p = loadMtbfProject(await file.text());
      replaceList(p.lines);
      setEnv(p.environment);
      setTitle(p.title);
    } catch (e) {
      setProblem(`${t.projectError}: ${(e as Error).message}`);
    }
  }

  const openFile = (file: File) => void (/\.json$/i.test(file.name) ? openProject(file) : openBom(file));

  const picked = (open_: (f: File) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) open_(file);
  };

  const today = () => new Date().toLocaleDateString("sv-SE");
  const chip = (f: Filter, label: string, n: number) => (
    <button type="button" aria-pressed={filter === f} className={`${buttonCls} ${filter === f ? "border-mute text-ink" : ""}`} onClick={() => show(f)}>
      {label} ({n})
    </button>
  );

  return (
    <div
      className="space-y-4 rounded-card border border-line-strong bg-surface p-4 sm:p-5"
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
      onDrop={(e) => {
        const file = e.dataTransfer.files[0];
        if (!file) return;
        e.preventDefault();
        openFile(file);
      }}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor="mtbf-env" className="font-mono text-xs text-mute">{t.env}</label>
          <select id="mtbf-env" value={env} onChange={(e) => setEnv(e.target.value)} className={`${fieldCls} border-line-strong`}>
            {MTBF217_ENVIRONMENTS.map((e) => <option key={e}>{e}</option>)}
          </select>
          <label htmlFor="mtbf-title" className="mt-3 block font-mono text-xs text-mute">{t.title}</label>
          <input id="mtbf-title" value={title} onChange={(e) => setTitle(e.target.value)} className={`${fieldCls} border-line-strong`} />
          <p className="mt-3 text-xs text-mute">{t.intro}</p>
        </div>
        <div className="min-w-0 space-y-2.5" aria-live="polite">
          {summary.errors > 0 ? (
            <p className="rounded-btn border border-err/40 px-3 py-2 text-sm text-err">
              {summary.errors === 1 ? t.oneError : t.errors(summary.errors)}
            </p>
          ) : summary.mtbf === null ? (
            <p className="rounded-btn border border-line-strong px-3 py-2 text-sm text-mute">{t.empty}</p>
          ) : (
            <>
              <ResultCard label={t.mtbf} value={`${formatHours(summary.mtbf)} h`} size="lg" />
              <ResultCard label={t.failureRate} value={`${formatRate(summary.fpmh)} FPMH = ${formatRate(summary.fpmh * 1000)} FIT`} />
              <ResultCard label={t.years} value={formatRate(summary.mtbf / 8760)} />
            </>
          )}
          {summary.unclassified.lines > 0 && (
            <p className="rounded-btn border border-err/40 px-3 py-2 text-sm text-err" data-not-in-total>
              {t.notIn(summary.unclassified.lines, summary.unclassified.parts)}{" "}
              <button type="button" className="underline underline-offset-4" onClick={() => show("out")}>{t.show}</button>
            </p>
          )}
          {summary.estimated > 0 && (
            <p className="rounded-btn border border-line-strong px-3 py-2 text-sm text-body">
              {t.estimatedNote(summary.estimated)}{" "}
              <button type="button" className="underline underline-offset-4" onClick={() => show("guessed")}>{t.show}</button>
            </p>
          )}
          {summary.excluded.lines > 0 && <p className="px-1 text-xs text-mute">{t.excludedNote(summary.excluded.lines)}</p>}
        </div>
      </div>

      <div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${buttonCls} border-mute font-medium text-ink`} onClick={() => bomInput.current?.click()}>{t.importBom}</button>
          <button type="button" className={buttonCls} onClick={add}>{t.addPart}</button>
          <button type="button" className={buttonCls} onClick={() => projectInput.current?.click()}>{t.openProject}</button>
          <button type="button" className={buttonCls} onClick={() => saveBlob(new Blob([saveMtbfProject({ title, environment: env, lines })], { type: "application/json" }), "mtbf-project.json")}>{t.saveProject}</button>
          <button type="button" className={buttonCls} disabled={summary.mtbf === null} onClick={() => saveBlob(new Blob([mtbfCsv(lines, env)], { type: "text/csv;charset=utf-8" }), "mtbf-prediction.csv")}>{t.csv}</button>
          <button type="button" className={buttonCls} disabled={summary.mtbf === null} onClick={() => setReport(mtbfReport({ title, environment: env, lines }, today(), locale))}>{t.report}</button>
        </div>
        <input ref={bomInput} type="file" accept=".csv,.tsv,.txt,.bom,.xlsx,.xlsm,.xls" className="hidden" aria-label={t.importBom} data-bom-file onChange={picked((f) => void openBom(f))} />
        <input ref={projectInput} type="file" accept=".json,application/json" className="hidden" aria-label={t.openProject} data-project-file onChange={picked((f) => void openProject(f))} />
        <p className="mt-2 text-xs text-mute">
          {t.local}{" "}
          <a href="/samples/mtbf-bom-example.csv" download className="underline underline-offset-4">{t.exampleBom}</a>
          {" · "}
          <a href="/samples/mtbf-sample-board.json" download className="underline underline-offset-4">{t.exampleProject}</a>
        </p>
        {problem && <p role="alert" className="mt-2 text-sm text-err">{problem}</p>}
        {notes.map((n) => <p key={n} className="mt-2 break-words text-sm text-body">{n}</p>)}
      </div>

      {bom && <BomImport key={bom.name} file={bom} lang={locale} onImport={importBom} onCancel={() => setBom(null)} />}

      {report && (
        <section className="rounded-btn border border-line-strong bg-elevated p-3" aria-label={t.reportHead} data-report>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonCls} onClick={() => frame.current?.contentWindow?.print()}>{t.print}</button>
            <button type="button" className={buttonCls} onClick={() => saveBlob(new Blob([report], { type: "text/html;charset=utf-8" }), "mtbf-report.html")}>{t.downloadHtml}</button>
            <button type="button" className={buttonCls} onClick={() => setReport("")}>{t.close}</button>
          </div>
          {/* No scripts in the report; the page may only print it. */}
          <iframe ref={frame} title={t.reportHead} srcDoc={report} sandbox="allow-same-origin allow-modals" className="mt-3 h-[70vh] w-full rounded-btn border border-line-soft bg-white" />
        </section>
      )}

      {(rows.length > 10 || filter !== "all") && (
        <div className="flex flex-wrap gap-2">
          {chip("all", t.all, rows.length)}
          {chip("out", t.out, summary.unclassified.lines)}
          {chip("guessed", t.guessed, lines.filter((l) => l.estimated).length)}
          {chip("toFix", t.toFix, summary.errors)}
        </div>
      )}

      <ul className="space-y-3">
        {shown.slice(at * PAGE, (at + 1) * PAGE).map(({ row, result }) => (
          <MtbfLineCard key={row.key} row={row} result={result} total={total} open={open.has(row.key)} lang={locale} onChange={change} onRemove={remove} onOpen={toggle} />
        ))}
      </ul>

      {pages > 1 && (
        <nav className="flex flex-wrap items-center gap-2 text-sm text-mute">
          <button type="button" className={buttonCls} disabled={at === 0} onClick={() => setPage(at - 1)}>{t.previous}</button>
          <span>{t.page(at * PAGE + 1, Math.min(shown.length, (at + 1) * PAGE), shown.length)}</span>
          <button type="button" className={buttonCls} disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>{t.next}</button>
        </nav>
      )}
    </div>
  );
}
