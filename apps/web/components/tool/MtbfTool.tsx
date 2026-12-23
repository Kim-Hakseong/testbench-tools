"use client";

import { useMemo, useState } from "react";
// Imported by path, not through the package index: the handbook data is large
// and no other tool page should have to load it.
import { MTBF217_FAMILIES, mtbf217Family, mtbf217Part, type Mtbf217Factor } from "@testbench/bench-core/src/mtbf217";
import { ResultCard } from "@/components/tool/ResultCard";

const fieldCls =
  "mt-1 w-full min-w-0 rounded-btn border bg-well px-2.5 py-2 font-mono text-sm text-ink outline-none transition-colors focus:border-mute";
const buttonCls =
  "rounded-btn border border-line-strong px-3 py-2 text-sm text-body transition-colors hover:border-mute hover:text-ink";

const GROUPS: [string, string][] = [
  ["resistor-", "Resistors"],
  ["capacitor-", "Capacitors"],
  ["diode-", "Diodes"],
  ["transistor-", "Transistors"],
  ["ic-", "Microcircuits"],
  ["memory-", "Memories"],
  ["coil-", "Coils"],
  ["connector-", "Connectors"],
  ["relay-", "Relays"],
  ["switch-", "Switches and circuit breakers"],
  ["transformer-", "Transformers"],
  ["thyristor", "Thyristors"],
  ["opto-", "Optoelectronics"],
  ["socket-", "Sockets"],
  ["board-", "Boards and their solder joints"],
  ["joint-", "Other connections"],
  ["misc-", "Crystals, filters, fuses, lamps"],
];

const FACTOR_LABEL: Record<string, string> = {
  piQ: "Quality", piC: "Contacts", piL: "Load type", piCYC: "Cycling class", piF: "Construction and use",
  A1: "Programming cycles over life", piECC: "Error correction", piA: "Application", piK: "Mating cycles", piSR: "Series resistance",
  C1: "Die complexity", C2: "Package", piS: "Stress", die: "Die type", piMFG: "Manufacturing process", piPT: "Package type",
  LEOS: "ESD threshold", logic: "Logic chip", piU: "Use", piLC: "Lead type", alphaS: "Board material", alphaCC: "Package material",
  CR: "Equipment type (temperature cycles)",
};

const ENVIRONMENTS = Object.keys(mtbf217Family("resistor-RL")!.factors.find((f) => f.name === "piE")!.levels!);

interface Row {
  key: number;
  ref: string;
  qty: string;
  family: string;
  levels: Record<string, string>;
  values: Record<string, string>;
}

const optionsOf = (f: Mtbf217Factor) => Object.keys(f.levels ?? f.equations ?? {});

/** A plausible starting input, so that a new line shows a result instead of an error. */
function startValue(f: Mtbf217Factor): string {
  if (f.equation?.kind === "arrhenius") return "40";
  if (f.equation?.max === 1) return "0.5";
  if (f.equation?.kind === "exp-power") return "16";
  const known: Record<string, string> = { C2: "16", piL: f.equations ? "0.5" : "2", piCYC: "1", life: "10000", B1size: "65536",
    N1: "200", N2: "0", d: "200", h: "8", Trise: "10", years: "10", LBP: "100", freq: "10", volts: "12", area: "0.5", Xs: "1", chars: "4" };
  if (known[f.name]) return known[f.name];
  if (f.equation?.min) return String(f.equation.min);
  return "0.1";
}

/** Unknown or commercial screening is the honest default; the handbook lists it last. */
function startLevel(f: Mtbf217Factor): string {
  const o = optionsOf(f);
  const known: Record<string, string> = { piLC: "Gull wing", alphaS: "FR-4 multilayer board", CR: "Industrial", piMFG: "Non-QML or non-QPL" };
  return known[f.name] ?? (f.name === "piQ" ? o[o.length - 1] : o[0]);
}

function newRow(key: number, family: string, ref: string, qty = "1"): Row {
  const row: Row = { key, ref, qty, family, levels: {}, values: {} };
  for (const f of mtbf217Family(family)!.factors) {
    if (f.name === "piE") continue;
    if (optionsOf(f).length) row.levels[f.name] = startLevel(f);
    if (f.input) row.values[f.name] = startValue(f);
  }
  return row;
}

const START = [
  newRow(1, "ic-mos-microprocessor", "U1"),
  newRow(2, "capacitor-CDR", "C1-C20", "20"),
  newRow(3, "resistor-RM", "R1-R30", "30"),
  newRow(4, "connector-rectangular", "J1"),
  newRow(5, "board-smt", "PCB1"),
];

const fmt = (v: number) => (v === 0 ? "0" : v >= 1e-3 && v < 1e7 ? String(Number(v.toPrecision(4))) : v.toExponential(3));
const hours = (v: number) => Math.round(v).toLocaleString("en-US");
const csvCell = (s: string) => {
  // A leading = + - @ would run as a formula when the file is opened in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
};

export function MtbfTool() {
  const [env, setEnv] = useState(ENVIRONMENTS[1]);
  const [rows, setRows] = useState(START);
  const [nextKey, setNextKey] = useState(START.length + 1);

  const results = useMemo(
    () =>
      rows.map((r) => {
        const values = Object.fromEntries(
          Object.entries(r.values).map(([k, v]) => [k, v.trim() === "" ? NaN : Number(v)]),
        );
        const part = mtbf217Part({ family: r.family, levels: { ...r.levels, piE: env }, values });
        const qty = /^\d+$/.test(r.qty.trim()) ? Number(r.qty) : 0;
        if (part.ok && qty < 1) return { ok: false as const, error: "Quantity must be a whole number of at least 1" };
        return part.ok ? { ...part, qty, total: part.fpmh * qty } : part;
      }),
    [rows, env],
  );

  const bad = results.filter((r) => !r.ok).length;
  const total = results.reduce((s, r) => s + (r.ok ? r.total : 0), 0);
  const mtbf = total > 0 ? 1e6 / total : null;

  const edit = (key: number, change: (r: Row) => Row) => setRows((p) => p.map((r) => (r.key === key ? change(r) : r)));

  function add() {
    setRows((p) => [...p, newRow(nextKey, "resistor-RM", `X${nextKey}`)]);
    setNextKey((k) => k + 1);
  }

  function downloadCsv() {
    const lines = [["Reference", "Quantity", "Part family", "Source", "Inputs", "Factors", "Each (FPMH)", "Line (FPMH)"].map(csvCell).join(",")];
    rows.forEach((r, i) => {
      const res = results[i];
      if (!res.ok) return;
      const f = mtbf217Family(r.family)!;
      const inputs = [...Object.entries(r.levels), ...Object.entries(r.values)].map(([k, v]) => `${k}: ${v}`).join("; ");
      lines.push([
        csvCell(r.ref), String(res.qty), csvCell(f.name), csvCell(f.source), csvCell(inputs),
        csvCell(res.factors.map((x) => `${x.name}=${fmt(x.value)}`).join(" ")), String(res.fpmh), String(res.total),
      ].join(","));
    });
    lines.push([csvCell("TOTAL"), "", csvCell(`Environment: ${env}`), csvCell(`MTBF ${mtbf ? hours(mtbf) : "-"} h`), "", "", "", String(total)].join(","));
    const url = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "mtbf-prediction.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4 rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="mtbf-env" className="font-mono text-xs text-mute">Environment (applies to every part)</label>
          <select id="mtbf-env" value={env} onChange={(e) => setEnv(e.target.value)} className={`${fieldCls} border-line-strong`}>
            {ENVIRONMENTS.map((e) => <option key={e}>{e}</option>)}
          </select>
          <p className="mt-3 text-xs text-mute">
            MIL-HDBK-217F Notice 2 part stress method. A sample board is loaded; replace it with your own parts.
          </p>
        </div>
        <div className="space-y-2.5" aria-live="polite">
          {bad > 0 ? (
            <p className="rounded-btn border border-err/40 px-3 py-2 text-sm text-err">
              {bad === 1 ? "1 line needs" : `${bad} lines need`} fixing before a total can be given.
            </p>
          ) : mtbf === null ? (
            <p className="rounded-btn border border-line-strong px-3 py-2 text-sm text-mute">Add a part to get an MTBF.</p>
          ) : (
            <>
              <ResultCard label="MTBF" value={`${hours(mtbf)} h`} size="lg" />
              <ResultCard label="Failure rate" value={`${fmt(total)} FPMH = ${fmt(total * 1000)} FIT`} />
              <ResultCard label="MTBF in years of continuous operation" value={fmt(mtbf / 8760)} />
            </>
          )}
        </div>
      </div>

      <ul className="space-y-3">
        {rows.map((r, i) => {
          const res = results[i];
          const f = mtbf217Family(r.family)!;
          const id = (s: string) => `mtbf-${r.key}-${s}`;
          return (
            <li key={r.key} className="rounded-btn border border-line-soft bg-elevated p-3">
              <div className="grid grid-cols-[1fr_5rem] gap-3 sm:grid-cols-[8rem_5rem_1fr_auto]">
                <div>
                  <label htmlFor={id("ref")} className="font-mono text-xs text-mute">Reference</label>
                  <input id={id("ref")} value={r.ref} spellCheck={false} className={`${fieldCls} border-line-strong`}
                    onChange={(e) => edit(r.key, (p) => ({ ...p, ref: e.target.value }))} />
                </div>
                <div>
                  <label htmlFor={id("qty")} className="font-mono text-xs text-mute">Quantity</label>
                  <input id={id("qty")} value={r.qty} inputMode="numeric" className={`${fieldCls} border-line-strong`}
                    onChange={(e) => edit(r.key, (p) => ({ ...p, qty: e.target.value }))} />
                </div>
                <div className="col-span-2 min-w-0 sm:col-span-1">
                  <label htmlFor={id("fam")} className="font-mono text-xs text-mute">Part family</label>
                  <select id={id("fam")} value={r.family} className={`${fieldCls} border-line-strong`}
                    onChange={(e) => edit(r.key, (p) => newRow(p.key, e.target.value, p.ref, p.qty))}>
                    {GROUPS.map(([prefix, label]) => (
                      <optgroup key={prefix} label={label}>
                        {MTBF217_FAMILIES.filter((x) => x.id.startsWith(prefix)).map((x) => (
                          <option key={x.id} value={x.id}>{x.name}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <button type="button" aria-label={`Remove ${r.ref}`} className={`${buttonCls} col-span-2 self-end sm:col-span-1`}
                  onClick={() => setRows((p) => p.filter((x) => x.key !== r.key))}>
                  Remove
                </button>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                {f.factors.filter((x) => x.name !== "piE").flatMap((x) => {
                  const cells = [];
                  const label = FACTOR_LABEL[x.name] ?? x.name;
                  if (optionsOf(x).length > 1) {
                    cells.push(
                      <div key={`${x.name}-l`} className="min-w-0">
                        <label htmlFor={id(`${x.name}-l`)} className="font-mono text-xs text-mute">{label} ({x.name})</label>
                        <select id={id(`${x.name}-l`)} value={r.levels[x.name]} className={`${fieldCls} border-line-strong`}
                          onChange={(e) => edit(r.key, (p) => ({ ...p, levels: { ...p.levels, [x.name]: e.target.value } }))}>
                          {optionsOf(x).map((o) => <option key={o}>{o}</option>)}
                        </select>
                      </div>,
                    );
                  }
                  if (x.input) {
                    const invalid = !res.ok && res.error.startsWith(`${x.name} (`);
                    cells.push(
                      <div key={`${x.name}-v`} className="flex min-w-0 flex-col justify-end">
                        <label htmlFor={id(`${x.name}-v`)} className="font-mono text-xs text-mute">
                          {x.input[0].toUpperCase() + x.input.slice(1)} ({x.name})
                        </label>
                        <input id={id(`${x.name}-v`)} value={r.values[x.name]} inputMode="decimal" spellCheck={false} aria-invalid={invalid}
                          className={`${fieldCls} ${invalid ? "border-err" : "border-line-strong"}`}
                          onChange={(e) => edit(r.key, (p) => ({ ...p, values: { ...p.values, [x.name]: e.target.value } }))} />
                      </div>,
                    );
                  }
                  return cells;
                })}
              </div>

              {res.ok ? (
                <div className="mt-3 font-mono text-xs text-mute">
                  <p>
                    <span className="text-ink">{fmt(res.total)} FPMH</span>
                    {bad === 0 && total > 0 && ` · ${((res.total / total) * 100).toFixed(1)}% of total`}
                    {` · ${fmt(res.fpmh)} each`}
                  </p>
                  <p className="mt-1 break-words">
                    base {f.base} · {res.factors.map((x) => `${x.name} ${fmt(x.value)}`).join(" · ")}
                  </p>
                  <p className="mt-1 break-words">{f.source}</p>
                </div>
              ) : (
                <p className="mt-3 text-sm text-err">{res.error}</p>
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonCls} onClick={add}>Add part</button>
        <button type="button" className={`${buttonCls} disabled:opacity-40`} disabled={bad > 0 || mtbf === null} onClick={downloadCsv}>
          Download CSV
        </button>
      </div>
    </div>
  );
}
