"use client";

import { useEffect, useMemo, useState } from "react";
import {
  adcBand,
  adcLsb,
  adcQuantise,
  adcRaw,
  enobFromSinad,
  idealSnr,
  parseAdcCode,
  type AdcCoding,
  type AdcSetup,
} from "@testbench/bench-core";
import { fill } from "@/components/tool/filekit";
import { ResultCard } from "@/components/tool/ResultCard";
import { useToolText } from "@/components/tool/useToolText";

function num(s: string): number | null {
  const v = Number(s.trim().replace(/−/g, "-"));
  return s.trim() === "" || !Number.isFinite(v) ? null : v;
}

const labelCls = "text-xs font-medium uppercase tracking-wide text-mute";
const fieldCls =
  "mt-1.5 w-full rounded-btn border bg-well px-3 py-2 font-mono text-sm text-ink outline-none transition-colors focus:border-mute";
const border = (ok: boolean) => (ok ? "border-line-strong" : "border-err");
const BITS = [8, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 32];

/** A step size in the unit that leaves digits before the point: 0.805861 mV, 196.695 nV. */
function small(volts: number): string {
  const a = Math.abs(volts);
  const [k, unit] = a === 0 || a >= 1 ? [1, "V"] : a >= 1e-4 ? [1e3, "mV"] : a >= 1e-7 ? [1e6, "µV"] : [1e9, "nV"];
  return `${(volts * k).toFixed(6)} ${unit}`;
}

/** `topIsVref` false: opens with Vref / 2^N, the form textbooks in Japan use. */
export function AdcTool({ topIsVref: first = true }: { topIsVref?: boolean }) {
  const t = useToolText();
  const [direction, setDirection] = useState<"toV" | "toCount">("toV");
  const [bits, setBits] = useState(12);
  const [coding, setCoding] = useState<AdcCoding>("unipolar");
  const [topIsVref, setTopIsVref] = useState(first);
  const [quantiser, setQuantiser] = useState<"round" | "floor">("round");
  const [text, setText] = useState({ vref: "3.3", count: "2048", volt: "1.65", r1: "", r2: "", gain: "1", sinad: "" });
  const [d, setD] = useState(text);

  useEffect(() => {
    const h = setTimeout(() => setD(text), 150);
    return () => clearTimeout(h);
  }, [text]);
  const set = (key: keyof typeof text) => (e: React.ChangeEvent<HTMLInputElement>) => setText((old) => ({ ...old, [key]: e.target.value }));

  const vref = num(d.vref), volt = num(d.volt), gain = num(d.gain), r1 = num(d.r1), r2 = num(d.r2), sinad = num(d.sinad);
  const vrefOk = vref !== null && vref > 0, gainOk = gain !== null && gain !== 0;
  // Both resistors, or neither: then there is no divider.
  const noDivider = d.r1.trim() === "" && d.r2.trim() === "";
  const r1Ok = noDivider || (r1 !== null && r1 >= 0), r2Ok = noDivider || (r2 !== null && r2 > 0);
  const setup = useMemo<AdcSetup>(() => ({ bits, vref: vrefOk ? vref : 1, coding, topIsVref, quantiser }), [bits, vref, vrefOk, coding, topIsVref, quantiser]);
  const code = useMemo(() => parseAdcCode(d.count, setup), [d.count, setup]);
  /** Volts before the divider for one volt at the converter. */
  const outside = gainOk && r1Ok && r2Ok ? (noDivider ? 1 : (r1! + r2!) / r2!) / gain : null;

  const result = useMemo(() => {
    if (!vrefOk || outside === null) return null;
    if (direction === "toV") return code.ok ? { step: code.step, clipped: false } : null;
    return volt === null ? null : adcQuantise(volt / outside, setup);
  }, [vrefOk, outside, direction, code, volt, setup]);

  const lsb = adcLsb(setup);
  // Enough decimals to tell neighbouring codes apart.
  const places = Math.min(12, Math.max(6, Math.ceil(-Math.log10(lsb * Math.abs(outside ?? 1))) + 2));
  const volts = (v: number) => `${(v === 0 ? 0 : v).toFixed(places)} V`;
  const raw = result ? adcRaw(result.step, setup) : 0;
  const hex = "0x" + raw.toString(16).toUpperCase().padStart(direction === "toV" || coding === "twos" ? Math.ceil(bits / 4) : 1, "0");
  const band = result && outside !== null ? adcBand(result.step, setup).map((v) => v * outside).sort((a, b) => a - b) : null;
  const top = coding === "unipolar" ? "2^N" : "2^(N−1)";

  const field = (id: string, label: string, key: keyof typeof text, ok: boolean, wide = false) => (
    <div className={wide ? "col-span-2" : ""}>
      <label htmlFor={id} className={labelCls}>{t(label)}</label>
      <input id={id} value={text[key]} onChange={set(key)} spellCheck={false} aria-invalid={!ok} className={`${fieldCls} ${border(ok)}`} />
    </div>
  );

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div className="flex rounded-btn border border-line-strong p-0.5" role="tablist" aria-label={t("Direction")}>
        {([["toV", "Count → Voltage"], ["toCount", "Voltage → Count"]] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={direction === key} onClick={() => setDirection(key)}
            className={`flex-1 rounded-[6px] px-3 py-1.5 text-sm transition-colors ${direction === key ? "bg-elevated text-ink" : "text-mute hover:text-body"}`}>
            {t(label)}
          </button>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="grid min-w-0 grid-cols-2 content-start gap-3">
          <div>
            <label htmlFor="adc-bits" className={labelCls}>{t("Resolution")}</label>
            <select id="adc-bits" value={bits} onChange={(e) => setBits(Number(e.target.value))} className={`${fieldCls} border-line-strong`}>
              {BITS.map((b) => (
                <option key={b} value={b}>{b}-bit (0…{Math.pow(2, b) - 1})</option>
              ))}
            </select>
          </div>
          {field("adc-vref", "Vref (V)", "vref", vrefOk)}
          <div className="col-span-2">
            <label htmlFor="adc-coding" className={labelCls}>{t("Input range and output code")}</label>
            <select id="adc-coding" value={coding} onChange={(e) => setCoding(e.target.value as AdcCoding)} className={`${fieldCls} border-line-strong`}>
              <option value="unipolar">{t("0 … Vref, straight binary")}</option>
              <option value="twos">{t("−Vref … +Vref, two's complement")}</option>
              <option value="offset">{t("−Vref … +Vref, offset binary")}</option>
            </select>
          </div>
          {direction === "toV" ? (
            <div className="col-span-2">
              <label htmlFor="adc-count" className={labelCls}>{t("ADC count")}</label>
              <input id="adc-count" value={text.count} onChange={set("count")} spellCheck={false} aria-invalid={!code.ok} className={`${fieldCls} ${border(code.ok)}`} />
              {!code.ok && (
                <p className="mt-1.5 font-mono text-xs text-err" role="alert">
                  {code.min < 0
                    ? t("Count must be an integer in {min}…{max}, or the bits in hex.").replace("{min}", String(code.min)).replace("{max}", String(code.max))
                    : t("Count must be an integer in 0…{max}.").replace("{max}", String(code.max))}
                </p>
              )}
            </div>
          ) : (
            field("adc-volt", "Voltage (V)", "volt", volt !== null, true)
          )}
          <div className={direction === "toV" ? "col-span-2" : ""}>
            <label htmlFor="adc-lsb" className={labelCls}>{t("LSB size")}</label>
            <select id="adc-lsb" value={topIsVref ? "top" : "steps"} onChange={(e) => setTopIsVref(e.target.value === "top")} className={`${fieldCls} border-line-strong`}>
              <option value="top">Vref / ({top} − 1)</option>
              <option value="steps">Vref / {top}</option>
            </select>
          </div>
          {direction === "toCount" && (
            <div>
              <label htmlFor="adc-quant" className={labelCls}>{t("Rounding")}</label>
              <select id="adc-quant" value={quantiser} onChange={(e) => setQuantiser(e.target.value as typeof quantiser)} className={`${fieldCls} border-line-strong`}>
                <option value="round">{t("to the nearest code")}</option>
                <option value="floor">{t("down")}</option>
              </select>
            </div>
          )}
          <details className="col-span-2">
            <summary className="cursor-pointer text-sm text-body">{t("Voltage divider or amplifier before the ADC")}</summary>
            <div className="mt-2 grid grid-cols-3 gap-3">
              {field("adc-r1", "R1, to the input (Ω)", "r1", r1Ok)}
              {field("adc-r2", "R2, to ground (Ω)", "r2", r2Ok)}
              {field("adc-gain", "Gain", "gain", gainOk)}
            </div>
          </details>
          <details className="col-span-2">
            <summary className="cursor-pointer text-sm text-body">{t("Effective number of bits (ENOB)")}</summary>
            <div className="mt-2 grid grid-cols-2 items-end gap-3">
              {field("adc-sinad", "Measured SINAD (dB)", "sinad", d.sinad.trim() === "" || sinad !== null)}
              <p className="pb-2 font-mono text-sm text-ink" role="status">{sinad === null ? "" : `ENOB = ${enobFromSinad(sinad).toFixed(2)}`}</p>
            </div>
          </details>
        </div>

        <div className="min-w-0 space-y-2.5">
          {result === null || outside === null || !band ? (
            <p className="text-sm text-mute">{t("Fix the highlighted inputs to see results.")}</p>
          ) : (
            <>
              {direction === "toV" ? (
                <>
                  <ResultCard label={t(outside === 1 ? "Voltage" : "Voltage before the divider or amplifier")} value={volts(result.step * lsb * outside)} size="lg" />
                  {outside !== 1 && <ResultCard label={t("Voltage at the ADC pin")} value={volts(result.step * lsb)} />}
                  <ResultCard label={t("LSB size")} value={small(lsb * Math.abs(outside))} />
                  <ResultCard label={t("Ratio")} value={`${((result.step * lsb * 100) / setup.vref).toFixed(4)} %`} />
                  <ResultCard label={t("Code (hex)")} value={hex} />
                  {coding === "twos" && <ResultCard label={t("Signed value")} value={String(result.step)} />}
                </>
              ) : (
                <>
                  <ResultCard label={t(quantiser === "round" ? "Nearest code" : "Code")} value={String(coding === "twos" ? result.step : raw)} size="lg" />
                  <ResultCard label={t("Code (hex)")} value={hex} />
                  <ResultCard label={t("LSB size")} value={small(lsb * Math.abs(outside))} />
                </>
              )}
              <ResultCard label={t("Input voltages that give this code")} value={`${volts(band[0]!)} … ${volts(band[1]!)}`} />
              <ResultCard label={t("Best possible SNR (full-scale sine)")} value={`${idealSnr(bits).toFixed(2)} dB`} />
              {result.clipped && (
                <p className="text-xs text-err" role="status">{fill(t("This voltage is outside the input range. The converter stays at code {code}."), { code: String(coding === "twos" ? result.step : raw) })}</p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
