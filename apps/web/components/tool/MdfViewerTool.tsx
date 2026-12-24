"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
// Types only: the reader itself is loaded by the worker.
import type { MdfEnvelope, MdfPick } from "@testbench/bench-core/src/files/mdf";
import type { MdfCsvOut, MdfInfo, MdfRequest, MdfTexts } from "@/workers/mdf.worker";
import { buttonCls, DropFile, fieldCls, fill, primaryCls, problemOf, saveBlob, WorkerClient, type Params, type Problem } from "@/components/tool/filekit";
import { useToolText } from "@/components/tool/useToolText";

const SAMPLE = "/samples/sample-drive.mf4";
const MAX_PLOTS = 8;
const LINES = ["#0284c7", "#0d9488", "#b45309", "#be185d", "#4d7c0f", "#4338ca", "#c2410c", "#7e22ce"];
const PAD_L = 58, PAD_R = 6;

const id = (p: MdfPick) => `${p.group}/${p.channel}`;
const short = (x: number) => (Number.isFinite(x) ? String(Number(x.toPrecision(6))) : "—");
type Span = { from: number; to: number };

/** One channel over time. Every plot shows the same stretch; dragging picks a new one. */
function Plot({ label, color, data, span, cursor, onCursor, onZoom, names }: {
  label: string; color: string; data: MdfEnvelope | null; span: Span; cursor: number | null;
  onCursor: (t: number | null) => void; onZoom: (s: Span) => void;
  names: { aria: string; at: (time: string, value: string) => string };
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const o = new ResizeObserver(() => setWidth(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !width) return;
    const dpr = window.devicePixelRatio || 1, H = el.clientHeight;
    el.width = width * dpr;
    el.height = H * dpr;
    const ctx = el.getContext("2d")!;
    ctx.scale(dpr, dpr);
    const css = getComputedStyle(document.documentElement);
    const mute = css.getPropertyValue("--tb-mute").trim() || "#777", rule = css.getPropertyValue("--tb-border-structural").trim() || "#ccc";
    const w = width - PAD_L - PAD_R, top = 6, bottom = 6, h = H - top - bottom;
    ctx.font = "10px 'Geist Mono', monospace";
    ctx.fillStyle = mute;
    ctx.strokeStyle = rule;
    ctx.lineWidth = 0.5;
    const low = data?.low ?? NaN, high = data?.high ?? NaN;
    const room = high > low ? (high - low) * 0.06 : Math.abs(low) * 0.1 || 1;
    const y0 = low - room, y1 = high + room;
    const py = (y: number) => top + (1 - (y - y0) / (y1 - y0)) * h;
    if (Number.isFinite(low)) for (const y of high > low ? [low, (low + high) / 2, high] : [low]) {
      ctx.beginPath();
      ctx.moveTo(PAD_L, py(y));
      ctx.lineTo(width - PAD_R, py(y));
      ctx.stroke();
      ctx.fillText(String(Number(y.toPrecision(4))).slice(0, 9), 2, py(y) + 3);
    }
    if (data) {
      const n = data.min.length;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.25;
      ctx.lineJoin = "round";
      ctx.beginPath();
      let last = false;
      for (let i = 0; i < n; i++) {
        const a = data.min[i]!, b = data.max[i]!;
        if (Number.isNaN(a)) continue; // no sample in this column: the line goes on to the next one
        const x = PAD_L + ((i + 0.5) / n) * w;
        if (last) ctx.lineTo(x, py(a)); else ctx.moveTo(x, py(a));
        if (b !== a) ctx.lineTo(x, py(b));
        last = true;
      }
      ctx.stroke();
      if (data.count === 1) { const i = data.min.findIndex((v) => !Number.isNaN(v)); ctx.beginPath(); ctx.arc(PAD_L + ((i + 0.5) / n) * w, py(low), 2.5, 0, 7); ctx.fill(); }
    }
    const at = (t: number) => PAD_L + ((t - span.from) / (span.to - span.from || 1)) * w;
    if (drag) {
      ctx.fillStyle = mute;
      ctx.globalAlpha = 0.18;
      ctx.fillRect(at(Math.min(drag.from, drag.to)), top, Math.abs(at(drag.to) - at(drag.from)), h);
      ctx.globalAlpha = 1;
    }
    if (cursor !== null && cursor >= span.from && cursor <= span.to) {
      ctx.strokeStyle = mute;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(at(cursor), top);
      ctx.lineTo(at(cursor), H - bottom);
      ctx.stroke();
    }
  }, [data, width, color, span, cursor, drag]);

  const time = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = (e.clientX - r.left - PAD_L) / (r.width - PAD_L - PAD_R);
    return span.from + Math.min(1, Math.max(0, f)) * (span.to - span.from);
  };
  let value = "";
  if (data && cursor !== null && cursor >= span.from && cursor <= span.to) {
    // The column under the cursor, or the last one before it that has a sample.
    let i = Math.min(data.min.length - 1, Math.floor(((cursor - span.from) / (span.to - span.from || 1)) * data.min.length));
    while (i > 0 && Number.isNaN(data.min[i]!)) i--;
    const a = data.min[i]!, b = data.max[i]!;
    if (!Number.isNaN(a)) value = names.at(short(cursor), a === b ? short(a) : `${short(a)} … ${short(b)}`);
  }
  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="min-w-0 break-words font-medium text-ink"><span aria-hidden="true" className="mr-1.5 inline-block h-2 w-3 rounded-sm align-middle" style={{ backgroundColor: color }} />{label}</span>
        <span className="font-mono text-[11px] text-mute">{value || names.aria}</span>
      </figcaption>
      <canvas ref={canvas} role="img" aria-label={`${label}. ${names.aria}`}
        className="mt-1 h-24 w-full cursor-crosshair touch-pan-y rounded-btn border border-line-soft bg-well"
        onPointerDown={(e) => { if (e.pointerType === "mouse" && e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); const t = time(e); setDrag({ from: t, to: t }); } else onCursor(time(e)); }}
        onPointerMove={(e) => { const t = time(e); onCursor(t); if (drag) setDrag({ ...drag, to: t }); }}
        onPointerUp={() => {
          if (drag && Math.abs(drag.to - drag.from) > (span.to - span.from) / 200) onZoom({ from: Math.min(drag.from, drag.to), to: Math.max(drag.from, drag.to) });
          setDrag(null);
        }}
        onPointerLeave={() => onCursor(null)} />
    </figure>
  );
}

export function MdfViewerTool() {
  const t = useToolText();
  const say = (template: string, params: Params = {}) => fill(t(template), params);

  const client = useRef<WorkerClient<MdfRequest> | null>(null);
  const [phase, setPhase] = useState<"idle" | "opening" | "ready">("idle");
  const [name, setName] = useState("");
  const [info, setInfo] = useState<MdfInfo | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [picks, setPicks] = useState<MdfPick[]>([]);
  const [find, setFind] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);
  const [zoom, setZoom] = useState<Span | null>(null);
  const [plots, setPlots] = useState<Record<string, { key: string; data: MdfEnvelope }>>({});
  const [texts, setTexts] = useState<Record<string, MdfTexts>>({});
  const [cursor, setCursor] = useState<number | null>(null);
  const [fixed, setFixed] = useState(false);
  const [step, setStep] = useState("0.1");
  const [decimal, setDecimal] = useState<"." | ",">(".");
  const [busy, setBusy] = useState<number | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => () => client.current?.close(), []);

  const open = useCallback(async (file: File) => {
    client.current?.close();
    const c = new WorkerClient<MdfRequest>(() => new Worker(new URL("../../workers/mdf.worker.ts", import.meta.url)));
    client.current = c;
    setPhase("opening");
    setName(file.name);
    setInfo(null);
    setError(null);
    setPicks([]);
    setPlots({});
    setTexts({});
    setZoom(null);
    setFind("");
    setNote("");
    setBusy(null);
    try {
      const got = await c.send<MdfInfo>({ type: "open", file });
      if (client.current !== c) return;
      // Start with something on screen: the first channels of the first group that holds numbers.
      const g = got.groups.findIndex((x) => x.samples > 1 && x.channels.some((ch) => !ch.isMaster && !ch.isText));
      if (g >= 0) setPicks(got.groups[g]!.channels.flatMap((ch, channel) => (ch.isMaster || ch.isText ? [] : [{ group: g, channel }])).slice(0, 2));
      setShowEmpty(false);
      setInfo(got);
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
      await open(new File([await res.blob()], "sample-drive.mf4"));
    } catch {
      setError({ template: "The sample file could not be loaded. Check your connection and try again.", params: {} });
    }
  }

  const channelOf = (p: MdfPick) => info!.groups[p.group]!.channels[p.channel]!;
  const labelOf = (p: MdfPick) => { const c = channelOf(p); return `${c.name}${c.unit ? ` [${c.unit}]` : ""}`; };

  const full = useMemo<Span | null>(() => {
    if (!info) return null;
    const spans = picks.map((p) => info.groups[p.group]!.span).filter((s): s is Span => s !== null);
    if (spans.length === 0) return null;
    const from = Math.min(...spans.map((s) => s.from)), to = Math.max(...spans.map((s) => s.to));
    return { from, to: to > from ? to : from + 1 };
  }, [info, picks]);
  const span = zoom ?? full;
  const spanKey = span ? `${span.from}:${span.to}` : "";
  const numeric = info ? picks.filter((p) => !channelOf(p).isText) : [];
  const words = info ? picks.filter((p) => channelOf(p).isText || channelOf(p).isState) : [];

  useEffect(() => {
    const c = client.current;
    if (!c || !info || !span) return;
    let gone = false;
    for (const p of picks) {
      const k = id(p);
      const ch = info.groups[p.group]!.channels[p.channel]!;
      if (ch.isText || ch.isState) {
        if (!texts[k]) c.send<MdfTexts>({ type: "texts", pick: p }).then((r) => { if (!gone) setTexts((o) => ({ ...o, [k]: r })); }).catch((e) => { if (!gone) setError(problemOf(e)); });
      }
      if (!ch.isText && plots[k]?.key !== spanKey) {
        c.send<MdfEnvelope>({ type: "plot", pick: p, from: span.from, to: span.to, buckets: 700 })
          .then((data) => { if (!gone) setPlots((o) => ({ ...o, [k]: { key: spanKey, data } })); })
          .catch((e) => { if (!gone) setError(problemOf(e)); });
      }
    }
    return () => { gone = true; };
    // plots and texts are what this fills: a change in them asks for nothing new
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, picks, spanKey]);

  function toggle(p: MdfPick) {
    setNote("");
    setPicks((old) => (old.some((q) => id(q) === id(p)) ? old.filter((q) => id(q) !== id(p)) : [...old, p]));
  }

  const stepNumber = Number(step.replace(",", "."));
  const stepOk = !fixed || stepNumber > 0;

  async function exportCsv() {
    const c = client.current;
    if (!c) return;
    setError(null);
    setNote("");
    setBusy(0);
    try {
      const out = await c.send<MdfCsvOut>({ type: "csv", picks, options: { step: fixed ? stepNumber : null, decimal } }, setBusy);
      if (client.current !== c) return;
      const to = `${name.replace(/\.[^.]*$/, "")}.csv`;
      saveBlob(out.blob, to);
      setNote(say("{name} is ready: {n} rows.", { name: to, n: out.rows }));
      if (out.rows > 1_048_575) setNote((n) => `${n} ${t("Excel shows only the first 1,048,576 rows of a file.")}`);
    } catch (e) {
      if (client.current === c) setError(problemOf(e));
    } finally {
      if (client.current === c) setBusy(null);
    }
  }

  const wanted = find.trim().toLowerCase();
  const empty = info ? info.groups.filter((g) => g.samples === 0).length : 0;
  const listed = info
    ? info.groups.map((g, group) => ({
        g, group,
        channels: g.channels.map((c, channel) => ({ c, channel })).filter(({ c }) => !c.isMaster && (!wanted || c.name.toLowerCase().includes(wanted) || c.comment.toLowerCase().includes(wanted))),
      })).filter((x) => (showEmpty || x.g.samples > 0) && x.channels.length > 0)
    : [];
  const LIST_LIMIT = 600;
  let room = LIST_LIMIT;
  const total = info ? info.groups.reduce((n, g) => n + g.channels.filter((c) => !c.isMaster).length, 0) : 0;
  const found = listed.reduce((n, x) => n + x.channels.length, 0);

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <DropFile t={t} prompt={t("Drop an .mf4, .mdf or INCA .dat file here")} accept=".mf4,.mdf,.dat,.mf3,.mdf4" small={phase === "ready"} onFiles={(f) => void open(f[0]!)}>
        <button type="button" onClick={() => void openSample()} className={buttonCls}>{t("Open the sample measurement")}</button>
      </DropFile>

      <div aria-live="polite">
        {phase === "opening" && <p className="mt-4 font-mono text-xs text-mute">{say("Reading {name}…", { name })}</p>}
      </div>
      {error && <p className="mt-4 rounded-btn border border-err/40 px-3 py-2 text-sm text-err" role="alert">{say(error.template, error.params)}</p>}

      {phase === "ready" && info && (
        <>
          <p className="mt-4 break-words font-mono text-xs text-mute">
            <span className="text-ink">{name}</span> · MDF {info.version}
            {info.start && <> · {new Date(info.start.ms).toISOString().slice(0, 19).replace("T", " ")}{info.start.utc ? " UTC" : ""}</>}
            {" · "}{say("{n} channels in {m} groups", { n: total, m: info.groups.length })}
          </p>
          {info.comment && <p className="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap text-sm text-mute">{info.comment}</p>}
          {info.warnings.map((w, i) => <p key={i} className="mt-2 text-sm text-warn">{say(w.template, w.params)}</p>)}

          <div className="mt-4 flex flex-col gap-4 sm:flex-row">
            <div className="sm:w-60 sm:shrink-0">
              <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("Find a channel…")} aria-label={t("Find a channel…")} className={`${fieldCls} w-full`} spellCheck={false} autoComplete="off" />
              <div role="group" aria-label={t("Channels")} className="mt-2 max-h-56 overflow-y-auto rounded-btn border border-line-soft p-1 sm:max-h-[34rem]">
                {listed.map(({ g, group, channels }) => {
                  if (room <= 0) return null;
                  const part = channels.slice(0, room);
                  room -= part.length;
                  return (
                    <div key={group}>
                      <h2 className="break-words px-2 pb-1 pt-2 font-mono text-[11px] text-mute" title={g.comment || undefined}>
                        {g.name || g.comment.split("\n")[0]?.slice(0, 60) || say("Group {n}", { n: group + 1 })} · {g.samples.toLocaleString()}
                      </h2>
                      {part.map(({ c, channel }) => (
                        <label key={channel} title={[c.comment, c.type].filter(Boolean).join(" · ")} className="flex cursor-pointer items-baseline gap-2 rounded-btn px-2 py-0.5 text-sm text-body hover:text-ink">
                          <input type="checkbox" className="shrink-0 translate-y-px" checked={picks.some((p) => p.group === group && p.channel === channel)} onChange={() => toggle({ group, channel })} />
                          <span className="min-w-0 break-words [overflow-wrap:anywhere]">{c.name}{c.unit && <span className="font-mono text-[11px] text-mute"> {c.unit}</span>}</span>
                        </label>
                      ))}
                    </div>
                  );
                })}
                {found === 0 && <p className="px-2 py-1 text-sm text-mute">{t(wanted ? "No channel has this in its name." : "This file holds no samples.")}</p>}
                {found > LIST_LIMIT && <p className="px-2 py-1 text-sm text-mute">{say("{n} more. Type a part of the name to find them.", { n: found - LIST_LIMIT })}</p>}
              </div>
              {empty > 0 && (
                <label className="mt-2 flex items-center gap-2 text-xs text-mute">
                  <input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} />
                  {say("Also list {n} groups without samples", { n: empty })}
                </label>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-4">
              {picks.length === 0 && <p className="text-sm text-mute">{t("Tick channels in the list to plot and export them.")}</p>}
              {span && numeric.length > 0 && (
                <div className="space-y-3">
                  {numeric.slice(0, MAX_PLOTS).map((p, k) => {
                    const data = plots[id(p)]?.data ?? null;
                    return (
                      <Plot key={id(p)} label={labelOf(p)} color={LINES[k % LINES.length]!} data={data} span={span} cursor={cursor} onCursor={setCursor} onZoom={setZoom}
                        names={{
                          aria: data ? (data.count ? say("min {low} · max {high} · mean {mean}", { low: short(data.low), high: short(data.high), mean: short(data.mean) }) : t("no values here")) : "…",
                          at: (time, value) => `${time} s: ${value}`,
                        }} />
                    );
                  })}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-mono text-xs text-mute">{short(span.from)} – {short(span.to)} s</p>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className={buttonCls} aria-label={t("Earlier")} disabled={!zoom || !full || zoom.from <= full.from}
                        onClick={() => { const w = span.to - span.from, from = Math.max(full!.from, span.from - w * 0.8); setZoom({ from, to: from + w }); }}>←</button>
                      <button type="button" className={buttonCls} onClick={() => { const c = (span.from + span.to) / 2, w = (span.to - span.from) / 4; setZoom({ from: c - w, to: c + w }); }}>{t("Zoom in")}</button>
                      <button type="button" className={buttonCls} disabled={!zoom} onClick={() => setZoom(null)}>{t("Whole measurement")}</button>
                      <button type="button" className={buttonCls} aria-label={t("Later")} disabled={!zoom || !full || zoom.to >= full.to}
                        onClick={() => { const w = span.to - span.from, to = Math.min(full!.to, span.to + w * 0.8); setZoom({ from: to - w, to }); }}>→</button>
                    </div>
                  </div>
                  {numeric.length > MAX_PLOTS && <p className="text-sm text-mute">{say("The first {n} channels are plotted. The CSV holds all you ticked.", { n: MAX_PLOTS })}</p>}
                </div>
              )}
              {words.map((p) => {
                const r = texts[id(p)];
                return (
                  <section key={id(p)}>
                    <h3 className="break-words text-sm font-medium text-ink">{labelOf(p)}</h3>
                    <div tabIndex={0} role="region" aria-label={labelOf(p)} className="mt-1 max-h-40 overflow-auto rounded-btn border border-line-soft bg-well px-2.5 py-1.5 font-mono text-xs text-body">
                      {!r ? "…" : r.runs.length === 0 ? t("no values here") : r.runs.map((x, i) => <div key={i} className="whitespace-pre-wrap break-words"><span className="text-mute">{short(x.time)} s</span>  {x.text || "—"}</div>)}
                      {r?.more && <div className="text-mute">…</div>}
                    </div>
                  </section>
                );
              })}

              {picks.length > 0 && (
                <fieldset className="min-w-0 rounded-btn border border-line-soft p-3">
                  <legend className="px-1 font-mono text-[11px] uppercase tracking-wide text-mute">CSV</legend>
                  <div className="flex flex-wrap items-center gap-2">
                    <select value={fixed ? "step" : "all"} onChange={(e) => setFixed(e.target.value === "step")} aria-label={t("Rows of the CSV")} className={`${fieldCls} max-w-full`}>
                      <option value="all">{t("A row for every time stamp")}</option>
                      <option value="step">{t("A row at a fixed step, last value held")}</option>
                    </select>
                    {fixed && (
                      <label className="flex items-center gap-1.5 text-sm text-body">
                        <input type="text" inputMode="decimal" value={step} onChange={(e) => setStep(e.target.value)} aria-label={t("Step in seconds")} className={`${fieldCls} w-20 font-mono ${stepOk ? "" : "border-err"}`} /> s
                      </label>
                    )}
                    <select value={decimal} onChange={(e) => setDecimal(e.target.value as "." | ",")} aria-label={t("Number format")} className={`${fieldCls} max-w-full`}>
                      <option value=".">{t("1.5 – columns split by commas")}</option>
                      <option value=",">{t("1,5 – columns split by semicolons")}</option>
                    </select>
                    <button type="button" className={primaryCls} disabled={busy !== null || !stepOk} onClick={() => void exportCsv()}>
                      {say("Save {n} channels as CSV", { n: picks.length })}
                    </button>
                  </div>
                  <div aria-live="polite">
                    {busy !== null && <p className="mt-2 font-mono text-xs text-mute">{say("Writing: {n} rows", { n: busy })}</p>}
                    {note && <p className="mt-2 text-sm text-ok">{note}</p>}
                  </div>
                </fieldset>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
