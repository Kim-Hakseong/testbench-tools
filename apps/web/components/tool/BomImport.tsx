"use client";

// The import panel of a BOM file, shared by the MTBF calculator and the derating check.

import { useState } from "react";
import { BOM_FIELDS, bomLines, guessBomMapping, type BomField, type BomMapping } from "@testbench/bench-core/src/bom";
import type { BomFile } from "./bomFile";

/** The words of the panel, in the page's language. */
export interface BomImportText {
  importHead: string;
  sheet: string;
  headerRow: string;
  columns: Record<BomField, string>;
  none: string;
  preview: string;
  needColumn: string;
  noLines: string;
  replace: (n: number) => string;
  cancel: string;
}

const inputCls =
  "mt-1 w-full min-w-0 rounded-btn border border-line-strong bg-well px-2.5 py-2 font-mono text-sm text-ink outline-none transition-colors focus:border-mute";
const actionCls =
  "rounded-btn border border-line-strong px-3 py-2 text-sm text-body transition-colors hover:border-mute hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";

/** Column mapping of a file that has been read, with a look at its first lines. */
export function BomImport({ file, text: t, onImport, onCancel }: {
  file: BomFile;
  text: BomImportText;
  onImport: (rows: string[][], header: number, map: BomMapping) => void;
  onCancel: () => void;
}) {
  const start = Math.max(0, file.sheets.findIndex((s) => Object.keys(guessBomMapping(s.rows[s.header] ?? [])).length > 1));
  const [sheet, setSheet] = useState(start);
  const [header, setHeader] = useState(file.sheets[start]!.header);
  const [map, setMap] = useState<BomMapping>(() => guessBomMapping(file.sheets[start]!.rows[file.sheets[start]!.header] ?? []));

  const rows = file.sheets[sheet]!.rows;
  const head = rows[header] ?? [];
  const width = Math.max(head.length, ...rows.slice(header + 1, header + 6).map((r) => r.length), 0);
  const { lines } = bomLines(rows, header, map);
  const usable = map.ref !== undefined || map.value !== undefined || map.description !== undefined;
  const columnName = (i: number) => (head[i]?.trim() ? head[i]!.trim() : `#${i + 1}`);

  function pickHeader(s: number, h: number) {
    setSheet(s);
    setHeader(h);
    setMap(guessBomMapping(file.sheets[s]!.rows[h] ?? []));
  }

  return (
    <section className="rounded-btn border border-line-strong bg-elevated p-3" aria-label={t.importHead} data-bom-import>
      <h3 className="break-words text-sm font-medium text-ink">{t.importHead}: {file.name}</h3>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {file.sheets.length > 1 && (
          <label className="min-w-0 font-mono text-xs text-mute">{t.sheet}
            <select value={sheet} className={inputCls} onChange={(e) => pickHeader(Number(e.target.value), file.sheets[Number(e.target.value)]!.header)}>
              {file.sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
            </select>
          </label>
        )}
        <label className="min-w-0 font-mono text-xs text-mute">{t.headerRow}
          <input type="number" min={1} max={rows.length} value={header + 1} className={inputCls}
            onChange={(e) => pickHeader(sheet, Math.min(rows.length - 1, Math.max(0, (Number(e.target.value) || 1) - 1)))} />
        </label>
        {BOM_FIELDS.map((f) => (
          <label key={f} className="min-w-0 font-mono text-xs text-mute">{t.columns[f]}
            <select value={map[f] ?? -1} className={inputCls}
              onChange={(e) => setMap((m) => ({ ...m, [f]: Number(e.target.value) < 0 ? undefined : Number(e.target.value) }))}>
              <option value={-1}>{t.none}</option>
              {Array.from({ length: width }, (_, i) => <option key={i} value={i}>{columnName(i)}</option>)}
            </select>
          </label>
        ))}
      </div>
      <p className="mt-3 font-mono text-xs text-mute">{t.preview}</p>
      <div className="mt-1 overflow-x-auto">
        <table className="w-full text-left font-mono text-xs">
          <thead>
            <tr className="border-b border-line-soft text-mute">
              {(["ref", "qty", "value", "description", "mpn", "package"] as const).map((f) => <th key={f} className="py-1 pr-3 font-medium">{t.columns[f]}</th>)}
            </tr>
          </thead>
          <tbody>
            {lines.slice(0, 5).map((l, i) => (
              <tr key={i} className="border-b border-line-soft text-body">
                {[l.ref, String(l.qty), l.value, l.description, l.mpn, l.package].map((c, j) => <td key={j} className="max-w-[14rem] truncate py-1 pr-3">{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!usable && <p className="mt-2 text-sm text-err">{t.needColumn}</p>}
      {usable && lines.length === 0 && <p className="mt-2 text-sm text-err">{t.noLines}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={actionCls} disabled={!usable || lines.length === 0} onClick={() => onImport(rows, header, map)}>{t.replace(lines.length)}</button>
        <button type="button" className={actionCls} onClick={onCancel}>{t.cancel}</button>
      </div>
    </section>
  );
}
