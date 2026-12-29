"use client";

import { useEffect, useRef, useState } from "react";
import { weibullPaper, type FisherBounds, type LifeRow, type PaperPoint, type WeibullFit } from "@testbench/bench-core/src/weibull";
import type { WeibullWords } from "./weibullText";

/** Most points drawn; more would only paint over each other. */
const DRAWN = 1500;

const short = (v: number) => (v >= 1e6 || v < 1e-3 ? v.toExponential(0) : String(Number(v.toPrecision(6))));
const path = (points: PaperPoint[]) => points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join("");

/** Labels that would run into the one before are left out; the rules stay. */
function spaced<T>(items: T[], at: (i: T) => number, gap: number, keep: (i: T) => boolean = () => false): Set<T> {
  const shown: T[] = items.filter(keep);
  for (const item of items) if (shown.every((s) => Math.abs(at(s) - at(item)) >= gap)) shown.push(item);
  return new Set(shown);
}

export function WeibullPlot({ rows, fit, bounds, t }: { rows: LifeRow[]; fit: WeibullFit; bounds: FisherBounds | null; t: WeibullWords }) {
  const box = useRef<HTMLDivElement>(null);
  // Drawn at the width it is shown at, so that the lettering keeps its size on a phone.
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => el.clientWidth && setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const height = Math.round(Math.min(480, Math.max(320, width * 0.7)));
  const paper = weibullPaper(rows, fit, bounds, { width, height, left: 46, right: 14, top: 10, bottom: 40 });
  const { plot } = paper;
  const every = Math.ceil(paper.points.length / DRAWN);
  const points = paper.points.filter((_, i) => i % every === 0 || i === paper.points.length - 1);
  const named = spaced(paper.xTicks, (v) => v.x, 46);
  const major = [1, 10, 63.2, 99];
  const percents = spaced(paper.yTicks, (v) => v.y, 13, (v) => major.includes(v.percent));

  return (
    <figure>
      <div ref={box} className="w-full min-w-0">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t.plotHead} className="block max-w-full font-mono text-[11px]" data-weibull-plot>
          <clipPath id="weibull-plot-area">
            <rect x={plot.x0} y={plot.y0} width={plot.x1 - plot.x0} height={plot.y1 - plot.y0} />
          </clipPath>
          {paper.yTicks.map((v) => (
            <g key={v.percent}>
              <line x1={plot.x0} x2={plot.x1} y1={v.y} y2={v.y} stroke="var(--tb-border-structural)" strokeDasharray={v.percent === 63.2 ? "2 3" : undefined} />
              {percents.has(v) && <text x={plot.x0 - 6} y={v.y + 3.5} textAnchor="end" fill="var(--tb-mute)">{v.percent}</text>}
            </g>
          ))}
          {paper.xTicks.map((v) => (
            <g key={v.value}>
              <line x1={v.x} x2={v.x} y1={plot.y0} y2={plot.y1} stroke="var(--tb-border-structural)" />
              {named.has(v) && <text x={Math.min(v.x, width - 18)} y={plot.y1 + 15} textAnchor="middle" fill="var(--tb-mute)">{short(v.value)}</text>}
            </g>
          ))}
          <g clipPath="url(#weibull-plot-area)" fill="none">
            {paper.lower.length > 0 && (
              <>
                <path d={path(paper.lower)} stroke="var(--tb-mute)" strokeWidth="1.25" strokeDasharray="5 4" />
                <path d={path(paper.upper)} stroke="var(--tb-mute)" strokeWidth="1.25" strokeDasharray="5 4" />
              </>
            )}
            <path d={path(paper.line)} stroke="var(--tb-ok)" strokeWidth="2" />
            {points.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="3.5" fill="var(--tb-ink)" />)}
          </g>
          <text x={(plot.x0 + plot.x1) / 2} y={height - 6} textAnchor="middle" fill="var(--tb-mute)">{fit.gamma > 0 ? t.xAxisGamma : t.xAxis}</text>
          <text transform={`translate(11 ${(plot.y0 + plot.y1) / 2}) rotate(-90)`} textAnchor="middle" fill="var(--tb-mute)">{t.yAxis}</text>
        </svg>
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
        <span>● {t.legendPoints}</span>
        <span><span className="text-ok">━</span> {t.legendLine}</span>
        {bounds && <span>┄ {t.legendBounds(bounds.confidence * 100)}</span>}
      </figcaption>
    </figure>
  );
}
