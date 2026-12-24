"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
// Types only: the reader itself is loaded by the worker.
import type { TdmsChannelInfo, TdmsPick, TdmsProperties, TdmsValue } from "@testbench/bench-core/src/files/tdmsread";
import type { TdmsInfo, TdmsLook, TdmsRequest } from "@/workers/tdms.worker";
import { buttonCls, DropFile, fill, problemOf, WorkerClient, type Params, type Problem } from "@/components/tool/filekit";
import { useToolText } from "@/components/tool/useToolText";

const SAMPLE = "/samples/sample-motor.tdms";
/** A longer channel takes seconds to read; it is plotted when somebody opens it. */
const AT_ONCE = 2e7;
const show = (x: number) => (Number.isFinite(x) ? String(Number(x.toPrecision(6))) : "—");
const text = (v: TdmsValue) => (typeof v === "object" ? v.text : String(v));

function Properties({ of }: { of: TdmsProperties }) {
  return (
    <dl className="grid gap-x-6 font-mono text-xs sm:grid-cols-2">
      {Object.entries(of).map(([k, v]) => <div key={k} className="flex min-w-0 gap-2 py-0.5"><dt className="shrink-0 text-mute">{k}</dt><dd className="min-w-0 break-words text-body">{text(v)}</dd></div>)}
    </dl>
  );
}

/** The whole channel at a glance: one stroke from the smallest to the largest value in each column. */
function Curve({ look, channel }: { look: TdmsLook; channel: TdmsChannelInfo }) {
  const W = 700, H = 130, n = look.min.length, room = (look.high - look.low) * 0.05 || Math.abs(look.low) * 0.1 || 1, y0 = look.low - room, y1 = look.high + room;
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * W : W / 2), y = (v: number) => H - ((v - y0) / (y1 - y0)) * H;
  let d = "";
  for (let i = 0; i < n; i++) {
    const a = look.min[i]!, b = look.max[i]!;
    if (Number.isNaN(a)) continue;
    d += `${d ? "L" : "M"}${x(i).toFixed(1)} ${y(a).toFixed(1)}${a === b ? "" : `L${x(i).toFixed(1)} ${y(b).toFixed(1)}`}`;
  }
  const w = channel.waveform, end = w ? `${show(w.offset + (channel.length - 1) * w.step)} s` : (channel.length - 1).toLocaleString();
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${channel.name}: ${show(look.low)} … ${show(look.high)} ${channel.unit}`} className="h-32 w-full rounded-btn border border-line-soft bg-well">
        <path d={d} fill="none" stroke="#0284c7" strokeWidth="1.25" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-mute"><span>{w ? `${show(w.offset)} s` : "0"}</span><span>{end}</span></div>
    </div>
  );
}

export function TdmsViewerTool() {
  const t = useToolText();
  const say = (template: string, params: Params = {}) => fill(t(template), params);
  const client = useRef<WorkerClient<TdmsRequest> | null>(null);
  const [phase, setPhase] = useState<"idle" | "opening" | "ready">("idle");
  const [name, setName] = useState("");
  const [info, setInfo] = useState<TdmsInfo | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [looks, setLooks] = useState<Record<string, TdmsLook>>({});

  useEffect(() => () => client.current?.close(), []);

  const look = useCallback(async (pick: TdmsPick) => {
    const c = client.current;
    if (!c) return;
    try {
      const got = await c.send<TdmsLook>({ type: "look", pick, count: 10, buckets: 600 });
      if (client.current === c) setLooks((o) => ({ ...o, [`${pick.group}/${pick.channel}`]: got }));
    } catch (e) {
      if (client.current === c) setError(problemOf(e));
    }
  }, []);

  const open = useCallback(async (file: File) => {
    client.current?.close();
    const c = new WorkerClient<TdmsRequest>(() => new Worker(new URL("../../workers/tdms.worker.ts", import.meta.url)));
    client.current = c;
    setPhase("opening");
    setName(file.name);
    setInfo(null);
    setError(null);
    setLooks({});
    try {
      const got = await c.send<TdmsInfo>({ type: "open", file });
      if (client.current !== c) return;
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
      await open(new File([await res.blob()], "sample-motor.tdms"));
    } catch {
      setError({ template: "The sample file could not be loaded. Check your connection and try again.", params: {} });
    }
  }

  // The first channel with numbers (and not too many) stands open, so that a file shows something at once.
  const first = info?.groups.flatMap((g, group) => g.channels.flatMap((c, channel) => (c.kind === "number" && c.length > 0 && c.length <= AT_ONCE ? [`${group}/${channel}`] : [])))[0];

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <DropFile t={t} prompt={t("Drop a .tdms file here")} accept=".tdms" small={phase === "ready"} onFiles={(f) => void open(f[0]!)}>
        <button type="button" onClick={() => void openSample()} className={buttonCls}>{t("Open the sample measurement")}</button>
      </DropFile>
      <div aria-live="polite">{phase === "opening" && <p className="mt-4 font-mono text-xs text-mute">{say("Reading {name}…", { name })}</p>}</div>
      {error && <p className="mt-4 rounded-btn border border-err/40 px-3 py-2 text-sm text-err" role="alert">{say(error.template, error.params)}</p>}

      {phase === "ready" && info && (
        <div className="mt-4 space-y-3">
          <p className="break-words font-mono text-xs text-mute"><span className="text-ink">{name}</span></p>
          {info.warnings.map((w, i) => <p key={i} className="text-sm text-warn">{say(w.template, w.params)}</p>)}
          {Object.keys(info.properties).length > 0 && (
            <div className="rounded-btn border border-line-soft bg-well p-3"><p className="mb-1 text-xs text-mute">{t("file properties")}</p><Properties of={info.properties} /></div>
          )}
          {info.groups.map((g, group) => (
            <div key={`${name}/${group}`} className="rounded-btn border border-line-soft">
              <div className="border-b border-line-soft bg-elevated px-3 py-2 font-mono text-sm text-ink">
                {g.name}<span className="ml-2 text-xs text-mute">{g.channels.length} {t("channels")}</span>
                {Object.keys(g.properties).length > 0 && <div className="mt-1"><Properties of={g.properties} /></div>}
              </div>
              {g.channels.map((c, channel) => {
                const key = `${group}/${channel}`, got = looks[key];
                return (
                  <details key={channel} open={key === first || undefined} className="border-b border-line-soft px-3 py-2 last:border-0" onToggle={(e) => { if (e.currentTarget.open && !got && c.length > 0) void look({ group, channel }); }}>
                    <summary className="cursor-pointer font-mono text-sm text-body">
                      {c.name}<span className="ml-2 text-xs text-mute">{[c.type, `${c.length.toLocaleString()} ${t("samples")}`, c.unit].filter(Boolean).join(" · ")}</span>
                    </summary>
                    <div className="mt-2 space-y-3 sm:pl-4">
                      {!got && c.length > 0 && !error && <p className="font-mono text-xs text-mute" role="status">{say("Reading {name}…", { name: c.name })}</p>}
                      {got && c.kind === "number" && Number.isFinite(got.low) && (
                        <>
                          <Curve look={got} channel={c} />
                          <p className="font-mono text-xs text-mute">{say("min {low} · max {high} · mean {mean}", { low: show(got.low), high: show(got.high), mean: show(got.mean) })} {c.unit}</p>
                        </>
                      )}
                      {got && <p className="break-words font-mono text-xs text-body"><span className="text-mute">{t("first samples")}: </span>{got.first.map((v) => (c.kind === "number" ? show(Number(v)) : v || "“”")).join(", ")}{c.length > got.first.length ? " …" : ""}</p>}
                      {Object.keys(c.properties).length > 0 && <Properties of={c.properties} />}
                    </div>
                  </details>
                );
              })}
            </div>
          ))}
          <p className="text-sm text-mute">
            {t("Need the data itself?")}{" "}
            <Link href="/tools/tdms-to-csv/" className="text-body underline decoration-line-strong underline-offset-4 hover:text-ink">TDMS → Excel, CSV {t("Converter")} →</Link>
          </p>
        </div>
      )}
    </div>
  );
}
