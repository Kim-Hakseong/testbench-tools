"use client";

import { useId, useMemo, useState } from "react";
import { useWidth, type MsaText } from "@/components/tool/msaUi";

/** Three colours that stay apart for colour-blind readers, checked on both backgrounds (tokens.css). */
const SERIES = ["var(--tb-series-1)", "var(--tb-series-2)", "var(--tb-series-3)"];
const QUIET = "var(--tb-border-structural)";

export interface Series {
  name: string;
  y: (number | null)[];
  /** Points without a line between them. */
  points?: boolean;
}

export interface Level {
  y: number;
  name: string;
  dashed?: boolean;
}

export interface NumberLine {
  name: string;
  x: number[];
  y: number[];
  dashed?: boolean;
}

function ticks(lo: number, hi: number, count: number): number[] {
  const raw = (hi - lo) / count;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * unit).find((s) => s >= raw * 0.999)!;
  const out: number[] = [];
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9; k++) out.push(k * step || 0);
  return out;
}

const places = (t: number[]): number => {
  const step = t.length > 1 ? t[1]! - t[0]! : 1;
  return Math.max(0, Math.min(12, -Math.floor(Math.log10(step) + 1e-9)));
};

const HEIGHT = 250;
const TOP = 12;
const BOTTOM = 46;

/** Lines over named places, or points and lines over numbers. One readout follows the pointer. */
export function LineChart({ title, labels, x, series, levels = [], lines = [], xName, yName, fromZero = false, marked, text }: {
  title: string;
  labels: string[];
  /** Positions of the labels on a scale of numbers; without it they stand in equal steps. */
  x?: number[];
  series: Series[];
  levels?: Level[];
  lines?: NumberLine[];
  xName: string;
  yName: string;
  fromZero?: boolean;
  /** Places with a finding. They get a ring. */
  marked?: boolean[];
  text: MsaText;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const id = useId();
  const values = [...series.flatMap((s) => s.y), ...levels.map((l) => l.y), ...lines.flatMap((l) => l.y)].filter((v): v is number => v !== null && Number.isFinite(v));
  // More than three lines cannot be told apart by colour: then only the one farthest from the rest is coloured.
  const farthest = useMemo(() => {
    if (series.length <= 3) return -1;
    const means = series.map((s) => { const v = s.y.filter((y): y is number => y !== null); return v.reduce((a, b) => a + b, 0) / v.length; });
    const all = means.reduce((a, b) => a + b, 0) / means.length;
    return means.reduce((best, m, i) => (Math.abs(m - all) > Math.abs(means[best]! - all) ? i : best), 0);
  }, [series]);
  if (values.length === 0) return null;

  let lo = Math.min(...values, ...(fromZero ? [0] : []));
  let hi = Math.max(...values);
  if (hi === lo) { const d = Math.abs(hi) * 0.01 || 1; lo -= d; hi += d; }
  const pad = (hi - lo) * 0.06;
  if (!(fromZero && lo === 0)) lo -= pad;
  hi += pad;
  const yTicks = ticks(lo, hi, 4);
  const digits = places(yTicks);
  const left = 12 + 7.2 * Math.max(...yTicks.map((t) => text.fix(t, digits).length));
  const inner = Math.max(10, width - left - 14);
  const span = x ? [Math.min(...x), Math.max(...x)] : [0, labels.length - 1];
  const px = (v: number) => left + 8 + (span[1] === span[0] ? 0.5 : (v - span[0]!) / (span[1]! - span[0]!)) * (inner - 16);
  const py = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (HEIGHT - TOP - BOTTOM);
  const place = (i: number) => px(x ? x[i]! : i);
  const colour = (i: number) => (farthest < 0 ? SERIES[i % 3]! : i === farthest ? SERIES[0]! : QUIET);
  // Only as many labels as fit side by side.
  const longest = Math.min(12, Math.max(...labels.map((l) => l.length)));
  const every = x ? 1 : Math.max(1, Math.ceil((longest * 7 + 10) / (inner / Math.max(1, labels.length))));
  const shape = (i: number, cx: number, cy: number, r: number) =>
    farthest < 0 && i === 1 ? <rect x={cx - r} y={cy - r} width={2 * r} height={2 * r} />
      : farthest < 0 && i === 2 ? <path d={`M${cx} ${cy - r * 1.3}L${cx + r * 1.2} ${cy + r}H${cx - r * 1.2}Z`} />
        : <circle cx={cx} cy={cy} r={r} />;
  const move = (clientX: number, e: Element) => {
    const mouse = clientX - e.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < labels.length; i++) if (Math.abs(place(i) - mouse) < Math.abs(place(best) - mouse)) best = i;
    setAt(best);
  };
  const order = farthest < 0 ? series.map((_, i) => i) : [...series.map((_, i) => i).filter((i) => i !== farthest), farthest];

  return (
    <figure className="min-w-0">
      <figcaption id={id} className="text-sm font-medium text-ink">{title}</figcaption>
      {(series.length > 1 || levels.length > 0 || lines.length > 0) && (
        <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
          {(farthest < 0 ? series.map((s, i) => ({ name: s.name, i })) : [{ name: series[farthest]!.name, i: farthest }, { name: text.t("all others"), i: farthest === 0 ? 1 : 0 }]).map(({ name, i }) => (
            <li key={i} className="flex items-center gap-1.5">
              <svg width="18" height="10" aria-hidden="true" stroke={colour(i)} fill={colour(i)}>{!series[i]!.points && <path d="M0 5H18" strokeWidth="2" />}{shape(i, 9, 5, 3.5)}</svg>{name}
            </li>
          ))}
          {[...levels, ...lines].filter((l, i, all) => all.findIndex((o) => o.name === l.name) === i).map((l) => (
            <li key={l.name} className="flex items-center gap-1.5">
              <svg width="18" height="10" aria-hidden="true"><path d="M0 5H18" stroke="var(--tb-mute)" strokeWidth="1.5" strokeDasharray={l.dashed ? "5 3" : undefined} /></svg>{l.name}
            </li>
          ))}
        </ul>
      )}
      <div ref={box} className="relative mt-1 min-h-[250px]">
        {width > 0 && (
          <svg width={width} height={HEIGHT} role="img" aria-labelledby={id} data-chart={title}
            onPointerMove={(e) => move(e.clientX, e.currentTarget)} onPointerLeave={() => setAt(null)} onPointerDown={(e) => move(e.clientX, e.currentTarget)}>
            {yTicks.map((t) => (
              <g key={t}>
                <path d={`M${left} ${py(t)}H${width - 6}`} stroke="var(--tb-border-soft)" />
                <text x={left - 6} y={py(t) + 4} textAnchor="end" fontSize="11" fill="var(--tb-mute)">{text.fix(t, digits)}</text>
              </g>
            ))}
            {x ? ticks(span[0]!, span[1]!, Math.min(6, Math.max(2, Math.floor(inner / 80)))).map((t, _, all) => <text key={t} x={px(t)} y={HEIGHT - 26} textAnchor="middle" fontSize="11" fill="var(--tb-mute)">{text.fix(t, places(all))}</text>)
              : labels.map((l, i) => i % every === 0 && <text key={i} x={place(i)} y={HEIGHT - 26} textAnchor="middle" fontSize="11" fill="var(--tb-mute)">{l.length > 12 ? `${l.slice(0, 11)}…` : l}</text>)}
            <text x={left + inner / 2} y={HEIGHT - 6} textAnchor="middle" fontSize="11" fill="var(--tb-mute)">{xName}</text>
            {levels.map((l, i) => <path key={i} d={`M${left} ${py(l.y)}H${width - 6}`} stroke="var(--tb-mute)" strokeWidth="1.5" strokeDasharray={l.dashed ? "6 4" : undefined} />)}
            {lines.map((l, i) => <path key={i} d={l.x.map((v, k) => `${k === 0 ? "M" : "L"}${px(v)} ${py(l.y[k]!)}`).join("")} fill="none" stroke="var(--tb-mute)" strokeWidth="1.5" strokeDasharray={l.dashed ? "6 4" : undefined} />)}
            {at !== null && <path d={`M${place(at)} ${TOP}V${HEIGHT - BOTTOM}`} stroke="var(--tb-mute)" strokeWidth="1" />}
            {order.map((i) => {
              const s = series[i]!;
              const c = colour(i);
              const dots = labels.length > 60 && !s.points ? 0 : labels.length > 30 ? 2.5 : 4;
              return (
                <g key={i} fill={c} stroke={c}>
                  {!s.points && <path d={s.y.map((v, k) => (v === null ? "" : `${k === 0 || s.y[k - 1] === null ? "M" : "L"}${place(k)} ${py(v)}`)).join("")} fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
                  {dots > 0 && <g stroke="var(--tb-surface)" strokeWidth={s.points || dots < 4 ? 0 : 1.5}>{s.y.map((v, k) => v !== null && <g key={k}>{shape(i, place(k), py(v), dots)}</g>)}</g>}
                </g>
              );
            })}
            {marked?.map((m, k) => { const v = series[0]!.y[k]; return m && v !== null && v !== undefined && <circle key={k} cx={place(k)} cy={py(v)} r="8" fill="none" stroke="var(--tb-err)" strokeWidth="2" />; })}
          </svg>
        )}
        {at !== null && width > 0 && (
          <div className="pointer-events-none absolute top-0 z-10 max-w-[240px] rounded-btn border border-line-strong bg-elevated px-2.5 py-1.5 text-xs shadow-sm"
            style={place(at) > width / 2 ? { right: width - place(at) + 10 } : { left: place(at) + 10 }}>
            <div className="truncate text-mute">{labels[at]}</div>
            {series.slice(0, 8).map((s, i) => s.y[at] !== null && (
              <div key={i} className="flex items-center gap-1.5"><span className="h-0.5 w-3 shrink-0" style={{ background: colour(i) }} /><span className="font-mono text-ink">{text.num(s.y[at], 6)}</span><span className="truncate text-mute">{series.length > 1 ? s.name : ""}</span></div>
            ))}
            {series.length > 8 && <div className="text-mute">…</div>}
          </div>
        )}
      </div>
      <span className="sr-only">{yName}</span>
    </figure>
  );
}

export interface Bar {
  key: string;
  name: string;
  value: number;
  verdict: string;
  verdictClass: string;
}

/** Bars from the left with the two acceptance limits; choosing one opens the test. */
export function ErrorBars({ bars, good, bad, choose, chosen, text }: { bars: Bar[]; good: number; bad: number; choose: (key: string) => void; chosen: string; text: MsaText }) {
  // Room for the number behind the longest bar.
  const top = Math.max(bad * 1.25, ...bars.map((b) => b.value)) * 1.25;
  const at = (v: number) => `${(100 * v) / top}%`;
  return (
    <ul className="mt-3 space-y-1">
      {bars.map((b) => (
        <li key={b.key}>
          <button type="button" onClick={() => choose(b.key)} aria-pressed={chosen === b.key} title={`${b.name}: ${text.fix(b.value, 1)} %`}
            className={`block w-full rounded-btn px-2 py-1 text-left transition-colors hover:bg-elevated ${chosen === b.key ? "bg-elevated" : ""}`}>
            <span className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="min-w-0 truncate text-ink">{b.name}</span>
              <span className={`shrink-0 text-xs font-medium ${b.verdictClass}`}>{b.verdict}</span>
            </span>
            <span className="relative mt-1 block h-4">
              <span className="absolute inset-y-0 left-0 rounded-r" style={{ width: at(b.value), background: "var(--tb-series-1)" }} />
              <span className="absolute -inset-y-1 w-px bg-mute" style={{ left: at(good) }} />
              <span className="absolute -inset-y-1 w-px bg-mute" style={{ left: at(bad) }} />
              <span className="absolute inset-y-0 ml-1 flex items-center rounded-sm bg-surface px-1 font-mono text-[11px] text-ink" style={{ left: at(b.value) }}>{text.fix(b.value, 1)}</span>
            </span>
          </button>
        </li>
      ))}
      <li className="relative mx-2 h-4 font-mono text-[11px] text-mute" aria-hidden="true">
        <span className="absolute -translate-x-1/2" style={{ left: at(good) }}>{text.num(good)} %</span>
        <span className="absolute -translate-x-1/2" style={{ left: at(bad) }}>{text.num(bad)} %</span>
      </li>
    </ul>
  );
}
