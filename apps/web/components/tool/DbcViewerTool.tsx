"use client";

import { useMemo, useState } from "react";
import {
  dbcTable, dbcText, DbcError, decodeFrame, idText, messageFinder, onlyText, parseDbc, parseFrameText, pgnOf, signalBits,
  type Dbc, type DbcMessage, type DbcSignal,
} from "@testbench/bench-core/src/files/dbc";
import { buttonCls, DAMAGED, DropFile, fieldCls, fill, saveBlob, type Params, type Problem } from "@/components/tool/filekit";
import { useToolText } from "@/components/tool/useToolText";

const SAMPLE = "/samples/sample-vehicle.dbc";
const SAMPLE_FRAME = "100#401F2C0137820005";
/** Light enough for dark text in both themes. */
const TINTS = ["#bae6fd", "#bbf7d0", "#fde68a", "#fecdd3", "#ddd6fe", "#fed7aa", "#99f6e4", "#f5d0fe", "#d9f99d", "#c7d2fe"];
const LIST_LIMIT = 500;
const cellCls = "border-b border-line-soft px-2.5 py-1.5 align-top";
const csvCell = (v: string | number) => { const s = String(v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** The frame as a table of bits, each signal in its own tint. */
function BitGrid({ message, signals, label }: { message: DbcMessage; signals: DbcSignal[]; label: string }) {
  const owner = useMemo(() => {
    const map = new Map<number, number>();
    signals.forEach((s, i) => { for (const b of signalBits(s)) if (!map.has(b)) map.set(b, i); });
    return map;
  }, [signals]);
  const rows = Math.min(64, message.length);
  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full max-w-[36rem] table-fixed border-separate border-spacing-px font-mono text-[10px]">
        <thead>
          <tr><th className="w-9 pr-1.5 text-right font-normal text-mute">Byte</th>{[7, 6, 5, 4, 3, 2, 1, 0].map((b) => <th key={b} className="text-center font-normal text-mute">{b}</th>)}</tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, byte) => (
            <tr key={byte}>
              <th className="pr-1.5 text-right font-normal text-mute">{byte}</th>
              {[7, 6, 5, 4, 3, 2, 1, 0].map((bit) => {
                const p = byte * 8 + bit, i = owner.get(p), s = i === undefined ? undefined : signals[i];
                // The name stands in the first cell of the signal in every row.
                const named = i !== undefined && (bit === 7 || owner.get(p + 1) !== i);
                return (
                  <td key={bit} title={s ? `${s.name} · ${p}` : String(p)} style={s ? { backgroundColor: TINTS[i! % TINTS.length], color: "#1c1917" } : undefined}
                    className={`h-6 whitespace-nowrap rounded-[3px] px-0.5 sm:px-1 ${s ? "" : "bg-well text-mute"}`}>
                    <span className="block overflow-hidden text-ellipsis">{named ? s!.name : ""}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DbcViewerTool() {
  const t = useToolText();
  const say = (template: string, params: Params = {}) => fill(t(template), params);
  const [name, setName] = useState("");
  const [dbc, setDbc] = useState<Dbc | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [chosen, setChosen] = useState(0);
  const [find, setFind] = useState("");
  const [frame, setFrame] = useState("");
  const [group, setGroup] = useState("");
  const [note, setNote] = useState("");

  async function open(file: File) {
    setError(null);
    setNote("");
    try {
      const d = parseDbc(dbcText(new Uint8Array(await file.arrayBuffer()), navigator.language));
      setDbc(d);
      setName(file.name);
      setChosen(0);
      setFind("");
      setFrame("");
      setGroup("");
    } catch (e) {
      setDbc(null);
      setError(e instanceof DbcError ? { template: e.template, params: e.params } : DAMAGED);
    }
  }

  async function openSample() {
    try {
      const res = await fetch(SAMPLE);
      if (!res.ok) throw new Error(String(res.status));
      await open(new File([await res.blob()], "sample-vehicle.dbc"));
      setFrame(SAMPLE_FRAME);
    } catch {
      setError({ template: "The sample file could not be loaded. Check your connection and try again.", params: {} });
    }
  }

  const finder = useMemo(() => (dbc ? messageFinder(dbc) : null), [dbc]);
  const typed = frame.trim() === "" ? null : parseFrameText(frame);
  // The frame decides which message is shown, as long as it names one.
  const hit = typed && finder ? finder(typed.id, typed.extended) : undefined;
  const message = hit ?? dbc?.messages[chosen];
  const decoded = hit && typed ? decodeFrame(hit, typed.data) : null;
  const values = new Map(decoded?.map((d) => [d.signal, d]));

  const wanted = find.trim().toLowerCase();
  const listed = useMemo(() => (dbc ? dbc.messages.map((m, i) => ({ m, i })).filter(({ m }) => !wanted
    || m.name.toLowerCase().includes(wanted) || idText(m).toLowerCase().includes(wanted) || String(m.id) === wanted
    || m.signals.some((s) => s.name.toLowerCase().includes(wanted) || s.comment.toLowerCase().includes(wanted))) : []), [dbc, wanted]);

  const groups = message ? [...new Set(message.signals.map(onlyText).filter(Boolean))] : [];
  const shownGroup = groups.includes(group) ? group : groups[0] ?? "";
  const grid = message ? message.signals.filter((s) => (decoded ? values.has(s) : !s.only || onlyText(s) === shownGroup)) : [];
  const signalCount = dbc?.messages.reduce((n, m) => n + m.signals.length, 0) ?? 0;

  async function save(kind: "xlsx" | "csv") {
    if (!dbc) return;
    const rows = dbcTable(dbc), to = `${name.replace(/\.dbc$/i, "")}.${kind}`;
    if (kind === "csv") saveBlob(new Blob(["﻿", rows.map((r) => r.map(csvCell).join(",")).join("\r\n"), "\r\n"], { type: "text/csv" }), to);
    else {
      try {
        const { writeXlsx } = await import("@testbench/bench-core/src/files/xlsx");
        saveBlob(await writeXlsx([{ name: "Signals", rows, widths: [12, 26, 9, 6, 9, 14, 30, 8, 7, 10, 9, 10, 9, 10, 10, 8, 18, 30, 24, 40, 40] }]), to);
      } catch {
        return setError({ template: "The workbook could not be written. Save it as CSV instead.", params: {} });
      }
    }
    setNote(say("{name} is ready: {n} rows.", { name: to, n: rows.length - 1 }));
  }

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <DropFile t={t} prompt={t("Drop a .dbc file here")} accept=".dbc" small={dbc !== null} onFiles={(f) => void open(f[0]!)}>
        <button type="button" onClick={() => void openSample()} className={buttonCls}>{t("Open the sample DBC")}</button>
      </DropFile>
      {error && <p className="mt-4 rounded-btn border border-err/40 px-3 py-2 text-sm text-err" role="alert">{say(error.template, error.params)}</p>}

      {dbc && message && (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 break-words font-mono text-xs text-mute">
              <span className="text-ink">{name}</span> · {say("{m} messages, {n} signals", { m: dbc.messages.length, n: signalCount })}
              {dbc.nodes.length > 0 && <> · {say("{n} nodes", { n: dbc.nodes.length })}</>}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={buttonCls} onClick={() => void save("xlsx")}>{t("Save all as Excel")}</button>
              <button type="button" className={buttonCls} onClick={() => void save("csv")}>{t("Save all as CSV")}</button>
            </div>
          </div>
          <div aria-live="polite">{note && <p className="mt-2 text-sm text-ok">{note}</p>}</div>
          {dbc.skipped.length > 0 && (
            <details className="mt-2 text-sm text-warn">
              <summary className="cursor-pointer">{say("{n} lines were not understood and are left out", { n: dbc.skipped.length })}</summary>
              <ul className="mt-1 max-h-40 overflow-auto font-mono text-xs text-mute">{dbc.skipped.map((s) => <li key={s.line} className="whitespace-pre">{s.line}: {s.text}</li>)}</ul>
            </details>
          )}

          <label className="mt-4 block text-sm text-body">
            {t("Decode a frame: identifier and data bytes, in hexadecimal")}
            <input type="text" value={frame} onChange={(e) => setFrame(e.target.value)} placeholder="123#11223344   ·   0x123 11 22 33 44" spellCheck={false} autoComplete="off" className={`${fieldCls} mt-1.5 block w-full font-mono`} />
          </label>
          <div aria-live="polite" className="text-sm">
            {frame.trim() !== "" && !typed && <p className="mt-1.5 text-err">{t("This is not a frame. Write it like 123#11223344 or 0x123 11 22 33 44.")}</p>}
            {typed && !hit && <p className="mt-1.5 text-warn">{say("The database has no message with the identifier {id}.", { id: idText(typed) })}</p>}
            {hit && typed && typed.data.length < hit.length && <p className="mt-1.5 text-warn">{say("The frame has {n} bytes, the message {m}. Signals beyond the end are left out.", { n: typed.data.length, m: hit.length })}</p>}
          </div>

          <div className="mt-4 flex flex-col gap-4 sm:flex-row">
            <nav aria-label={t("Messages")} className="sm:w-56 sm:shrink-0">
              <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("Message, signal or ID…")} aria-label={t("Message, signal or ID…")} className={`${fieldCls} w-full`} spellCheck={false} autoComplete="off" />
              <ul className="mt-2 max-h-52 overflow-y-auto rounded-btn border border-line-soft p-1 sm:max-h-[36rem]">
                {listed.slice(0, LIST_LIMIT).map(({ m, i }) => {
                  const on = m === message;
                  return (
                    <li key={i}>
                      <button type="button" aria-current={on || undefined} onClick={() => { setChosen(i); setFrame(""); setGroup(""); }}
                        className={`flex w-full items-baseline justify-between gap-2 rounded-btn px-2 py-1 text-left text-sm ${on ? "bg-elevated font-medium text-ink" : "text-body hover:text-ink"}`}>
                        <span className="min-w-0 truncate" title={m.name}>{m.name}</span>
                        <span className="shrink-0 font-mono text-[11px] text-mute">{idText(m)}</span>
                      </button>
                    </li>
                  );
                })}
                {listed.length === 0 && <li className="px-2 py-1 text-sm text-mute">{t("Nothing found.")}</li>}
                {listed.length > LIST_LIMIT && <li className="px-2 py-1 text-sm text-mute">{say("{n} more. Type a part of the name to find them.", { n: listed.length - LIST_LIMIT })}</li>}
              </ul>
            </nav>

            <div className="min-w-0 flex-1">
              <h2 className="break-words text-base font-medium text-ink">{message.name}</h2>
              <p className="mt-1 font-mono text-xs text-mute">
                {idText(message)} ({message.id}) · {say("{n} bytes", { n: message.length })}
                {message.j1939 && <> · PGN {pgnOf(message.id)}</>}
                {message.sender && <> · {say("from {node}", { node: message.sender })}</>}
                {message.cycle > 0 && <> · {say("every {n} ms", { n: message.cycle })}</>}
              </p>
              {message.comment && <p className="mt-1.5 whitespace-pre-wrap text-sm text-body">{message.comment}</p>}

              <div role="region" tabIndex={0} aria-label={say("Signals of {name}", { name: message.name })} className="mt-3 max-h-[32rem] overflow-auto rounded-btn border border-line-soft bg-well">
                <table className="min-w-full border-separate border-spacing-0 text-left text-[13px]">
                  <thead className="sticky top-0 bg-elevated text-ink">
                    <tr>
                      <th className={`${cellCls} font-medium`}>{t("Signal")}</th>
                      {decoded && <th className={`${cellCls} font-medium`}>{t("Value")}</th>}
                      <th className={`${cellCls} font-medium`}>{t("Bits")}</th>
                      <th className={`${cellCls} font-medium`}>{t("Factor, offset")}</th>
                      <th className={`${cellCls} font-medium`}>{t("Value range")}</th>
                      <th className={`${cellCls} font-medium`}>{t("Meaning")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {message.signals.map((s, i) => {
                      const v = values.get(s);
                      return (
                        <tr key={i} className={decoded && !v ? "opacity-45" : ""}>
                          <td className={cellCls}>
                            <span className="font-medium text-ink">{s.name}</span>
                            {(s.isSwitch || s.only) && <span className="block font-mono text-[11px] text-mute">{s.isSwitch ? t("selects the others") : ""}{s.isSwitch && s.only ? " · " : ""}{s.only ? onlyText(s) : ""}</span>}
                          </td>
                          {decoded && <td className={`${cellCls} whitespace-nowrap font-mono text-ink`}>{v ? <>{v.label !== undefined ? `${v.label} (${v.text})` : v.text}{s.unit && ` ${s.unit}`}</> : "—"}</td>}
                          <td className={`${cellCls} whitespace-nowrap font-mono text-body`}>{s.start}|{s.length} {s.littleEndian ? "Intel" : "Motorola"}<span className="block text-[11px] text-mute">{s.float ? `float${s.float}` : t(s.signed ? "signed" : "unsigned")}</span></td>
                          <td className={`${cellCls} whitespace-nowrap font-mono text-body`}>{s.factor}, {s.offset}</td>
                          <td className={`${cellCls} whitespace-nowrap font-mono text-body`}>{s.min === s.max ? "" : `${s.min} … ${s.max}`} {s.unit}</td>
                          <td className={`${cellCls} min-w-[12rem] text-body`}>
                            {s.comment && <span className="block whitespace-pre-wrap">{s.comment}</span>}
                            {s.values && <span className="block max-h-24 overflow-y-auto font-mono text-[11px] text-mute">{[...s.values].map(([k, x]) => `${k} = ${x}`).join(", ")}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {message.signals.length === 0 && <p className="px-3 py-3 text-sm text-mute">{t("This message has no signals.")}</p>}
              </div>

              {message.signals.length > 0 && message.length > 0 && (
                <div className="mt-4">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-ink">{t("Place in the frame")}</h3>
                    {!decoded && groups.length > 1 && (
                      <select value={shownGroup} onChange={(e) => setGroup(e.target.value)} aria-label={t("Multiplexed signals to show")} className={fieldCls}>
                        {groups.map((g) => <option key={g} value={g}>{g}</option>)}
                      </select>
                    )}
                  </div>
                  <BitGrid message={message} signals={grid} label={t("Place in the frame")} />
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
