// The block diagram as SVG: series left to right, redundant paths stacked
// between two rails, a k/n mark on a k-out-of-n group.

import type { ReactNode } from "react";
import { formatProbability, type RbdDraftNode } from "@testbench/bench-core/src/rbd";

const BLOCK_W = 128;
const BLOCK_H = 44;
const GAP = 18;
const ROW_GAP = 10;
const STUB = 20;
const MARK = 34;
const END = 16;

interface Box {
  w: number;
  h: number;
  /** Height of the line through the box. */
  mid: number;
  draw: (x: number, y: number) => ReactNode;
}

interface Look {
  values: Map<number, { r: number; q: number }>;
  bad: Set<number>;
  empty: string;
}

const wire = (key: string, x1: number, y1: number, x2: number, y2: number) => <line key={key} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--tb-mute)" strokeWidth="1.25" />;

/** Cuts a name to the box; East Asian characters are twice as wide. */
function cut(text: string, room: number): string {
  let used = 0;
  let out = "";
  for (const c of text) {
    used += c.codePointAt(0)! > 0x2e7f ? 2 : 1;
    if (used > room) return `${out}…`;
    out += c;
  }
  return out;
}

function box(node: RbdDraftNode, look: Look): Box {
  const stroke = look.bad.has(node.id) ? "var(--tb-err)" : "var(--tb-border-structural)";
  if (node.kind === "block" || node.items.length === 0) {
    const value = look.values.get(node.id);
    const empty = node.kind !== "block";
    return {
      w: BLOCK_W, h: BLOCK_H, mid: BLOCK_H / 2,
      draw: (x, y) => (
        <g key={node.id} data-rbd-box={node.id}>
          <title>{node.name}</title>
          <rect x={x} y={y} width={BLOCK_W} height={BLOCK_H} rx="6" fill="var(--tb-elevated)" stroke={stroke} strokeDasharray={empty ? "4 3" : undefined} />
          <text x={x + BLOCK_W / 2} y={y + 18} textAnchor="middle" fill="var(--tb-ink)">{cut(empty ? look.empty : node.name, 17)}</text>
          <text x={x + BLOCK_W / 2} y={y + 34} textAnchor="middle" fill="var(--tb-mute)">
            {value ? `R ${formatProbability(value.r, value.q)}` : empty ? "" : "R —"}
          </text>
        </g>
      ),
    };
  }

  const inner = node.items.map((item) => box(item, look));
  if (node.kind === "series") {
    const above = Math.max(...inner.map((b) => b.mid));
    const below = Math.max(...inner.map((b) => b.h - b.mid));
    return {
      w: inner.reduce((sum, b) => sum + b.w, GAP * (inner.length - 1)), h: above + below, mid: above,
      draw: (x, y) => {
        let at = x;
        const out: ReactNode[] = [];
        inner.forEach((b, i) => {
          if (i) {
            out.push(wire(`w${i}`, at, y + above, at + GAP, y + above));
            at += GAP;
          }
          out.push(b.draw(at, y + above - b.mid));
          at += b.w;
        });
        return <g key={node.id}>{out}</g>;
      },
    };
  }

  const wide = Math.max(...inner.map((b) => b.w));
  const tops: number[] = [];
  let h = 0;
  for (const b of inner) {
    tops.push(h);
    h += b.h + ROW_GAP;
  }
  h -= ROW_GAP;
  const first = inner[0]!.mid;
  const last = tops[tops.length - 1]! + inner[inner.length - 1]!.mid;
  const mid = (first + last) / 2;
  const mark = node.kind === "koon" ? MARK : 0;
  const w = wide + 2 * STUB + mark;
  return {
    w, h, mid,
    draw: (x, y) => {
      const left = x + STUB / 2;
      const right = x + STUB + wide + STUB / 2;
      return (
        <g key={node.id}>
          {wire("in", x, y + mid, left, y + mid)}
          {wire("l", left, y + first, left, y + last)}
          {wire("r", right, y + first, right, y + last)}
          {inner.map((b, i) => {
            const port = y + tops[i]! + b.mid;
            return (
              <g key={i}>
                {wire("a", left, port, x + STUB, port)}
                {b.draw(x + STUB, y + tops[i]!)}
                {wire("b", x + STUB + b.w, port, right, port)}
              </g>
            );
          })}
          {wire("out", right, y + mid, x + w, y + mid)}
          {mark > 0 && node.kind === "koon" && (
            <g>
              <rect x={right + 6} y={y + mid - 10} width={mark - 2} height={20} rx="10" fill="var(--tb-surface)" stroke={stroke} />
              <text x={right + 5 + mark / 2} y={y + mid + 4} textAnchor="middle" fill="var(--tb-ink)">{`${node.k.trim() || "?"}/${node.items.length}`}</text>
            </g>
          )}
        </g>
      );
    },
  };
}

export function RbdDiagram({ root, values, bad, label, empty }: { root: RbdDraftNode; label: string } & Look) {
  const b = box(root, { values, bad, empty });
  const width = b.w + 2 * END + 8;
  const height = b.h + 8;
  const y = 4 + b.mid;
  return (
    // Wide diagrams scroll inside this frame; the page does not.
    <div className="max-h-[28rem] overflow-auto rounded-btn border border-line-soft bg-well p-2" tabIndex={0} role="group" aria-label={label}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="mx-auto block font-mono text-[11px]" data-rbd-diagram>
        {wire("in", 4, y, 4 + END, y)}
        {wire("out", 4 + END + b.w, y, 4 + 2 * END + b.w, y)}
        <circle cx="4" cy={y} r="3" fill="var(--tb-ink)" />
        <circle cx={4 + 2 * END + b.w} cy={y} r="3" fill="var(--tb-ink)" />
        {b.draw(4 + END, 4)}
      </svg>
    </div>
  );
}
