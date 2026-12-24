"use client";

import { useEffect, useMemo, useState } from "react";
import { CAN_CONTROLLERS, canHalCode, canRegisters, canTimings, type CanControllerId, type CanTiming, type Phase } from "@testbench/bench-core";
import { CopyButton } from "@/components/CopyButton";
import { fill, type Params } from "@/components/tool/filekit";
import { useToolText } from "@/components/tool/useToolText";

const fieldCls = "mt-1.5 w-full min-w-0 rounded-btn border bg-well px-3 py-2 font-mono text-sm text-ink outline-none transition-colors focus:border-mute";
const headCls = "px-2.5 py-2 text-right font-medium first:text-left";
const cellCls = "whitespace-nowrap px-2.5 py-2 text-right first:text-left";

/** "80000000", "80M", "80 MHz", "500k", "500 kbit/s". */
function amount(s: string): number | null {
  const m = /^([\d.]+)\s*([kM]?)\s*(?:hz|bit\/s|bps|baud|bd)?$/i.exec(s.trim());
  if (!m) return null;
  const v = Number(m[1]) * (m[2]!.toLowerCase() === "k" ? 1e3 : m[2] ? 1e6 : 1);
  return v > 0 && Number.isFinite(v) ? v : null;
}
const percent = (s: string): number | null => { const v = Number(s.trim().replace("%", "")); return v > 0 && v < 100 ? v / 100 : null; };
const rateText = (r: number) => Number(r.toFixed(3)).toLocaleString("en-US", { maximumFractionDigits: 1 }).replace(/,/g, " ");

export function CanBitTimingTool() {
  const t = useToolText();
  const say = (template: string, params: Params = {}) => fill(t(template), params);
  const [id, setId] = useState<CanControllerId>("fdcan");
  const [fd, setFd] = useState(true);
  const [form, setForm] = useState({ clock: "80 MHz", rate: "500k", sp: "80", dataRate: "2M", dataSp: "80" });
  const [d, setD] = useState(form);
  const [row, setRow] = useState(0);

  useEffect(() => {
    const h = setTimeout(() => setD(form), 150);
    return () => clearTimeout(h);
  }, [form]);

  const controller = CAN_CONTROLLERS.find((c) => c.id === id)!;
  const useFd = fd && controller.data !== null;
  const clock = amount(d.clock), rate = amount(d.rate), sp = percent(d.sp), dataRate = amount(d.dataRate), dataSp = percent(d.dataSp);
  const ok = clock !== null && rate !== null && sp !== null && (!useFd || (dataRate !== null && dataSp !== null));
  const slower = ok && useFd && dataRate! < rate!;

  const options = useMemo<CanTiming[]>(
    () => (ok ? canTimings({ controller, clock: clock!, rate: rate!, samplePoint: sp!, ...(useFd ? { dataRate: dataRate!, dataSamplePoint: dataSp! } : {}) }) : []),
    [ok, controller, clock, rate, sp, useFd, dataRate, dataSp],
  );
  useEffect(() => setRow(0), [options]);
  const chosen = options[row] ?? options[0];
  const registers = chosen ? canRegisters(id, chosen) : [];
  const code = chosen ? canHalCode(id, chosen) : null;

  const field = (k: keyof typeof form, label: string, valid: boolean) => (
    <label className="min-w-0">
      <span className="font-mono text-xs text-mute">{t(label)}</span>
      <input value={form[k]} onChange={(e) => setForm((p) => ({ ...p, [k]: e.target.value }))} spellCheck={false} autoComplete="off" className={`${fieldCls} ${valid ? "border-line-strong" : "border-err"}`} />
    </label>
  );
  const error = (p: Phase) => (
    <span className={Math.abs(p.error) < 1e-9 ? "text-ok" : Math.abs(p.error) < 0.005 ? "text-warn" : "text-err"}>{Math.abs(p.error) < 1e-9 ? "0" : (p.error * 100).toFixed(3)} %</span>
  );

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="col-span-2 min-w-0 sm:col-span-3">
          <span className="font-mono text-xs text-mute">{t("Controller")}</span>
          <select value={id} onChange={(e) => setId(e.target.value as CanControllerId)} className={`${fieldCls} border-line-strong`}>
            {CAN_CONTROLLERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        {field("clock", controller.ticks === 2 ? "Crystal" : "CAN clock", clock !== null)}
        {field("rate", useFd ? "Nominal bit rate" : "Bit rate", rate !== null)}
        {field("sp", "Sample point (%)", sp !== null)}
        {useFd && field("dataRate", "Data bit rate", dataRate !== null)}
        {useFd && field("dataSp", "Data sample point (%)", dataSp !== null)}
      </div>
      <label className={`mt-3 flex items-center gap-2 text-sm ${controller.data ? "text-body" : "text-mute"}`}>
        <input type="checkbox" checked={useFd} disabled={!controller.data} onChange={(e) => setFd(e.target.checked)} />
        {t(controller.data ? "CAN FD with a faster data phase" : "This controller has no CAN FD.")}
      </label>

      <div className="mt-4">
        {slower && <p className="mb-2 text-sm text-warn">{t("The data phase must not be slower than the nominal bit rate.")}</p>}
        {!ok ? <p className="text-sm text-mute">{t("Write a rate like 500000, 500k or 2M, and a sample point between 0 and 100 %.")}</p>
          : options.length === 0 ? <p className="text-sm text-mute">{t("No setting of this controller reaches these bit rates from this clock.")}</p>
          : (
            <>
              {Math.abs(options[0]!.nominal.error) > 1e-9 || Math.abs(options[0]!.data?.error ?? 0) > 1e-9
                ? <p className="mb-2 text-sm text-warn">{t("This clock cannot be divided exactly. CAN needs an exact bit rate: change the clock.")}</p> : null}
              <div role="region" tabIndex={0} aria-label={t("Settings that fit")} className="max-h-96 overflow-auto rounded-btn border border-line-soft">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-surface">
                    <tr className="border-b border-line-soft text-xs uppercase tracking-wide text-mute">
                      <th className={headCls}>{t("Prescaler")}</th>
                      <th className={headCls}>Tq</th><th className={headCls}>Seg1</th><th className={headCls}>Seg2</th><th className={headCls}>SJW</th>
                      <th className={headCls}>{t("Sample point")}</th><th className={headCls}>{t("Error")}</th>
                      {useFd && <><th className={`${headCls} border-l border-line-soft`}>{t("Data prescaler")}</th><th className={headCls}>Tq</th><th className={headCls}>Seg1</th><th className={headCls}>Seg2</th><th className={headCls}>SJW</th><th className={headCls}>{t("Sample point")}</th><th className={headCls}>{t("Error")}</th></>}
                    </tr>
                  </thead>
                  <tbody className="font-mono text-[13px] text-body">
                    {options.map((o, i) => (
                      <tr key={i} className={`border-b border-line-soft last:border-0 ${o === chosen ? "bg-elevated" : ""}`}>
                        <td className={cellCls}>
                          <button type="button" aria-pressed={o === chosen} aria-label={say("Use setting {n}", { n: i + 1 })} onClick={() => setRow(i)} className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">{o.nominal.prescaler}</button>
                        </td>
                        <td className={cellCls}>{o.nominal.quanta}</td><td className={cellCls}>{o.nominal.seg1}</td><td className={cellCls}>{o.nominal.seg2}</td><td className={cellCls}>{o.nominal.jump}</td>
                        <td className={cellCls}>{(o.nominal.samplePoint * 100).toFixed(1)} %</td><td className={cellCls}>{error(o.nominal)}</td>
                        {o.data && <><td className={`${cellCls} border-l border-line-soft text-ink`}>{o.data.prescaler}</td><td className={cellCls}>{o.data.quanta}</td><td className={cellCls}>{o.data.seg1}</td><td className={cellCls}>{o.data.seg2}</td><td className={cellCls}>{o.data.jump}</td><td className={cellCls}>{(o.data.samplePoint * 100).toFixed(1)} %</td><td className={cellCls}>{error(o.data)}</td></>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-mute">{t("Segments count in time quanta, without the one sync quantum. Pick a row to see its registers.")}</p>
            </>
          )}
      </div>

      {chosen && (
        <div className="mt-4 space-y-3">
          <div className="grid gap-2 sm:grid-cols-3">
            {registers.map((r) => (
              <div key={r.name} className="flex items-center justify-between gap-2 rounded-btn border border-line-soft bg-elevated px-3 py-2">
                <div className="min-w-0"><div className="text-[11px] text-mute">{r.name}</div><div className="font-mono text-sm text-ink">0x{r.value.toString(16).toUpperCase().padStart(r.digits, "0")}</div></div>
                <CopyButton text={`0x${r.value.toString(16).toUpperCase().padStart(r.digits, "0")}`} />
              </div>
            ))}
          </div>
          {code && (
            <div className="rounded-btn border border-line-soft bg-well">
              <div className="flex items-center justify-between gap-2 border-b border-line-soft px-3 py-1.5"><span className="font-mono text-[11px] text-mute">STM32 HAL</span><CopyButton text={code} label={t("Copy")} /></div>
              <pre tabIndex={0} aria-label="STM32 HAL" className="overflow-x-auto p-3 font-mono text-[13px] leading-relaxed text-body">{code}</pre>
            </div>
          )}
          <p className="text-xs text-mute">
            {say("Real bit rate: {r} bit/s", { r: rateText(chosen.nominal.rate) })}{chosen.data && ` · ${say("data phase: {r} bit/s", { r: rateText(chosen.data.rate) })}`}
          </p>
        </div>
      )}
    </div>
  );
}
