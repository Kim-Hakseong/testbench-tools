"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
// Types only: the reader itself is loaded by the worker.
import type { StdfBin } from "@testbench/bench-core/src/files/stdf";
import type { StdfHistogram, StdfInfo, StdfMap, StdfRequest, StdfTestRow } from "@/workers/stdf.worker";
import { buttonCls, DropFile, fieldCls, fill, primaryCls, problemOf, saveBlob, WorkerClient, type Params, type Problem } from "@/components/tool/filekit";
import { useToolText } from "@/components/tool/useToolText";

const SAMPLE = "/samples/sample-lot.stdf.gz";
const GOOD = "#16a34a";
const BAD = ["#dc2626", "#d97706", "#2563eb", "#9333ea", "#0891b2", "#db2777", "#65a30d", "#7c2d12", "#475569", "#ea580c"];
const cellCls = "whitespace-nowrap border-b border-line-soft px-2.5 py-1";
const STEPS = 48;
const TESTS_SHOWN = 1000;
const show = (x: number | null, digits = 5) => (x === null || !Number.isFinite(x) ? "—" : String(Number(x.toPrecision(digits))));
const percent = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)} %` : "—");

type SortKey = "order" | "failed" | "cpk";

/** The dies of one wafer, coloured by hard bin. */
function WaferMap({ map, color, names, label }: { map: StdfMap; color: (bin: number) => string; names: Map<number, string>; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<StdfMap["dies"][number] | null>(null);
  const box = useMemo(() => {
    const xs = map.dies.map((d) => d.x), ys = map.dies.map((d) => d.y);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const x of xs) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
    for (const y of ys) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { x0, x1, y0, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }, [map]);
  const byPlace = useMemo(() => new Map(map.dies.map((d) => [`${d.x}/${d.y}`, d])), [map]);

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
    const dpr = window.devicePixelRatio || 1;
    el.width = width * dpr;
    el.height = width * dpr;
    const ctx = el.getContext("2d")!;
    ctx.scale(dpr, dpr);
    const cw = width / box.w, ch = width / box.h, gap = Math.min(cw, ch) > 5 ? 1 : 0;
    for (const d of map.dies) {
      const cx = map.left ? box.x1 - d.x : d.x - box.x0, cy = map.down ? d.y - box.y0 : box.y1 - d.y;
      ctx.fillStyle = color(d.bin);
      ctx.globalAlpha = d.passed ? 0.75 : 1;
      ctx.fillRect(cx * cw, cy * ch, Math.max(1, cw - gap), Math.max(1, ch - gap));
    }
  }, [map, width, box, color]);

  return (
    <figure className="w-full max-w-sm">
      <canvas ref={canvas} role="img" aria-label={label} className="aspect-square w-full rounded-btn border border-line-soft bg-well"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const cx = Math.floor(((e.clientX - r.left) / r.width) * box.w), cy = Math.floor(((e.clientY - r.top) / r.height) * box.h);
          setAt(byPlace.get(`${map.left ? box.x1 - cx : cx + box.x0}/${map.down ? cy + box.y0 : box.y1 - cy}`) ?? null);
        }}
        onPointerLeave={() => setAt(null)} />
      <figcaption className="mt-1 h-5 truncate font-mono text-xs text-mute">
        {at ? `x ${at.x}, y ${at.y} · bin ${at.bin}${names.get(at.bin) ? ` ${names.get(at.bin)}` : ""}${at.id ? ` · ${at.id}` : ""}` : map.flat ? `flat: ${{ U: "↑", D: "↓", L: "←", R: "→" }[map.flat] ?? map.flat}` : ""}
      </figcaption>
    </figure>
  );
}

/** How the values of one test spread, with its limits. */
function Histogram({ data, test, label }: { data: StdfHistogram; test: StdfTestRow; label: string }) {
  const W = 640, H = 170, base = H - 18, most = Math.max(1, ...data.counts), px = (x: number) => ((x - data.from) / (data.to - data.from)) * W;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="mt-2 w-full max-w-2xl rounded-btn border border-line-soft bg-well text-mute">
      {Array.from(data.counts, (n, i) => n > 0 && <rect key={i} x={(i / data.counts.length) * W + 0.5} width={W / data.counts.length - 1} y={base - (n / most) * (base - 8)} height={(n / most) * (base - 8)} fill="#0284c7" opacity="0.8" />)}
      <line x1="0" x2={W} y1={base} y2={base} stroke="currentColor" strokeWidth="0.5" />
      {[test.low1, test.high1].map((x, i) => x !== null && (
        <g key={i}>
          <line x1={px(x)} x2={px(x)} y1="2" y2={base} stroke="#dc2626" strokeWidth="1.5" strokeDasharray="4 3" />
          <text x={px(x)} y={H - 5} fontSize="11" textAnchor={px(x) > W * 0.9 ? "end" : px(x) < W * 0.1 ? "start" : "middle"} fill="currentColor" className="font-mono">{show(x)}</text>
        </g>
      ))}
    </svg>
  );
}

export function StdfViewerTool() {
  const t = useToolText();
  const say = (template: string, params: Params = {}) => fill(t(template), params);

  const client = useRef<WorkerClient<StdfRequest> | null>(null);
  const [phase, setPhase] = useState<"idle" | "opening" | "ready">("idle");
  const [share, setShare] = useState(0);
  const [name, setName] = useState("");
  const [info, setInfo] = useState<StdfInfo | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [wafer, setWafer] = useState(0);
  const [map, setMap] = useState<StdfMap | null>(null);
  const [test, setTest] = useState<number | null>(null);
  const [hist, setHist] = useState<StdfHistogram | null>(null);
  const [find, setFind] = useState("");
  const [sort, setSort] = useState<SortKey>("order");
  const [soft, setSoft] = useState(false);
  const [what, setWhat] = useState<"parts" | "tests">("parts");
  const [decimal, setDecimal] = useState<"." | ",">(".");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => () => client.current?.close(), []);

  const open = useCallback(async (file: File) => {
    client.current?.close();
    const c = new WorkerClient<StdfRequest>(() => new Worker(new URL("../../workers/stdf.worker.ts", import.meta.url)));
    client.current = c;
    setPhase("opening");
    setShare(0);
    setName(file.name);
    setInfo(null);
    setError(null);
    setMap(null);
    setTest(null);
    setHist(null);
    setFind("");
    setWafer(0);
    setNote("");
    setBusy(false);
    try {
      const got = await c.send<StdfInfo>({ type: "open", file }, setShare);
      if (client.current !== c) return;
      setInfo(got);
      setPhase("ready");
      // The test that fails most is what one looks for first.
      const worst = got.tests.reduce((a, x, i) => (!x.functional && x.count > 0 && (a < 0 || x.failed > got.tests[a]!.failed) ? i : a), -1);
      setTest(worst < 0 ? null : worst);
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
      await open(new File([await res.blob()], "sample-lot.stdf.gz"));
    } catch {
      setError({ template: "The sample file could not be loaded. Check your connection and try again.", params: {} });
    }
  }

  useEffect(() => {
    const c = client.current;
    if (!c || !info || info.wafers.length === 0) return;
    let gone = false;
    c.send<StdfMap>({ type: "map", wafer }).then((m) => { if (!gone) setMap(m); }).catch((e) => { if (!gone) setError(problemOf(e)); });
    return () => { gone = true; };
  }, [info, wafer]);

  useEffect(() => {
    const c = client.current;
    setHist(null);
    if (!c || !info || test === null || info.tests[test]!.count === 0) return;
    let gone = false;
    c.send<StdfHistogram>({ type: "histogram", test, steps: STEPS }).then((h) => { if (!gone) setHist(h); }).catch((e) => { if (!gone) setError(problemOf(e)); });
    return () => { gone = true; };
  }, [info, test]);

  const color = useMemo(() => {
    const bad = new Map((info?.hard ?? []).filter((b) => b.passed !== true).map((b, i) => [b.number, BAD[i % BAD.length]!]));
    return (bin: number) => bad.get(bin) ?? GOOD;
  }, [info]);
  const binNames = useMemo(() => new Map((info?.hard ?? []).map((b) => [b.number, b.name])), [info]);

  const wanted = find.trim().toLowerCase();
  const listed = useMemo(() => {
    const rows = (info?.tests ?? []).map((x, i) => ({ x, i })).filter(({ x }) => !wanted || x.name.toLowerCase().includes(wanted) || String(x.number).includes(wanted) || x.pin.toLowerCase().includes(wanted));
    if (sort === "failed") rows.sort((a, b) => b.x.failed - a.x.failed);
    if (sort === "cpk") rows.sort((a, b) => (Number.isNaN(a.x.cpk) ? Infinity : a.x.cpk) - (Number.isNaN(b.x.cpk) ? Infinity : b.x.cpk));
    return rows;
  }, [info, wanted, sort]);

  async function write(as: "xlsx" | "csv") {
    const c = client.current;
    if (!c) return;
    setError(null);
    setNote("");
    setBusy(true);
    setShare(0);
    try {
      const blob = await c.send<Blob>({ type: "write", what, as, decimal }, setShare);
      if (client.current !== c) return;
      const to = `${name.replace(/\.gz$/i, "").replace(/\.(stdf?|std)$/i, "")}-${what}.${as}`;
      saveBlob(blob, to);
      setNote(say("{name} is ready.", { name: to }));
    } catch (e) {
      if (client.current === c) setError(problemOf(e));
    } finally {
      if (client.current === c) setBusy(false);
    }
  }

  const chosen = test !== null ? info?.tests[test] : undefined;
  const bins: StdfBin[] = info ? (soft ? info.soft : info.hard) : [];
  const facts: [string, string][] = info ? ([
    ["Lot", [info.lot.lot, info.lot.sublot].filter(Boolean).join(" / ")], ["Part type", info.lot.part], ["Test program", [info.lot.program, info.lot.revision].filter(Boolean).join(" ")],
    ["Tester", [info.lot.tester, info.lot.testerType].filter(Boolean).join(", ")], ["Test step", info.lot.flow], ["Temperature", info.lot.temperature],
    ["Started", info.lot.started ? new Date(info.lot.started * 1000).toISOString().slice(0, 16).replace("T", " ") : ""], ["Sites", String(info.sites)],
  ] as [string, string][]).filter(([, v]) => v) : [];

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <DropFile t={t} prompt={t("Drop an .stdf, .std or .stdf.gz file here")} accept=".stdf,.std,.gz,.stdf4" small={phase === "ready"} onFiles={(f) => void open(f[0]!)}>
        <button type="button" onClick={() => void openSample()} className={buttonCls}>{t("Open the sample lot")}</button>
      </DropFile>

      <div aria-live="polite">
        {phase === "opening" && <p className="mt-4 font-mono text-xs text-mute">{say("Reading {name}…", { name })} {Math.round(share * 100)}%</p>}
      </div>
      {error && <p className="mt-4 rounded-btn border border-err/40 px-3 py-2 text-sm text-err" role="alert">{say(error.template, error.params)}</p>}

      {phase === "ready" && info && (
        <>
          <p className="mt-4 break-words font-mono text-xs text-mute"><span className="text-ink">{name}</span></p>
          {info.cut && <p className="mt-1 text-sm text-warn">{t("The file ends early. Everything before that is here.")}</p>}
          {info.damaged > 0 && <p className="mt-1 text-sm text-warn">{say("{n} records are damaged and left out.", { n: info.damaged })}</p>}

          <div className="mt-3 flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <p className="text-2xl text-ink">{percent(info.passed, info.parts)}</p>
            <p className="text-sm text-body">{say("{a} of {b} parts passed", { a: info.passed, b: info.parts })}{info.retests > 0 && ` · ${say("{n} of them tested again", { n: info.retests })}`}</p>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-4">
            {facts.map(([k, v]) => <div key={k} className="min-w-0"><dt className="font-mono text-[11px] text-mute">{t(k)}</dt><dd className="break-words text-ink">{v}</dd></div>)}
          </dl>

          <div className="mt-5 flex flex-col gap-5 sm:flex-row">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-medium text-ink">{t("Bins")}</h2>
                {info.soft.length > 0 && (
                  <select value={soft ? "soft" : "hard"} onChange={(e) => setSoft(e.target.value === "soft")} aria-label={t("Bins")} className={fieldCls}>
                    <option value="hard">{t("Hard bins")}</option>
                    <option value="soft">{t("Soft bins")}</option>
                  </select>
                )}
              </div>
              <div role="region" tabIndex={0} aria-label={t("Bins")} className="mt-2 max-h-96 overflow-auto rounded-btn border border-line-soft bg-well">
                <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
                  <tbody>
                    {bins.map((b) => (
                      <tr key={b.number}>
                        <td className={`${cellCls} font-mono text-ink`}>{!soft && <span aria-hidden="true" className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ backgroundColor: color(b.number) }} />}{b.number}</td>
                        <td className={`${cellCls} text-body`}>{b.name}{b.passed === false ? "" : b.passed ? ` · ${t("pass")}` : ""}</td>
                        <td className={`${cellCls} text-right font-mono text-body`}>{b.count.toLocaleString()}</td>
                        <td className={`${cellCls} text-right font-mono text-mute`}>{percent(b.count, info.parts)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            {info.wafers.length > 0 && map && map.dies.length > 0 && (
              <div className="min-w-0 flex-1">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-medium text-ink">{t("Wafer map")}</h2>
                  <select value={wafer} onChange={(e) => setWafer(Number(e.target.value))} aria-label={t("Wafer")} className={fieldCls}>
                    {info.wafers.map((w, i) => <option key={i} value={i}>{w.id || i + 1} · {percent(w.good, w.parts)}</option>)}
                  </select>
                </div>
                <WaferMap map={map} color={color} names={binNames} label={say("Wafer {id}: {a} of {b} parts passed", { id: info.wafers[wafer]!.id || wafer + 1, a: info.wafers[wafer]!.good, b: info.wafers[wafer]!.parts })} />
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-ink">{say("{n} tests", { n: info.tests.length })}</h2>
            <div className="flex flex-wrap gap-2">
              <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("Name or number…")} aria-label={t("Name or number…")} className={`${fieldCls} w-40`} spellCheck={false} autoComplete="off" />
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label={t("Order of the tests")} className={fieldCls}>
                <option value="order">{t("In test order")}</option>
                <option value="failed">{t("Most failures first")}</option>
                <option value="cpk">{t("Lowest Cpk first")}</option>
              </select>
            </div>
          </div>
          <div role="region" tabIndex={0} aria-label={t("Tests")} className="mt-2 max-h-80 overflow-auto rounded-btn border border-line-soft bg-well">
            <table className="min-w-full border-separate border-spacing-0 text-left text-[13px]">
              <thead className="sticky top-0 bg-elevated text-ink">
                <tr>
                  <th className={`${cellCls} font-medium`}>{t("Test name")}</th>
                  {["Failures", "Low limit", "High limit", "Mean", "Deviation", "Cpk"].map((h) => <th key={h} className={`${cellCls} text-right font-medium`}>{t(h)}</th>)}
                </tr>
              </thead>
              <tbody className="font-mono text-body">
                {listed.slice(0, TESTS_SHOWN).map(({ x, i }) => (
                  <tr key={i} className={i === test ? "bg-elevated" : ""}>
                    <td className={`${cellCls} max-w-[18rem] truncate font-sans`}>
                      {x.functional || x.count === 0
                        ? <span className="text-body" title={x.name}>{x.number} {x.name}</span>
                        : <button type="button" aria-pressed={i === test} title={x.name} onClick={() => setTest(i)} className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">{x.number} {x.name}{x.pin && ` [${x.pin}]`}</button>}
                    </td>
                    <td className={`${cellCls} text-right ${x.failed ? "text-err" : ""}`}>{x.failed.toLocaleString()}</td>
                    <td className={`${cellCls} text-right`}>{show(x.low1)}</td>
                    <td className={`${cellCls} text-right`}>{show(x.high1)}{x.unit && ` ${x.unit}`}</td>
                    <td className={`${cellCls} text-right`}>{show(x.mean)}</td>
                    <td className={`${cellCls} text-right`}>{show(x.deviation, 3)}</td>
                    <td className={`${cellCls} text-right`}>{show(x.cpk, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {listed.length === 0 && <p className="px-3 py-2 text-sm text-mute">{t("Nothing found.")}</p>}
            {listed.length > TESTS_SHOWN && <p className="px-3 py-2 text-sm text-mute">{say("The first {n} tests are listed. Type a part of the name to find others.", { n: TESTS_SHOWN })}</p>}
          </div>

          {chosen && hist && (
            <section className="mt-4">
              <h3 className="break-words text-sm font-medium text-ink">{chosen.number} {chosen.name}{chosen.pin && ` [${chosen.pin}]`}</h3>
              <p className="mt-0.5 font-mono text-xs text-mute">{say("{n} values, {a} to {b} {unit}", { n: chosen.count, a: show(chosen.low), b: show(chosen.high), unit: chosen.unit })}</p>
              <Histogram data={hist} test={chosen} label={say("Histogram of test {n}", { n: String(chosen.number) })} />
            </section>
          )}

          {info.texts.length > 0 && (
            <details className="mt-4 text-sm text-body">
              <summary className="cursor-pointer">{say("{n} lines of text from the test program", { n: info.texts.length })}</summary>
              <pre className="mt-1 max-h-56 overflow-auto rounded-btn border border-line-soft bg-well p-2 font-mono text-xs">{info.texts.join("\n")}</pre>
            </details>
          )}

          <fieldset className="mt-5 min-w-0 rounded-btn border border-line-soft p-3">
            <legend className="px-1 font-mono text-[11px] uppercase tracking-wide text-mute">{t("Save as")}</legend>
            <div className="flex flex-wrap items-center gap-2">
              <select value={what} onChange={(e) => setWhat(e.target.value as "parts" | "tests")} aria-label={t("What to save")} className={`${fieldCls} max-w-full`}>
                <option value="parts">{t("Every part with all its results")}</option>
                <option value="tests">{t("Tests with limits and statistics")}</option>
              </select>
              <button type="button" className={primaryCls} disabled={busy} onClick={() => void write("xlsx")}>Excel</button>
              <button type="button" className={buttonCls} disabled={busy} onClick={() => void write("csv")}>CSV</button>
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
        </>
      )}
    </div>
  );
}
