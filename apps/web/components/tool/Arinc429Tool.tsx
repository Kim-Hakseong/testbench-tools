"use client";

import { useEffect, useMemo, useState } from "react";
import {
  bcdValue,
  bnrValue,
  decodeArinc429,
  parseArinc429List,
  ssmMeaning,
  type Arinc429ByteOrder,
  type Arinc429Format,
  type Arinc429Word,
  type LabelBitOrder,
} from "@testbench/bench-core";
import { buttonCls, fill, saveBlob } from "@/components/tool/filekit";
import { ResultCard } from "@/components/tool/ResultCard";
import { useToolText } from "@/components/tool/useToolText";

const labelCls = "text-xs font-medium uppercase tracking-wide text-mute";
const fieldCls =
  "mt-1.5 w-full rounded-btn border bg-well px-3 py-2 font-mono text-sm text-ink outline-none transition-colors focus:border-mute";
const border = (ok: boolean) => (ok ? "border-line-strong" : "border-err");

const FORMATS: { id: Arinc429Format | "none"; label: string }[] = [
  { id: "none", label: "Not specified" },
  { id: "bnr", label: "BNR" },
  { id: "bcd", label: "BCD" },
  { id: "discrete", label: "Discrete" },
];

const ORDERS: { id: LabelBitOrder; label: string }[] = [
  { id: "bit1-msb", label: "MSB at bit 1" },
  { id: "bit8-msb", label: "MSB at bit 8" },
];
const PAGE = 200;

/** Split the 32 bits into the fields, bit 32 first, for the strip below. */
function fieldSpans(bits: string) {
  return [
    { name: "P", cls: "text-err", text: bits.slice(0, 1) },
    { name: "SSM", cls: "text-ok", text: bits.slice(1, 3) },
    { name: "Data 29-11", cls: "text-ink", text: bits.slice(3, 22) },
    { name: "SDI", cls: "text-mute", text: bits.slice(22, 24) },
    { name: "Label 8-1", cls: "text-body", text: bits.slice(24, 32) },
  ];
}
const number = (v: number) => String(Number(v.toPrecision(9)));
const field = (s: string) => { const v = Number(s.trim()); return s.trim() !== "" && Number.isFinite(v) && v !== 0 ? v : null; };

export function Arinc429Tool() {
  const t = useToolText();
  const [text, setText] = useState("0xE00640A1");
  const [format, setFormat] = useState<Arinc429Format | "none">("none");
  const [order, setOrder] = useState<LabelBitOrder>("bit1-msb");
  const [byteOrder, setByteOrder] = useState<Arinc429ByteOrder>("bit32-first");
  const [scaleText, setScaleText] = useState("512");
  const [significant, setSignificant] = useState(18);
  const [stepText, setStepText] = useState("1");
  const [debounced, setDebounced] = useState(text);
  const [selected, setSelected] = useState(0);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    const h = setTimeout(() => { setDebounced(text); setSelected(0); setShown(PAGE); }, 150);
    return () => clearTimeout(h);
  }, [text]);

  const parsed = useMemo(() => parseArinc429List(debounced, byteOrder), [debounced, byteOrder]);
  const words = useMemo(
    () => (parsed.ok ? parsed.words.map((w) => decodeArinc429(w, { labelBitOrder: order, ...(format === "none" ? {} : { format }) })) : []),
    [parsed, order, format],
  );
  const w = words[selected] ?? words[0] ?? null;
  const scale = field(scaleText), step = field(stepText);

  const bnr = (x: Arinc429Word) => (scale === null ? null : bnrValue(x.bnr.signed, scale, significant));
  /** The value of a word in the chosen format, for the list. */
  const value = (x: Arinc429Word): string => {
    if (format === "bcd") { const v = bcdValue(x.bcd, x.ssm, step ?? 1); return v === null ? t("invalid digit") : String(v); }
    if (format === "discrete") return x.bits.slice(3, 22);
    const v = bnr(x);
    return v === null ? String(x.bnr.signed) : number(v);
  };
  const HEADS = ["Word", "Label (octal)", "SDI", "SSM", "Data (hex)", "Value", "Parity"];
  const row = (x: Arinc429Word) => [x.hex, x.label.octal, String(x.sdi), String(x.ssm), `0x${x.data.toString(16).toUpperCase().padStart(5, "0")}`, value(x), t(x.parityOk ? "valid" : "wrong")];

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <div>
            <label htmlFor="a429-word" className={labelCls}>{t("32-bit words (hex or binary), one or many")}</label>
            <textarea id="a429-word" value={text} rows={words.length > 1 ? 5 : 2} spellCheck={false} onChange={(e) => setText(e.target.value)}
              aria-invalid={!parsed.ok} className={`${fieldCls} resize-y ${border(parsed.ok)}`} />
            {!parsed.ok && (
              <p className="mt-1.5 break-words text-xs text-err" role="alert">
                {fill(t("Line {line} has no 32-bit word: a word is up to 8 hex digits or 32 binary digits."), { line: parsed.line })}
              </p>
            )}
          </div>

          <div>
            <span className={labelCls}>{t("Label bit order")}</span>
            <div className="mt-1.5 flex rounded-btn border border-line-strong p-0.5" role="tablist" aria-label={t("Label bit order")}>
              {ORDERS.map((o) => (
                <button key={o.id} type="button" role="tab" aria-selected={order === o.id} onClick={() => setOrder(o.id)}
                  className={`flex-1 rounded-[6px] px-2 py-1.5 text-sm transition-colors ${order === o.id ? "bg-elevated text-ink" : "text-mute hover:text-body"}`}>
                  {t(o.label)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="a429-format" className={labelCls}>{t("Data format (from your ICD)")}</label>
              <select id="a429-format" value={format} onChange={(e) => setFormat(e.target.value as Arinc429Format | "none")} className={`${fieldCls} border-line-strong`}>
                {FORMATS.map((f) => <option key={f.id} value={f.id}>{t(f.label)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="a429-bytes" className={labelCls}>{t("Byte order of the hex words")}</label>
              <select id="a429-bytes" value={byteOrder} onChange={(e) => setByteOrder(e.target.value as Arinc429ByteOrder)} className={`${fieldCls} border-line-strong`}>
                <option value="bit32-first">{t("bit 32 first, label last")}</option>
                <option value="label-first">{t("label first")}</option>
              </select>
            </div>
            {(format === "bnr" || format === "none") && (
              <>
                <div>
                  <label htmlFor="a429-scale" className={labelCls}>{t("BNR full-scale range (from your ICD)")}</label>
                  <input id="a429-scale" value={scaleText} onChange={(e) => setScaleText(e.target.value)} spellCheck={false} aria-invalid={scale === null} className={`${fieldCls} ${border(scale !== null)}`} />
                </div>
                <div>
                  <label htmlFor="a429-bits" className={labelCls}>{t("Significant bits, without the sign")}</label>
                  <select id="a429-bits" value={significant} onChange={(e) => setSignificant(Number(e.target.value))} className={`${fieldCls} border-line-strong`}>
                    {Array.from({ length: 18 }, (_, i) => 18 - i).map((n) => <option key={n} value={n}>{n} ({t("bits")} 28–{29 - n})</option>)}
                  </select>
                </div>
              </>
            )}
            {format === "bcd" && (
              <div>
                <label htmlFor="a429-step" className={labelCls}>{t("Resolution of the last digit")}</label>
                <input id="a429-step" value={stepText} onChange={(e) => setStepText(e.target.value)} spellCheck={false} aria-invalid={step === null} className={`${fieldCls} ${border(step !== null)}`} />
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-2.5">
          {w && (
            <>
              <ResultCard label={t("Label (octal)")} value={w.label.octal} size="lg" />
              <ResultCard label={t("SDI")} value={String(w.sdi)} />
              <ResultCard
                label={t("SSM")}
                value={
                  w.ssmMeaning
                    ? `${w.ssm} — ${w.ssmMeaning}`
                    : `${w.ssm} — BNR: ${ssmMeaning(w.ssm, "bnr")} · BCD: ${ssmMeaning(w.ssm, "bcd")}`
                }
              />
              <ResultCard
                label={t("Parity (odd, bit 32)")}
                value={w.parityOk ? `${w.parityBit} — ${t("valid")}` : `${w.parityBit} — ${t("expected")} ${w.parityExpected}`}
              />
              {(format === "none" || format === "bnr") && (
                <ResultCard label={t("BNR value")} value={scale === null ? String(w.bnr.signed) : `${w.bnr.signed} raw → ${number(bnr(w)!)}`} />
              )}
              {format === "bnr" && scale !== null && <ResultCard label={t("BNR resolution")} value={number(scale / 2 ** significant)} />}
              {(format === "none" || format === "bcd") && (
                <ResultCard
                  label={t("BCD digits")}
                  value={
                    w.bcd.value === null
                      ? `${w.bcd.digits.join(" ")} — ${t("invalid digit")}`
                      : `${w.bcd.digits.join(" ")} → ${format === "bcd" ? bcdValue(w.bcd, w.ssm, step ?? 1) : w.bcd.value}`
                  }
                />
              )}
              {format === "discrete" && <ResultCard label={t("Bits 29 → 11")} value={w.bits.slice(3, 22)} />}
            </>
          )}
        </div>
      </div>

      {w && (
        <p className={`mt-4 rounded-btn border px-3 py-2 text-xs ${w.parityOk ? "border-line-soft text-mute" : "border-err text-err"}`} role="status">
          {w.parityOk
            ? t("Parity checks out.")
            : t("Parity fails — this word would be rejected on the bus.")}{" "}
          {t("Read the other way round the label is")} <strong>{w.label.octalAlternate}</strong>
          {t(" — sources number the label bits in opposite directions, so check which your tool means.")}
        </p>
      )}

      {w && (
        <div className="mt-3 overflow-x-auto rounded-btn border border-line-soft bg-elevated p-3">
          <div className="text-[11px] uppercase tracking-wide text-mute">{t("Bits 32 → 1")}</div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-sm">
            {fieldSpans(w.bits).map((f) => (
              <span key={f.name} className={f.cls}>
                <span className="mr-1 text-[10px] uppercase text-mute">{f.name}</span>
                {f.text}
              </span>
            ))}
          </div>
        </div>
      )}

      {words.length > 1 && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-body">{fill(t("{n} words, {bad} with wrong parity"), { n: words.length, bad: words.filter((x) => !x.parityOk).length })}</span>
            <button type="button" className={buttonCls} onClick={() => saveBlob(new Blob([[HEADS.map((h) => t(h)), ...words.map(row)].map((r) => r.join(",")).join("\r\n") + "\r\n"], { type: "text/csv" }), "arinc429.csv")}>{t("Save as CSV")}</button>
          </div>
          <div className="mt-2 max-h-96 overflow-auto rounded-btn border border-line-soft">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line-soft text-xs uppercase tracking-wide text-mute">
                  {HEADS.map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{t(h)}</th>)}
                </tr>
              </thead>
              <tbody>
                {words.slice(0, shown).map((x, i) => (
                  <tr key={i} onClick={() => setSelected(i)} className={`cursor-pointer border-b border-line-soft font-mono text-[13px] last:border-0 ${x === w ? "bg-elevated" : "hover:bg-elevated"}`}>
                    {row(x).map((c, k) => (
                      <td key={k} className={`whitespace-nowrap px-3 py-1.5 ${k === 6 ? (x.parityOk ? "text-mute" : "text-err") : k === 1 || k === 5 ? "text-ink" : "text-body"}`}>
                        {k === 0 ? <button type="button" aria-pressed={x === w} className="underline decoration-line-strong underline-offset-2">{c}</button> : c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {words.length > shown && <button type="button" className={`${buttonCls} mt-2`} onClick={() => setShown(shown + PAGE)}>{fill(t("Show {n} more"), { n: Math.min(PAGE, words.length - shown) })}</button>}
        </div>
      )}
    </div>
  );
}
