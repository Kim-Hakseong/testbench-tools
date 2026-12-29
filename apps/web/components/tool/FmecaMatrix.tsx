"use client";

import { useRef } from "react";
import { FMECA_MATRIX_COLUMNS, type FmecaMatrix as Matrix, type FmecaSeverityId } from "@testbench/bench-core/src/fmeca";
import { buttonCls, saveBlob } from "@/components/tool/filekit";
import type { FmecaWords } from "./fmecaText";

const AXIS = 74;
const COLUMN = 146;
const LINE = 14;
const SHOWN = 6;
const short = (s: string) => (s.length > 21 ? `${s.slice(0, 20)}…` : s);

/** The criticality matrix as a drawing of its own colours only, so that the saved file looks the same. */
export function FmecaMatrix({ matrix, by, t }: { matrix: Matrix; by: "cr" | "level"; t: FmecaWords }) {
  const svg = useRef<SVGSVGElement>(null);
  if (!matrix.lines.some((l) => l.cells.some((c) => c.length))) return <p className="text-sm text-mute">{t.matrixEmpty}</p>;
  const width = AXIS + COLUMN * FMECA_MATRIX_COLUMNS.length + 1;
  const heights = matrix.lines.map((l) => Math.max(1, ...l.cells.map((c) => Math.min(c.length, SHOWN + 1))) * LINE + 12);
  const tops = heights.map((_, i) => 20 + heights.slice(0, i).reduce((a, b) => a + b, 0));
  const bottom = 20 + heights.reduce((a, b) => a + b, 0);
  const label = (key: string | number | null) => (key === null ? "0" : typeof key === "number" ? `≥ 1e${key}` : key);
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <svg ref={svg} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${width} ${bottom + 40}`} width={width} height={bottom + 40}
          className="max-w-none text-body" fill="currentColor" fontFamily="sans-serif" fontSize="11" role="img" aria-label={t.matrixHead} data-fmeca-matrix>
          <text x="0" y="12">{by === "cr" ? "Cr" : t.cols.level}</text>
          {matrix.lines.map((line, i) => (
            <g key={String(line.key)}>
              <line x1={AXIS} x2={width - 1} y1={tops[i]} y2={tops[i]} stroke="currentColor" strokeOpacity="0.25" />
              <text x={AXIS - 8} y={tops[i]! + heights[i]! / 2 + 4} textAnchor="end">{label(line.key)}</text>
              {line.cells.map((cell, column) => (
                <text key={column} x={AXIS + column * COLUMN + 8} y={tops[i]! + 6}>
                  {cell.slice(0, SHOWN).map((name, n) => (
                    <tspan key={n} x={AXIS + column * COLUMN + 8} dy={LINE - (n ? 0 : 3)}>{short(name)}<title>{name}</title></tspan>
                  ))}
                  {cell.length > SHOWN && <tspan x={AXIS + column * COLUMN + 8} dy={LINE}>{t.matrixOthers(cell.length - SHOWN)}<title>{cell.slice(SHOWN).join(", ")}</title></tspan>}
                </text>
              ))}
            </g>
          ))}
          <line x1={AXIS} x2={width - 1} y1={bottom} y2={bottom} stroke="currentColor" />
          {[...FMECA_MATRIX_COLUMNS, ""].map((c, i) => (
            <g key={i}>
              <line x1={AXIS + i * COLUMN} x2={AXIS + i * COLUMN} y1="20" y2={bottom} stroke="currentColor" strokeOpacity={i ? 0.25 : 1} />
              {c && <text x={AXIS + i * COLUMN + COLUMN / 2} y={bottom + 16} textAnchor="middle">{c} {t.severities[c as FmecaSeverityId]}</text>}
            </g>
          ))}
          <text x={AXIS + (COLUMN * 4) / 2} y={bottom + 34} textAnchor="middle">{t.matrixAxis} →</text>
        </svg>
      </div>
      <button type="button" className={buttonCls} onClick={() => svg.current && saveBlob(new Blob([new XMLSerializer().serializeToString(svg.current)], { type: "image/svg+xml" }), "criticality-matrix.svg")}>{t.saveSvg}</button>
    </div>
  );
}
