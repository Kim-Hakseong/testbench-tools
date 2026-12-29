"use client";

// One line of the MTBF parts list, and the import panel of a BOM file.

import { memo, useState } from "react";
import {
  MTBF217_COUNT_TYPES, MTBF217_FAMILIES, MTBF_METHODS, MTBF_WHY, QTY_ERROR,
  asCount, asStress, bomLines, formatRate, guessBomMapping, mtbf217CountType, mtbf217Family, mtbfPartName, mtbfSource, BOM_FIELDS,
  type BomMapping, type Mtbf217Factor, type MtbfLang, type MtbfLine, type MtbfLineResult, type MtbfMethod,
} from "@testbench/bench-core/src/mtbf217";
import { MTBF_TEXT } from "./mtbfText";

export const fieldCls =
  "mt-1 w-full min-w-0 rounded-btn border bg-well px-2.5 py-2 font-mono text-sm text-ink outline-none transition-colors focus:border-mute";
export const buttonCls =
  "rounded-btn border border-line-strong px-3 py-2 text-sm text-body transition-colors hover:border-mute hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";

const FAMILY_GROUPS = ["resistor-", "capacitor-", "diode-", "transistor-", "ic-", "memory-", "coil-", "connector-", "relay-", "switch-", "transformer-", "thyristor", "opto-", "socket-", "board-", "joint-", "misc-"];

const COUNT_GROUPS: [string, RegExp][] = [
  ["ic-", /^ic-/], ["mem-", /^mem-/], ["diode-", /^diode-/], ["transistor", /^(thyristor|bjt|fet|ujt|rf-)/], ["opto", /^(opto|laser)-/],
  ["res-", /^res-/], ["cap-", /^cap-/], ["inductive", /^(xfmr|coil)-/], ["rotating", /^(motor|synchro|resolver|etm|meter)/], ["relay-", /^relay-/],
  ["switch-", /^(switch-|breaker)/], ["conn-", /^(conn|socket)-/], ["board", /^(board|joint)-/], ["misc", /^(crystal|lamp|filter|fuse)/],
];

const FACTOR_LABEL: Record<string, string> = {
  piQ: "Quality", piC: "Contacts", piL: "Load type", piCYC: "Cycling class", piF: "Construction and use",
  A1: "Programming cycles over life", piECC: "Error correction", piA: "Application", piK: "Mating cycles", piSR: "Series resistance",
  C1: "Die complexity", C2: "Package", piS: "Stress", die: "Die type", piMFG: "Manufacturing process", piPT: "Package type",
  LEOS: "ESD threshold", logic: "Logic chip", piU: "Use", piLC: "Lead type", alphaS: "Board material", alphaCC: "Package material",
  CR: "Equipment type (temperature cycles)",
};

const optionsOf = (f: Mtbf217Factor) => Object.keys(f.levels ?? f.equations ?? {});

export interface Row {
  key: number;
  line: MtbfLine;
}

interface LineProps {
  row: Row;
  result: MtbfLineResult;
  total: number | null;
  open: boolean;
  lang: MtbfLang;
  onChange: (key: number, change: (line: MtbfLine) => MtbfLine) => void;
  onRemove: (key: number) => void;
  onOpen: (key: number) => void;
}

function TypeSelect({ id, value, placeholder, lang, onPick }: { id: string; value: string; placeholder?: string; lang: MtbfLang; onPick: (type: string) => void }) {
  const t = MTBF_TEXT[lang];
  return (
    <select id={id} value={value} className={`${fieldCls} border-line-strong`} onChange={(e) => onPick(e.target.value)}>
      {placeholder && <option value="">{placeholder}</option>}
      {COUNT_GROUPS.map(([label, match]) => (
        <optgroup key={label} label={t.groups[label]}>
          {MTBF217_COUNT_TYPES.filter((x) => match.test(x.id)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

function StressFields({ rowKey, line, result, lang, onChange }: Pick<LineProps, "result" | "lang" | "onChange"> & { rowKey: number; line: MtbfLine }) {
  const t = MTBF_TEXT[lang];
  const f = mtbf217Family(line.family)!;
  const id = (s: string) => `mtbf-${rowKey}-${s}`;
  return (
    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
      {f.factors.filter((x) => x.name !== "piE").flatMap((x) => {
        const cells = [];
        const english = FACTOR_LABEL[x.name] ?? x.name;
        const label = t.labels[english] ?? english;
        if (optionsOf(x).length > 1) {
          cells.push(
            <div key={`${x.name}-l`} className="min-w-0">
              <label htmlFor={id(`${x.name}-l`)} className="font-mono text-xs text-mute">{label} ({x.name})</label>
              <select id={id(`${x.name}-l`)} value={line.levels[x.name]} className={`${fieldCls} border-line-strong`}
                onChange={(e) => onChange(rowKey, (p) => ({ ...p, levels: { ...p.levels, [x.name]: e.target.value } }))}>
                {optionsOf(x).map((o) => <option key={o}>{o}</option>)}
              </select>
            </div>,
          );
        }
        if (x.input) {
          const invalid = result.state === "error" && result.error.startsWith(`${x.name} (`);
          cells.push(
            <div key={`${x.name}-v`} className="flex min-w-0 flex-col justify-end">
              <label htmlFor={id(`${x.name}-v`)} className="font-mono text-xs text-mute">
                {x.input[0]!.toUpperCase() + x.input.slice(1)} ({x.name})
              </label>
              <input id={id(`${x.name}-v`)} value={line.values[x.name] ?? ""} inputMode="decimal" spellCheck={false} aria-invalid={invalid}
                className={`${fieldCls} ${invalid ? "border-err" : "border-line-strong"}`}
                onChange={(e) => onChange(rowKey, (p) => ({ ...p, values: { ...p.values, [x.name]: e.target.value } }))} />
            </div>,
          );
        }
        return cells;
      })}
    </div>
  );
}

export const MtbfLineCard = memo(function MtbfLineCard({ row, result, total, open, lang, onChange, onRemove, onOpen }: LineProps) {
  const t = MTBF_TEXT[lang];
  const { key, line } = row;
  const id = (s: string) => `mtbf-${key}-${s}`;
  const text = [line.description, line.value, line.mpn, line.package].filter(Boolean).join(" · ");
  const out = line.method === "unclassified" || line.method === "excluded";

  function setMethod(method: MtbfMethod) {
    onChange(key, (p) => {
      // A line without a type starts as a chip resistor, and says that nobody has checked it.
      const family = p.family || mtbf217CountType(p.type)?.stress;
      if (method === "stress") return { ...asStress(p, family || "resistor-RM"), estimated: family ? p.estimated : true };
      if (method === "count") return mtbf217CountType(p.type) ? asCount(p, p.type) : { ...asCount(p, "res-rm"), estimated: true };
      return { ...p, method, why: "", estimated: false };
    });
  }

  return (
    <li className={`rounded-btn border bg-elevated p-3 ${line.method === "unclassified" || result.state === "error" ? "border-err/40" : "border-line-soft"}`} data-method={line.method}>
      <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_9rem_auto_auto]">
        <div className="min-w-0">
          <label htmlFor={id("ref")} className="font-mono text-xs text-mute">{t.reference}</label>
          <input id={id("ref")} value={line.ref} spellCheck={false} className={`${fieldCls} border-line-strong`}
            onChange={(e) => onChange(key, (p) => ({ ...p, ref: e.target.value }))} />
        </div>
        <div>
          <label htmlFor={id("qty")} className="font-mono text-xs text-mute">{t.quantity}</label>
          <input id={id("qty")} value={line.qty} inputMode="numeric" className={`${fieldCls} border-line-strong`}
            onChange={(e) => onChange(key, (p) => ({ ...p, qty: e.target.value }))} />
        </div>
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <label htmlFor={id("method")} className="font-mono text-xs text-mute">{t.method}</label>
          <select id={id("method")} value={line.method} className={`${fieldCls} border-line-strong`} onChange={(e) => setMethod(e.target.value as MtbfMethod)}>
            {MTBF_METHODS.map((m) => <option key={m} value={m}>{t.methods[m]}</option>)}
          </select>
        </div>
        <button type="button" aria-expanded={open} className={`${buttonCls} self-end`} onClick={() => onOpen(key)}>{open ? t.hide : t.details}</button>
        <button type="button" aria-label={`${t.remove} ${line.ref}`} className={`${buttonCls} self-end`} onClick={() => onRemove(key)}>{t.remove}</button>
      </div>

      <p className="mt-2 break-words text-sm text-body">
        {!out && mtbfPartName(line)}
        {line.estimated && <span className="ml-2 rounded-full border border-line-strong px-2 py-0.5 font-mono text-[10px] uppercase text-mute">{t.estimated}</span>}
      </p>
      {text && <p className="mt-1 break-words font-mono text-xs text-mute">{text}</p>}

      {line.method === "unclassified" && (
        <div className="mt-2">
          <p className="text-sm text-err">{MTBF_WHY[lang][line.why]}. {t.notCounted}</p>
          <label htmlFor={id("pick")} className="sr-only">{t.partType}</label>
          <div className="mt-1 flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-60">
              <TypeSelect id={id("pick")} value="" placeholder={t.choose} lang={lang} onPick={(type) => type && onChange(key, (p) => asCount(p, type))} />
            </div>
            <button type="button" className={buttonCls} onClick={() => setMethod("excluded")}>{t.exclude}</button>
          </div>
        </div>
      )}
      {line.method === "excluded" && <p className="mt-2 text-sm text-mute">{line.why ? `${MTBF_WHY[lang][line.why]}. ` : ""}{t.notCounted}</p>}

      {result.state === "counted" && (
        <div className="mt-2 font-mono text-xs text-mute">
          <p>
            <span className="text-ink">{formatRate(result.total)} FPMH</span>
            {total !== null && total > 0 && ` · ${((result.total / total) * 100).toFixed(1)}% ${t.ofTotal}`}
            {` · ${formatRate(result.each)} ${t.each}`}
          </p>
          <p className="mt-1 break-words">
            {line.method === "stress" && `base ${mtbf217Family(line.family)!.base} · `}
            {result.factors.map((x) => `${x.name} ${formatRate(x.value)}`).join(" · ")}
          </p>
          {mtbfSource(line) && <p className="mt-1 break-words">{mtbfSource(line)}</p>}
        </div>
      )}
      {result.state === "error" && (
        <p className="mt-2 text-sm text-err">{result.error === QTY_ERROR ? t.qtyError : result.error.startsWith("Failure rate in FIT") ? t.fitError : result.error}</p>
      )}

      {line.estimated && (
        <div className="mt-2">
          <button type="button" className={buttonCls} onClick={() => onChange(key, (p) => ({ ...p, estimated: false }))}>{t.confirm}</button>
        </div>
      )}

      {open && line.method === "count" && (
        <>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor={id("type")} className="font-mono text-xs text-mute">{t.partType}</label>
              <TypeSelect id={id("type")} value={line.type} lang={lang} onPick={(type) => onChange(key, (p) => ({ ...asCount(p, type), estimated: false }))} />
            </div>
            <div className="min-w-0">
              <label htmlFor={id("quality")} className="font-mono text-xs text-mute">{t.quality} (πQ)</label>
              <select id={id("quality")} value={line.quality} className={`${fieldCls} border-line-strong`}
                onChange={(e) => onChange(key, (p) => ({ ...p, quality: e.target.value }))}>
                {mtbf217CountType(line.type)?.qualities.map((q) => <option key={q}>{q}</option>)}
              </select>
            </div>
          </div>
          {mtbf217CountType(line.type)?.stress && (
            <button type="button" className={`${buttonCls} mt-3`} onClick={() => onChange(key, (p) => ({ ...asStress(p, mtbf217CountType(p.type)!.stress), estimated: false }))}>
              {t.toStress}
            </button>
          )}
        </>
      )}

      {open && line.method === "stress" && (
        <>
          <div className="mt-3 min-w-0">
            <label htmlFor={id("fam")} className="font-mono text-xs text-mute">{t.family}</label>
            <select id={id("fam")} value={line.family} className={`${fieldCls} border-line-strong`}
              onChange={(e) => onChange(key, (p) => ({ ...asStress(p, e.target.value), estimated: false }))}>
              {FAMILY_GROUPS.map((prefix) => (
                <optgroup key={prefix} label={t.groups[prefix]}>
                  {MTBF217_FAMILIES.filter((x) => x.id.startsWith(prefix)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <StressFields rowKey={key} line={line} result={result} lang={lang} onChange={onChange} />
        </>
      )}

      {open && line.method === "given" && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
          <div>
            <label htmlFor={id("fit")} className="font-mono text-xs text-mute">{t.fit}</label>
            <input id={id("fit")} value={line.fit} inputMode="decimal" className={`${fieldCls} border-line-strong`}
              onChange={(e) => onChange(key, (p) => ({ ...p, fit: e.target.value }))} />
          </div>
          <div className="min-w-0">
            <label htmlFor={id("source")} className="font-mono text-xs text-mute">{t.source}</label>
            <input id={id("source")} value={line.source} className={`${fieldCls} border-line-strong`}
              onChange={(e) => onChange(key, (p) => ({ ...p, source: e.target.value }))} />
          </div>
        </div>
      )}
    </li>
  );
});

export interface BomFile {
  name: string;
  sheets: { name: string; rows: string[][]; header: number }[];
}

/** Column mapping of a file that has been read, with a look at its first lines. */
export function BomImport({ file, lang, onImport, onCancel }: {
  file: BomFile;
  lang: MtbfLang;
  onImport: (rows: string[][], header: number, map: BomMapping) => void;
  onCancel: () => void;
}) {
  const t = MTBF_TEXT[lang];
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
            <select value={sheet} className={`${fieldCls} border-line-strong`} onChange={(e) => pickHeader(Number(e.target.value), file.sheets[Number(e.target.value)]!.header)}>
              {file.sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
            </select>
          </label>
        )}
        <label className="min-w-0 font-mono text-xs text-mute">{t.headerRow}
          <input type="number" min={1} max={rows.length} value={header + 1} className={`${fieldCls} border-line-strong`}
            onChange={(e) => pickHeader(sheet, Math.min(rows.length - 1, Math.max(0, (Number(e.target.value) || 1) - 1)))} />
        </label>
        {BOM_FIELDS.map((f) => (
          <label key={f} className="min-w-0 font-mono text-xs text-mute">{t.columns[f]}
            <select value={map[f] ?? -1} className={`${fieldCls} border-line-strong`}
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
        <button type="button" className={buttonCls} disabled={!usable || lines.length === 0} onClick={() => onImport(rows, header, map)}>{t.replace(lines.length)}</button>
        <button type="button" className={buttonCls} onClick={onCancel}>{t.cancel}</button>
      </div>
    </section>
  );
}
