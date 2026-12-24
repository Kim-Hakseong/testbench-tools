"use client";

import { useCallback, useEffect, useRef, useState } from "react";
// Types only, imported by path: the reader itself is loaded by the worker.
import type { MdbFilterOp, MdbSort } from "@testbench/bench-core/src/mdb";
import type { MdbFileOut, MdbInfo, MdbRequest, MdbResponse, MdbRows, MdbView, ShownCell } from "@/workers/mdb.worker";
import { CopyButton } from "@/components/CopyButton";
import { useToolText } from "@/components/tool/useToolText";

const PAGE = 100;
const SAMPLE = "/samples/sample-shop.accdb";

const buttonCls =
  "rounded-btn border border-line-strong px-3 py-1.5 text-sm text-body transition-colors hover:border-mute hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";
const fieldCls =
  "min-w-0 rounded-btn border border-line-strong bg-well px-2.5 py-1.5 text-sm text-ink outline-none transition-colors focus:border-mute";
const headCls = "px-2 pb-1 pt-2 font-mono text-[11px] uppercase tracking-wide text-mute";

type Item = { kind: "table" | "query" | "link"; index: number };
type Params = Record<string, string | number>;

const fill = (template: string, params: Params) =>
  template.replace(/\{(\w+)\}/g, (all, key: string) => {
    const v = params[key];
    return v === undefined ? all : typeof v === "number" ? v.toLocaleString() : v;
  });

class WorkerError extends Error {
  constructor(readonly template: string, readonly params: Params) {
    super(template);
  }
}

/** One worker per open file: closing the file is ending the worker. */
class MdbClient {
  private readonly worker = new Worker(new URL("../../workers/mdb.worker.ts", import.meta.url));
  private readonly waiting = new Map<number, { resolve: (r: never) => void; reject: (e: Error) => void; progress?: (rows: number) => void }>();
  private next = 0;

  constructor() {
    this.worker.onmessage = (e: MessageEvent<MdbResponse>) => {
      const msg = e.data;
      const w = this.waiting.get(msg.id);
      if (!w) return;
      if (msg.kind === "progress") return w.progress?.(msg.rows);
      this.waiting.delete(msg.id);
      if (msg.kind === "result") w.resolve(msg.result as never);
      else w.reject(new WorkerError(msg.template, msg.params));
    };
    this.worker.onerror = (e) => {
      e.preventDefault();
      for (const w of this.waiting.values()) w.reject(new WorkerError("This file could not be read. It may be damaged.", {}));
      this.waiting.clear();
    };
  }

  send<T>(req: MdbRequest, progress?: (rows: number) => void): Promise<T> {
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve, reject, progress });
      this.worker.postMessage({ id, req });
    });
  }

  close() {
    this.worker.terminate();
    this.waiting.clear();
  }
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const fileName = (s: string) => s.replace(/[/\\:*?"<>|\u0000-\u001f]/g, "_").replace(/^\./, "_.") || "_";

export function MdbViewerTool() {
  const t = useToolText();
  const say = (template: string, params: Params = {}) => fill(t(template), params);

  const client = useRef<MdbClient | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLHeadingElement>(null);
  const openedBy = useRef<HTMLElement | null>(null);

  const [phase, setPhase] = useState<"idle" | "opening" | "ready">("idle");
  const [name, setName] = useState("");
  const [info, setInfo] = useState<MdbInfo | null>(null);
  const [error, setError] = useState<{ template: string; params: Params } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [item, setItem] = useState<Item>({ kind: "table", index: 0 });
  const [sort, setSort] = useState<MdbSort | null>(null);
  const [column, setColumn] = useState(-1);
  const [op, setOp] = useState<MdbFilterOp>("contains");
  const [value, setValue] = useState("");
  const [settled, setSettled] = useState(""); // the filter value, a moment after typing stops
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<(MdbRows & { offset: number; table: number; key: string }) | null>(null);
  const [detail, setDetail] = useState<{ row: number; cells: ShownCell[] } | null>(null);

  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [notes, setNotes] = useState<string[]>([]);

  useEffect(() => () => client.current?.close(), []);

  const fail = useCallback((e: unknown) => {
    setError(e instanceof WorkerError ? { template: e.template, params: e.params } : { template: "This file could not be read. It may be damaged.", params: {} });
  }, []);

  const resetView = () => {
    setSort(null);
    setColumn(-1);
    setOp("contains");
    setValue("");
    setSettled("");
    setOffset(0);
    setDetail(null);
  };

  const open = useCallback(async (file: File) => {
    client.current?.close();
    const c = new MdbClient();
    client.current = c;
    setPhase("opening");
    setName(file.name);
    setInfo(null);
    setPage(null);
    setError(null);
    setBusy(null);
    setNotes([]);
    resetView();
    try {
      const got = await c.send<MdbInfo>({ type: "open", file });
      if (client.current !== c) return;
      setInfo(got);
      setItem({ kind: got.tables.length > 0 ? "table" : got.queries.length > 0 ? "query" : "link", index: 0 });
      setPhase("ready");
    } catch (e) {
      if (client.current !== c) return;
      fail(e);
      setPhase("idle");
    }
  }, [fail]);

  async function openSample() {
    try {
      const res = await fetch(SAMPLE);
      if (!res.ok) throw new Error(String(res.status));
      await open(new File([await res.blob()], "Sample Shop.accdb"));
    } catch {
      setError({ template: "The sample file could not be loaded. Check your connection and try again.", params: {} });
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 250);
    return () => clearTimeout(timer);
  }, [value]);

  const needsValue = op !== "empty" && op !== "not-empty";
  const isFiltered = !needsValue || settled !== "";
  const view: MdbView | null =
    info && item.kind === "table" && info.tables[item.index]
      ? { table: item.index, sort, filters: isFiltered ? [{ column, op, value: needsValue ? settled : "" }] : [] }
      : null;
  const viewKey = view && JSON.stringify(view);

  useEffect(() => {
    const c = client.current;
    if (!viewKey || !c) return;
    let stale = false;
    const v = JSON.parse(viewKey) as MdbView;
    c.send<MdbRows>({ type: "rows", ...v, offset, limit: PAGE, full: false })
      .then((r) => { if (!stale) setPage({ ...r, offset, table: v.table, key: viewKey }); })
      .catch((e) => { if (!stale) fail(e); });
    return () => { stale = true; };
  }, [viewKey, offset, fail]);

  useEffect(() => {
    if (detail) detailRef.current?.focus();
  }, [detail]);

  function choose(next: Item) {
    setItem(next);
    // The rows of a table that is already open stay: with nothing changed, none would be asked for again.
    if (next.kind !== item.kind || next.index !== item.index) setPage(null);
    setNotes([]);
    resetView();
  }

  async function showRow(row: number, from: HTMLElement) {
    const c = client.current;
    if (!c || !view) return;
    openedBy.current = from;
    try {
      const r = await c.send<MdbRows>({ type: "rows", ...view, offset: row, limit: 1, full: true });
      if (client.current === c && r.rows[0]) setDetail({ row, cells: r.rows[0] });
    } catch (e) {
      fail(e);
    }
  }

  function closeRow() {
    setDetail(null);
    openedBy.current?.focus();
  }

  async function exportAs(req: MdbRequest, to: string, total: number) {
    const c = client.current;
    if (!c) return;
    setNotes([]);
    setError(null);
    setBusy({ done: 0, total });
    try {
      const out = await c.send<MdbFileOut>(req, (done) => setBusy({ done, total }));
      if (client.current !== c) return;
      save(out.blob, to);
      const lines = [say("{name} is ready.", { name: to })];
      if (out.unreadable > 0) lines.push(say("{n} values could not be read because the file is damaged. They are left empty.", { n: out.unreadable }));
      if (out.shortened > 0) lines.push(say("{n} pictures or other binary values over 64 KB are in the CSV as their size only.", { n: out.shortened }));
      setNotes(lines);
    } catch (e) {
      if (client.current === c) fail(e);
    } finally {
      if (client.current === c) setBusy(null);
    }
  }

  const table = info && item.kind === "table" ? info.tables[item.index] : undefined;
  const query = info && item.kind === "query" ? info.queries[item.index] : undefined;
  const link = info && item.kind === "link" ? info.links[item.index] : undefined;
  const shown = page && page.table === item.index ? page : null;
  // Rows of the previous sort, filter or page stay up, dimmed after a moment, until the new ones are there.
  const waiting = shown !== null && (shown.key !== viewKey || shown.offset !== offset);
  const last = shown ? Math.max(0, Math.floor((shown.count - 1) / PAGE) * PAGE) : 0;

  const cellText = (v: ShownCell) =>
    v === null ? "" : typeof v === "boolean" ? (v ? t("Yes") : t("No")) : typeof v === "string" ? v : say("{n} bytes of binary data", { n: v.bytes });

  const go = (to: number) => { setOffset(to); setDetail(null); };

  function clickHeader(i: number) {
    setSort((s) => (s?.column !== i ? { column: i, descending: false } : s.descending ? null : { column: i, descending: true }));
    go(0);
  }

  const listButton = (kind: Item["kind"], index: number, label: string, count?: number) => {
    const on = item.kind === kind && item.index === index;
    return (
      <li key={index}>
        <button type="button" onClick={() => choose({ kind, index })} aria-current={on || undefined}
          className={`flex w-full items-baseline justify-between gap-2 rounded-btn px-2 py-1 text-left text-sm transition-colors ${
            on ? "bg-elevated font-medium text-ink" : "text-body hover:text-ink"
          }`}>
          <span className="min-w-0 truncate" title={label}>{label}</span>
          {count !== undefined && <span className="shrink-0 font-mono text-[11px] text-mute">{count.toLocaleString()}</span>}
        </button>
      </li>
    );
  };

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files[0];
          if (f) void open(f);
        }}
        className={`flex flex-col items-center justify-center rounded-card border border-dashed px-4 text-center transition-colors ${
          phase === "ready" ? "py-4" : "py-8"
        } ${dragOver ? "border-ok bg-elevated" : "border-line-strong"}`}
      >
        <p className="text-sm text-body">{t("Drop a .mdb or .accdb file here")}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => inputRef.current?.click()}
            className="rounded-btn bg-ink px-4 py-2 text-sm font-medium text-canvas transition hover:opacity-90 active:scale-[0.98]">
            {t("Choose file")}
          </button>
          <button type="button" onClick={() => void openSample()} className={buttonCls}>{t("Open the sample database")}</button>
        </div>
        <input ref={inputRef} type="file" accept=".mdb,.accdb,.mde,.accde,.accdr" className="hidden" aria-label={t("Choose file")}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void open(f);
            e.target.value = "";
          }} />
        <p className="mt-3 font-mono text-xs text-ok">{t("Your file never leaves your browser.")}</p>
      </div>

      <div aria-live="polite">
        {phase === "opening" && <p className="mt-4 font-mono text-xs text-mute">{say("Reading {name}…", { name })}</p>}
      </div>
      {error && (
        <p className="mt-4 rounded-btn border border-err/40 px-3 py-2 text-sm text-err" role="alert">{say(error.template, error.params)}</p>
      )}

      {phase === "ready" && info && (
        <>
          <p className="mt-4 break-words font-mono text-xs text-mute">
            <span className="text-ink">{name}</span> · {info.format}
          </p>
          {info.warnings.map((w, i) => (
            <p key={i} className="mt-2 text-sm text-warn">{say(w.template, w.params)}</p>
          ))}

          <div className="mt-4 flex flex-col gap-4 sm:flex-row">
            <nav aria-label={t("Contents of the database")} className="max-h-44 overflow-y-auto rounded-btn border border-line-soft p-1 sm:max-h-[36rem] sm:w-48 sm:shrink-0 sm:self-start">
              {info.tables.length > 0 && <h2 className={headCls}>{t("Tables")}</h2>}
              <ul>{info.tables.map((x, i) => listButton("table", i, x.name, x.rows))}</ul>
              {info.queries.length > 0 && <h2 className={headCls}>{t("Saved queries")}</h2>}
              <ul>{info.queries.map((x, i) => listButton("query", i, x.name))}</ul>
              {info.links.length > 0 && <h2 className={headCls}>{t("Linked tables")}</h2>}
              <ul>{info.links.map((x, i) => listButton("link", i, x.name))}</ul>
              {info.tables.length + info.queries.length + info.links.length === 0 && (
                <p className="px-2 py-1 text-sm text-mute">{t("This database has no tables or queries of its own.")}</p>
              )}
            </nav>

            <div className="min-w-0 flex-1">
              {table && (
                <>
                  <h2 className="break-words text-base font-medium text-ink">{table.name}</h2>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <select aria-label={t("Column to filter")} value={column} className={`${fieldCls} max-w-[11rem]`}
                      onChange={(e) => { setColumn(Number(e.target.value)); go(0); }}>
                      <option value={-1}>{t("Any column")}</option>
                      {table.columns.map((c, i) => <option key={i} value={i}>{c.name}</option>)}
                    </select>
                    <select aria-label={t("Condition")} value={op} className={fieldCls}
                      onChange={(e) => { setOp(e.target.value as MdbFilterOp); go(0); }}>
                      <option value="contains">{t("contains")}</option>
                      <option value="equals">{t("equals")}</option>
                      <option value="not-equals">{t("does not equal")}</option>
                      <option value="greater">{t("is greater than")}</option>
                      <option value="less">{t("is less than")}</option>
                      <option value="empty">{t("is empty")}</option>
                      <option value="not-empty">{t("is not empty")}</option>
                    </select>
                    {needsValue && (
                      <input type="text" aria-label={t("Value to filter by")} placeholder={t("Filter…")} value={value}
                        className={`${fieldCls} flex-1 basis-full sm:basis-24`} spellCheck={false} autoComplete="off"
                        onChange={(e) => { setValue(e.target.value); go(0); }} />
                    )}
                    <button type="button" disabled={busy !== null || !view} className={buttonCls}
                      onClick={() => view && void exportAs({ type: "csv", ...view }, `${fileName(table.name)}.csv`, shown?.count ?? table.rows)}>
                      {isFiltered ? t("Export these rows as CSV") : t("Export table as CSV")}
                    </button>
                  </div>

                  <div role="region" aria-label={table.name} tabIndex={0}
                    className="mt-3 max-h-[30rem] overflow-auto rounded-btn border border-line-soft bg-well focus-visible:border-mute focus-visible:outline-none">
                    <table aria-busy={waiting} className={`min-w-full border-separate border-spacing-0 text-left text-[13px] ${waiting ? "opacity-50 transition-opacity delay-300" : ""}`}>
                      <thead>
                        <tr>
                          <th scope="col" className="sticky left-0 top-0 z-20 border-b border-r border-line-soft bg-elevated px-2 py-1.5 font-mono text-[11px] font-normal text-mute">#</th>
                          {table.columns.map((c, i) => (
                            <th key={i} scope="col" title={c.description || undefined}
                              aria-sort={sort?.column === i ? (sort.descending ? "descending" : "ascending") : "none"}
                              className="sticky top-0 z-10 whitespace-nowrap border-b border-line-soft bg-elevated p-0 font-normal">
                              <button type="button" onClick={() => clickHeader(i)}
                                className="block w-full px-2.5 py-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ok">
                                <span className="font-medium text-ink">{c.name}</span>
                                <span aria-hidden="true" className="text-ok">{sort?.column === i ? (sort.descending ? " ▼" : " ▲") : ""}</span>
                                <span className="block font-mono text-[10px] text-mute">
                                  {c.type}{c.isPrimaryKey ? ` · ${t("key")}` : ""}{c.isCalculated ? ` · ${t("calculated")}` : ""}
                                </span>
                              </button>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {shown?.rows.map((r, k) => {
                          const n = shown.offset + k;
                          return (
                            <tr key={n} className={detail?.row === n ? "bg-elevated" : ""}>
                              <th scope="row" className="sticky left-0 border-b border-r border-line-soft bg-elevated p-0 font-normal">
                                <button type="button" onClick={(e) => void showRow(n, e.currentTarget)}
                                  aria-label={say("Show row {n} in full", { n: n + 1 })}
                                  className="w-full px-2 py-1 text-right font-mono text-[11px] text-mute underline decoration-line-strong underline-offset-2 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ok">
                                  {(n + 1).toLocaleString()}
                                </button>
                              </th>
                              {r.map((v, i) => (
                                <td key={i} className={`max-w-[20rem] truncate whitespace-nowrap border-b border-line-soft px-2.5 py-1 ${
                                  table.columns[i]?.isNumeric ? "text-right font-mono text-ink" : "text-body"
                                }`}>{cellText(v)}</td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {shown?.count === 0 && (
                      <p className="px-3 py-4 text-sm text-mute">{isFiltered ? t("No rows match this filter.") : t("This table has no rows.")}</p>
                    )}
                  </div>

                  {shown && shown.count > 0 && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-xs text-mute" aria-live="polite">
                        {say("Rows {from} to {to} of {n}", { from: shown.offset + 1, to: shown.offset + shown.rows.length, n: shown.count })}
                        {isFiltered ? ` ${say("(table: {n})", { n: table.rows })}` : ""}
                      </p>
                      {shown.count > PAGE && (
                        <div className="flex gap-1.5">
                          <button type="button" className={buttonCls} disabled={offset === 0} onClick={() => go(0)} aria-label={t("First rows")}>«</button>
                          <button type="button" className={buttonCls} disabled={offset === 0} onClick={() => go(Math.max(0, offset - PAGE))}>{t("Previous")}</button>
                          <button type="button" className={buttonCls} disabled={offset >= last} onClick={() => go(Math.min(last, offset + PAGE))}>{t("Next")}</button>
                          <button type="button" className={buttonCls} disabled={offset >= last} onClick={() => go(last)} aria-label={t("Last rows")}>»</button>
                        </div>
                      )}
                    </div>
                  )}
                  {shown !== null && shown.unreadable > 0 && (
                    <p className="mt-2 text-sm text-warn">{say("{n} values on these rows could not be read because the file is damaged. They are shown empty.", { n: shown.unreadable })}</p>
                  )}

                  {detail && (
                    <section className="mt-4 rounded-btn border border-line-strong p-3" onKeyDown={(e) => { if (e.key === "Escape") closeRow(); }}>
                      <div className="flex items-center justify-between gap-2">
                        <h3 ref={detailRef} tabIndex={-1} className="text-sm font-medium text-ink outline-none">{say("Row {n}", { n: detail.row + 1 })}</h3>
                        <button type="button" className={buttonCls} onClick={closeRow}>{t("Close")}</button>
                      </div>
                      <dl className="mt-2 max-h-96 space-y-2 overflow-y-auto text-sm" tabIndex={0} aria-label={say("Row {n}", { n: detail.row + 1 })}>
                        {table.columns.map((c, i) => (
                          <div key={i}>
                            <dt className="font-mono text-[11px] text-mute">{c.name}</dt>
                            <dd className="whitespace-pre-wrap break-words text-body [overflow-wrap:anywhere]">{cellText(detail.cells[i] ?? null) || "—"}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  )}
                </>
              )}

              {query && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="min-w-0 break-words text-base font-medium text-ink">{query.name}</h2>
                    {query.sql !== null && <CopyButton key={item.index} text={query.sql} label={t("Copy")} />}
                  </div>
                  {query.sql !== null ? (
                    <pre tabIndex={0} aria-label={query.name} className="mt-3 max-h-[30rem] overflow-auto whitespace-pre-wrap rounded-btn border border-line-soft bg-well p-3 font-mono text-[13px] leading-relaxed text-body [overflow-wrap:anywhere]">{query.sql}</pre>
                  ) : (
                    <p className="mt-3 text-sm text-mute">{t("This kind of query cannot be shown as SQL here.")}</p>
                  )}
                </>
              )}

              {link && (
                <>
                  <h2 className="break-words text-base font-medium text-ink">{link.name}</h2>
                  <p className="mt-3 text-sm text-body">{t("This table is a link. Its rows are stored here:")}</p>
                  <p className="mt-2 rounded-btn border border-line-soft bg-well p-3 font-mono text-[13px] text-ink [overflow-wrap:anywhere]">
                    {link.place}{link.table ? ` · ${link.table}` : ""}
                  </p>
                </>
              )}
            </div>
          </div>

          <div aria-live="polite">
            {busy && (
              <p className="mt-4 font-mono text-xs text-mute">{say("Writing: {done} of {total} rows", busy)}</p>
            )}
            {notes.map((n, i) => <p key={i} className={`mt-3 text-sm ${i === 0 ? "text-ok" : "text-warn"}`}>{n}</p>)}
          </div>
        </>
      )}
    </div>
  );
}
