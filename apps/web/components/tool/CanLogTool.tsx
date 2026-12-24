"use client";

import { useCallback, useEffect, useRef, useState } from "react";
// Types only: the readers themselves are loaded by the worker.
import type { Decimal, SignalPick } from "@testbench/bench-core/src/files/canlog";
import type { Dbc } from "@testbench/bench-core/src/files/dbc";
import type { CanLogDbc, CanLogInfo, CanLogOut, CanLogRequest, CanLogRow, LastValues } from "@/workers/canlog.worker";
import { buttonCls, DropFile, fieldCls, fill, primaryCls, problemOf, saveBlob, WorkerClient, type Params, type Problem } from "@/components/tool/filekit";
import { useToolText } from "@/components/tool/useToolText";

const cellCls = "whitespace-nowrap border-b border-line-soft px-2.5 py-1";
const ROWS_SHOWN = 1000;
const ms = (s: number) => (Number.isFinite(s) ? String(Number((s * 1000).toPrecision(4))) : "—");
const idOf = (r: CanLogRow) => `0x${r.id.toString(16).toUpperCase().padStart(r.extended ? 8 : 3, "0")}`;
const key = (p: SignalPick) => `${p.message}/${p.signal}`;
type Kind = "signals" | "frames" | "asc" | "candump";

export function CanLogTool() {
  const t = useToolText();
  const say = (template: string, params: Params = {}) => fill(t(template), params);

  const client = useRef<WorkerClient<CanLogRequest> | null>(null);
  const dbcInput = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<"idle" | "opening" | "ready">("idle");
  const [share, setShare] = useState(0);
  const [name, setName] = useState("");
  const [info, setInfo] = useState<CanLogInfo | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [dbc, setDbc] = useState<{ files: File[]; dbc: Dbc } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [last, setLast] = useState<LastValues>([]);
  const [picks, setPicks] = useState<SignalPick[]>([]);
  const [kind, setKind] = useState<Kind>("frames");
  const [fixed, setFixed] = useState(false);
  const [step, setStep] = useState("0.1");
  const [decimal, setDecimal] = useState<Decimal>(".");
  const [names, setNames] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => () => client.current?.close(), []);

  /** Loads the database into the running worker. The picks start with every signal the log can fill. */
  const useDbc = useCallback(async (files: File[]) => {
    const c = client.current;
    if (!c || files.length === 0) return;
    setError(null);
    setNote("");
    try {
      const got = await c.send<CanLogDbc>({ type: "dbc", files, language: navigator.language });
      if (client.current !== c) return;
      setDbc({ files, dbc: got.dbc });
      setInfo((i) => i && { ...i, rows: got.rows });
      const seen = [...new Set(got.rows.map((r) => r.messageIndex).filter((m) => m >= 0))];
      setPicks(seen.flatMap((message) => got.dbc.messages[message]!.signals.map((_, signal) => ({ message, signal }))));
      setKind(seen.length ? "signals" : "frames");
      const first = got.rows.findIndex((r) => r.messageIndex >= 0);
      setOpen(first < 0 ? null : first);
      if (seen.length === 0) setError({ template: "None of the identifiers in this log is in the DBC file.", params: {} });
    } catch (e) {
      if (client.current === c) setError(problemOf(e));
    }
  }, []);

  const openLog = useCallback(async (file: File, databases: File[]) => {
    client.current?.close();
    const c = new WorkerClient<CanLogRequest>(() => new Worker(new URL("../../workers/canlog.worker.ts", import.meta.url)));
    client.current = c;
    setPhase("opening");
    setShare(0);
    setName(file.name);
    setInfo(null);
    setError(null);
    setDbc(null);
    setOpen(null);
    setPicks([]);
    setKind("frames");
    setNote("");
    setBusy(false);
    try {
      const got = await c.send<CanLogInfo>({ type: "open", file }, setShare);
      if (client.current !== c) return;
      setInfo(got);
      setPhase("ready");
      await useDbc(databases);
    } catch (e) {
      if (client.current !== c) return;
      setError(problemOf(e));
      setPhase("idle");
    }
  }, [useDbc]);

  /** A log and its database may be dropped together, or the database afterwards. */
  function take(files: File[]) {
    const databases = files.filter((f) => /\.dbc$/i.test(f.name)), log = files.find((f) => !/\.dbc$/i.test(f.name));
    if (log) void openLog(log, databases.length ? databases : dbc?.files ?? []);
    else if (phase === "ready") void useDbc(databases);
    else setError({ template: "This is only the DBC file. Open the log first, or both together.", params: {} });
  }

  async function openSample() {
    try {
      const files = await Promise.all(["sample-drive.blf", "sample-vehicle.dbc"].map(async (n) => {
        const res = await fetch(`/samples/${n}`);
        if (!res.ok) throw new Error(String(res.status));
        return new File([await res.blob()], n);
      }));
      take(files);
    } catch {
      setError({ template: "The sample file could not be loaded. Check your connection and try again.", params: {} });
    }
  }

  const row = open !== null ? info?.rows[open] : undefined;
  const message = row && row.messageIndex >= 0 ? dbc?.dbc.messages[row.messageIndex] : undefined;
  useEffect(() => {
    const c = client.current;
    setLast([]);
    if (!c || open === null || !message) return;
    let gone = false;
    c.send<LastValues>({ type: "last", row: open }).then((v) => { if (!gone) setLast(v); }).catch(() => {});
    return () => { gone = true; };
  }, [open, message]);

  const toggle = (p: SignalPick) => setPicks((old) => (old.some((q) => key(q) === key(p)) ? old.filter((q) => key(q) !== key(p)) : [...old, p]));
  const toggleAll = (m: number, on: boolean) => setPicks((old) => [
    ...old.filter((p) => p.message !== m), ...(on ? dbc!.dbc.messages[m]!.signals.map((_, signal) => ({ message: m, signal })) : []),
  ]);
  const has = (p: SignalPick) => picks.some((q) => key(q) === key(p));

  const stepNumber = Number(step.replace(",", "."));
  const ready = kind !== "signals" || (picks.length > 0 && (!fixed || stepNumber > 0));

  async function write() {
    const c = client.current;
    if (!c) return;
    setError(null);
    setNote("");
    setBusy(true);
    setShare(0);
    try {
      const out = await c.send<CanLogOut>(
        kind === "signals"
          ? { type: "signals", picks: [...picks].sort((a, b) => a.message - b.message || a.signal - b.signal), options: { step: fixed ? stepNumber : null, decimal, names } }
          : { type: "write", as: kind, decimal },
        setShare,
      );
      if (client.current !== c) return;
      const to = `${name.replace(/\.[^.]*$/, "")}${{ signals: "-signals.csv", frames: "-frames.csv", asc: ".asc", candump: ".log" }[kind]}`;
      saveBlob(out.blob, to);
      setNote(`${say("{name} is ready: {n} rows.", { name: to, n: out.rows })}${out.rows > 1_048_575 && kind !== "asc" && kind !== "candump" ? ` ${t("Excel shows only the first 1,048,576 rows of a file.")}` : ""}`);
    } catch (e) {
      if (client.current === c) setError(problemOf(e));
    } finally {
      if (client.current === c) setBusy(false);
    }
  }

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <DropFile t={t} prompt={t("Drop a .blf, .asc, .trc or candump .log file here, with its .dbc if you have one")} accept=".blf,.asc,.trc,.log,.txt,.dbc" multiple small={phase === "ready"} onFiles={take}>
        <button type="button" onClick={() => void openSample()} className={buttonCls}>{t("Open the sample log")}</button>
      </DropFile>

      <div aria-live="polite">
        {phase === "opening" && <p className="mt-4 font-mono text-xs text-mute">{say("Reading {name}…", { name })} {Math.round(share * 100)}%</p>}
      </div>
      {error && <p className="mt-4 rounded-btn border border-err/40 px-3 py-2 text-sm text-err" role="alert">{say(error.template, error.params)}</p>}

      {phase === "ready" && info && (
        <>
          <p className="mt-4 break-words font-mono text-xs text-mute">
            <span className="text-ink">{name}</span> · {info.format}
            {info.start !== null && <> · {new Date(info.start).toISOString().slice(0, 19).replace("T", " ")}</>}
            {" · "}{say("{n} frames in {s} s", { n: info.frames, s: Number(info.seconds.toFixed(3)) })}
            {info.errors > 0 && <> · {say("{n} error frames", { n: info.errors })}</>}
          </p>
          {info.others > 0 && <p className="mt-1 text-sm text-mute">{say("{n} other entries, such as bus statistics or LIN, are not shown.", { n: info.others })}</p>}
          {info.cut && <p className="mt-1 text-sm text-warn">{t("The file ends in the middle of an entry. Everything before that is here.")}</p>}
          {info.damaged > 0 && <p className="mt-1 text-sm text-warn">{say("{n} entries are damaged and left out.", { n: info.damaged })}</p>}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className={buttonCls} onClick={() => dbcInput.current?.click()}>{t(dbc ? "Use another DBC file" : "Add a DBC file to decode the signals")}</button>
            {dbc && <span className="font-mono text-xs text-mute">{dbc.files.map((f) => f.name).join(", ")}</span>}
            <input ref={dbcInput} type="file" accept=".dbc" multiple className="hidden" aria-label={t("Add a DBC file to decode the signals")}
              onChange={(e) => { void useDbc([...(e.target.files ?? [])]); e.target.value = ""; }} />
          </div>

          <div role="region" tabIndex={0} aria-label={t("Identifiers in the log")} className="mt-3 max-h-80 overflow-auto rounded-btn border border-line-soft bg-well">
            <table className="min-w-full border-separate border-spacing-0 text-left text-[13px]">
              <thead className="sticky top-0 bg-elevated text-ink">
                <tr>
                  <th className={`${cellCls} font-medium`}>ID</th>
                  {dbc && <th className={`${cellCls} font-medium`}>{t("Message")}</th>}
                  <th className={`${cellCls} font-medium`}>{t("Channel")}</th>
                  <th className={`${cellCls} text-right font-medium`}>{t("Frames")}</th>
                  <th className={`${cellCls} text-right font-medium`}>{t("Period [ms]")}</th>
                  <th className={`${cellCls} text-right font-medium`}>{t("Shortest, longest")}</th>
                  <th className={`${cellCls} font-medium`}>{t("Last data")}</th>
                </tr>
              </thead>
              <tbody className="font-mono text-body">
                {info.rows.slice(0, ROWS_SHOWN).map((r, i) => (
                  <tr key={i} className={open === i ? "bg-elevated" : ""}>
                    <td className={cellCls}>
                      {r.messageIndex >= 0
                        ? <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">{idOf(r)}</button>
                        : idOf(r)}
                    </td>
                    {dbc && <td className={`${cellCls} font-sans text-ink`}>{r.message || "—"}</td>}
                    <td className={cellCls}>{r.channel}</td>
                    <td className={`${cellCls} text-right`}>{r.count.toLocaleString()}</td>
                    <td className={`${cellCls} text-right`}>{ms(r.mean)}</td>
                    <td className={`${cellCls} text-right text-mute`}>{ms(r.shortest)}, {ms(r.longest)}</td>
                    <td className={`${cellCls} max-w-[24rem] truncate`} title={r.data}>{r.data || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {info.rows.length > ROWS_SHOWN && <p className="px-3 py-2 text-sm text-mute">{say("The first {n} identifiers are listed.", { n: ROWS_SHOWN })}</p>}
          </div>

          {message && row && (
            <section className="mt-3 rounded-btn border border-line-soft p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="min-w-0 break-words text-sm font-medium text-ink">{message.name}</h2>
                <div className="flex gap-2 text-sm">
                  <button type="button" className={buttonCls} onClick={() => toggleAll(row.messageIndex, true)}>{t("Tick all")}</button>
                  <button type="button" className={buttonCls} onClick={() => toggleAll(row.messageIndex, false)}>{t("Tick none")}</button>
                </div>
              </div>
              <ul className="mt-2 grid max-h-72 gap-x-4 overflow-y-auto sm:grid-cols-2">
                {message.signals.map((s, signal) => {
                  const p = { message: row.messageIndex, signal }, v = last.find((x) => x.signal === signal);
                  return (
                    <li key={signal}>
                      <label className="flex cursor-pointer items-baseline gap-2 py-0.5 text-sm text-body" title={s.comment || undefined}>
                        <input type="checkbox" className="translate-y-px" checked={has(p)} onChange={() => toggle(p)} />
                        <span className="min-w-0 flex-1 break-words">{s.name}</span>
                        <span className="font-mono text-xs text-mute">{v ? `${v.label ?? v.text}${s.unit ? ` ${s.unit}` : ""}` : ""}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-1 text-xs text-mute">{t("The values are those of the last frame. Ticked signals go into the CSV.")}</p>
            </section>
          )}

          <fieldset className="mt-4 min-w-0 rounded-btn border border-line-soft p-3">
            <legend className="px-1 font-mono text-[11px] uppercase tracking-wide text-mute">{t("Save as")}</legend>
            <div className="flex flex-wrap items-center gap-2">
              <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} aria-label={t("Save as")} className={`${fieldCls} max-w-full`}>
                {dbc && <option value="signals">{t("CSV of decoded signals")}</option>}
                <option value="frames">{t("CSV of raw frames")}</option>
                <option value="asc">{t("Vector ASC")}</option>
                <option value="candump">candump (.log)</option>
              </select>
              {kind === "signals" && (
                <select value={fixed ? "step" : "all"} onChange={(e) => setFixed(e.target.value === "step")} aria-label={t("Rows of the CSV")} className={`${fieldCls} max-w-full`}>
                  <option value="all">{t("A row for every frame")}</option>
                  <option value="step">{t("A row at a fixed step, last value held")}</option>
                </select>
              )}
              {kind === "signals" && fixed && (
                <label className="flex items-center gap-1.5 text-sm text-body">
                  <input type="text" inputMode="decimal" value={step} onChange={(e) => setStep(e.target.value)} aria-label={t("Step in seconds")} className={`${fieldCls} w-20 font-mono ${stepNumber > 0 ? "" : "border-err"}`} /> s
                </label>
              )}
              {(kind === "signals" || kind === "frames") && (
                <select value={decimal} onChange={(e) => setDecimal(e.target.value as Decimal)} aria-label={t("Number format")} className={`${fieldCls} max-w-full`}>
                  <option value=".">{t("1.5 – columns split by commas")}</option>
                  <option value=",">{t("1,5 – columns split by semicolons")}</option>
                </select>
              )}
              <button type="button" className={primaryCls} disabled={busy || !ready} onClick={() => void write()}>
                {kind === "signals" ? say("Save {n} signals", { n: picks.length }) : say("Save {n} frames", { n: kind === "candump" ? info.frames - info.errors : info.frames })}
              </button>
            </div>
            {kind === "signals" && (
              <label className="mt-2 flex items-center gap-2 text-sm text-body">
                <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} />
                {t("Write the names of values, such as “running”, instead of numbers")}
              </label>
            )}
            <div aria-live="polite">
              {busy && <p className="mt-2 font-mono text-xs text-mute">{t("Writing…")} {Math.round(share * 100)}%</p>}
              {note && <p className="mt-2 text-sm text-ok">{note}</p>}
            </div>
          </fieldset>
        </>
      )}
    </div>
  );
}
