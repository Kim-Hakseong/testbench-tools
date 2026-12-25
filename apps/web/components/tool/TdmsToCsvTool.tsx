"use client";

import { useCallback, useEffect, useRef, useState } from "react";
// Types only: the reader itself is loaded by the worker.
import type { TdmsPick, TdmsTimeColumn } from "@testbench/bench-core/src/files/tdmsread";
import type { TdmsInfo, TdmsOut, TdmsRequest } from "@/workers/tdms.worker";
import { buttonCls, DropFile, fieldCls, fill, primaryCls, problemOf, saveBlob, WorkerClient, type Params, type Problem } from "@/components/tool/filekit";
import { useToolText } from "@/components/tool/useToolText";

const SAMPLE = "/samples/sample-motor.tdms";
const id = (p: TdmsPick) => `${p.group}/${p.channel}`;

/** `comma`: the CSV starts with decimal comma and semicolon, as a German Excel expects. */
export function TdmsToCsvTool({ comma = false }: { comma?: boolean }) {
  const t = useToolText();
  const say = (template: string, params: Params = {}) => fill(t(template), params);

  const client = useRef<WorkerClient<TdmsRequest> | null>(null);
  const [phase, setPhase] = useState<"idle" | "opening" | "ready">("idle");
  const [name, setName] = useState("");
  const [info, setInfo] = useState<TdmsInfo | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [picks, setPicks] = useState<Set<string>>(new Set());
  const [time, setTime] = useState<TdmsTimeColumn>("seconds");
  const [decimal, setDecimal] = useState<"." | ",">(comma ? "," : ".");
  const [busy, setBusy] = useState(false);
  const [share, setShare] = useState(0);
  const [note, setNote] = useState("");

  useEffect(() => () => client.current?.close(), []);

  const open = useCallback(async (file: File) => {
    client.current?.close();
    const c = new WorkerClient<TdmsRequest>(() => new Worker(new URL("../../workers/tdms.worker.ts", import.meta.url)));
    client.current = c;
    setPhase("opening");
    setName(file.name);
    setInfo(null);
    setError(null);
    setNote("");
    setBusy(false);
    try {
      const got = await c.send<TdmsInfo>({ type: "open", file });
      if (client.current !== c) return;
      setInfo(got);
      setPicks(new Set(got.groups.flatMap((g, group) => g.channels.flatMap((ch, channel) => (ch.length > 0 ? [id({ group, channel })] : [])))));
      setPhase("ready");
    } catch (e) {
      if (client.current !== c) return;
      setError(problemOf(e));
      setPhase("idle");
    }
  }, []);

  async function openSample() {
    try {
      const res = await fetch(SAMPLE);
      if (!res.ok) throw new Error(String(res.status));
      await open(new File([await res.blob()], "sample-motor.tdms"));
    } catch {
      setError({ template: "The sample file could not be loaded. Check your connection and try again.", params: {} });
    }
  }

  function set(list: TdmsPick[], on: boolean) {
    setNote("");
    setPicks((old) => {
      const next = new Set(old);
      for (const p of list) if (on) next.add(id(p)); else next.delete(id(p));
      return next;
    });
  }

  const channels = info?.groups.flatMap((g) => g.channels) ?? [];
  const chosen: TdmsPick[] = info?.groups.flatMap((g, group) => g.channels.flatMap((_, channel) => (picks.has(`${group}/${channel}`) ? [{ group, channel }] : []))) ?? [];
  const hasTime = channels.some((c) => c.waveform), hasClock = channels.some((c) => c.waveform?.start);
  const used: TdmsTimeColumn = !hasTime ? "none" : time === "clock" && !hasClock ? "seconds" : time;

  async function write(as: "xlsx" | "csv") {
    const c = client.current;
    if (!c) return;
    setError(null);
    setNote("");
    setBusy(true);
    setShare(0);
    try {
      const out = await c.send<TdmsOut>({ type: "write", as, picks: chosen, time: used, decimal }, setShare);
      if (client.current !== c) return;
      const to = `${name.replace(/\.tdms$/i, "")}.${as}`;
      saveBlob(out.blob, to);
      setNote(`${say("{name} is ready: {n} rows.", { name: to, n: out.rows })}${as === "csv" && out.rows > 1_048_575 ? ` ${t("Excel shows only the first 1,048,576 rows of a file.")}` : ""}`);
    } catch (e) {
      if (client.current === c) setError(problemOf(e));
    } finally {
      if (client.current === c) setBusy(false);
    }
  }

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <DropFile t={t} prompt={t("Drop a .tdms file here")} accept=".tdms" small={phase === "ready"} onFiles={(f) => void open(f[0]!)}>
        <button type="button" onClick={() => void openSample()} className={buttonCls}>{t("Open the sample measurement")}</button>
      </DropFile>
      <div aria-live="polite">{phase === "opening" && <p className="mt-4 font-mono text-xs text-mute">{say("Reading {name}…", { name })}</p>}</div>
      {error && <p className="mt-4 rounded-btn border border-err/40 px-3 py-2 text-sm text-err" role="alert">{say(error.template, error.params)}</p>}

      {phase === "ready" && info && (
        <>
          <p className="mt-4 break-words font-mono text-xs text-mute">
            <span className="text-ink">{name}</span> · {say("{n} channels in {m} groups", { n: channels.length, m: info.groups.length })}
          </p>
          {info.warnings.map((w, i) => <p key={i} className="mt-1 text-sm text-warn">{say(w.template, w.params)}</p>)}

          <div role="group" aria-label={t("Channels")} className="mt-3 max-h-96 overflow-y-auto rounded-btn border border-line-soft">
            {info.groups.map((g, group) => {
              const own = g.channels.map((_, channel) => ({ group, channel })), on = own.filter((p) => picks.has(id(p))).length;
              return (
                <div key={group}>
                  <label className="sticky top-0 flex cursor-pointer items-center gap-3 border-b border-line-soft bg-elevated px-3 py-2 font-mono text-xs text-mute">
                    <input type="checkbox" checked={on > 0 && on === own.length} ref={(el) => { if (el) el.indeterminate = on > 0 && on < own.length; }} disabled={own.length === 0} onChange={(e) => set(own, e.target.checked)} />
                    <span className="min-w-0 break-words">{g.name}</span>
                  </label>
                  {g.channels.map((c, channel) => (
                    <label key={channel} className="flex cursor-pointer flex-wrap items-baseline gap-x-3 border-b border-line-soft px-3 py-1.5 last:border-0 hover:bg-elevated">
                      <input type="checkbox" className="translate-y-px" checked={picks.has(`${group}/${channel}`)} onChange={(e) => set([{ group, channel }], e.target.checked)} />
                      <span className="min-w-0 break-words font-mono text-sm text-ink">{c.name}</span>
                      <span className="font-mono text-xs text-mute">
                        {[c.type, `${c.length.toLocaleString()} ${t("samples")}`, c.unit, c.waveform && `${Number(c.waveform.step.toPrecision(6))} s`, c.scaled && t("scaled")].filter(Boolean).join(" · ")}
                      </span>
                    </label>
                  ))}
                </div>
              );
            })}
            {channels.length === 0 && <p className="px-3 py-2 text-sm text-mute">{t("This file has no channels.")}</p>}
          </div>

          {channels.length > 0 && (
            <fieldset className="mt-4 min-w-0 rounded-btn border border-line-soft p-3">
              <legend className="px-1 font-mono text-[11px] uppercase tracking-wide text-mute">{say("Save {n} channels", { n: chosen.length })}</legend>
              <div className="flex flex-wrap items-center gap-2">
                {hasTime && (
                  <select value={used} onChange={(e) => setTime(e.target.value as TdmsTimeColumn)} aria-label={t("Time column")} className={`${fieldCls} max-w-full`}>
                    <option value="seconds">{t("With a time column in seconds")}</option>
                    {hasClock && <option value="clock">{t("With date and time (UTC)")}</option>}
                    <option value="none">{t("Without a time column")}</option>
                  </select>
                )}
                <button type="button" className={primaryCls} disabled={busy || chosen.length === 0} onClick={() => void write("xlsx")}>Excel</button>
                <button type="button" className={primaryCls} disabled={busy || chosen.length === 0} onClick={() => void write("csv")}>CSV</button>
                <select value={decimal} onChange={(e) => setDecimal(e.target.value as "." | ",")} aria-label={t("Number format of the CSV")} className={`${fieldCls} max-w-full`}>
                  <option value=".">{t("1.5 – columns split by commas")}</option>
                  <option value=",">{t("1,5 – columns split by semicolons")}</option>
                </select>
              </div>
              <div aria-live="polite">
                {busy && <p className="mt-2 font-mono text-xs text-mute">{t("Writing…")} {Math.round(share * 100)}%</p>}
                {note && <p className="mt-2 text-sm text-ok">{note}</p>}
              </div>
            </fieldset>
          )}
        </>
      )}
    </div>
  );
}
