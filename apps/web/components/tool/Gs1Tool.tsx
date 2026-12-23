"use client";

import { useMemo, useRef, useState } from "react";
import {
  GS,
  GS1_128_MAX,
  GS1_RULES,
  buildGs1,
  completeGs1,
  gs1Brackets,
  gs1Code128,
  gs1Data,
  gs1DataMatrix,
  gs1Svg,
  gs1Text,
  parseGs1,
  type Gs1Element,
  type Gs1Message,
  type Gs1Rule,
} from "@testbench/bench-core/src/gs1";
import { ResultCard } from "@/components/tool/ResultCard";
import { useToolText } from "@/components/tool/useToolText";
import { useActiveLang } from "@/components/useActiveLang";

// The numbers are GS1's own demonstration numbers (prefix 950).
const SAMPLE = "]d201095060001343521727123110LOT42<GS>21A0007";
const SAMPLE_LOST = "]d2010950600013435210ABC12317271231";

const labelCls = "text-xs font-medium uppercase tracking-wide text-mute";
const fieldCls =
  "w-full rounded-btn border border-line-strong bg-well px-3 py-2 font-mono text-sm text-ink outline-none transition-colors placeholder:text-mute focus:border-mute";
const buttonCls =
  "rounded-btn border border-line-strong px-2.5 py-1.5 text-xs text-body transition-colors hover:border-mute hover:text-ink";

type Mode = "read" | "build";
interface Row { ai: string; value: string }

/** What fits behind an identifier: “14 digits”, “1 to 20 characters”. */
function hint(rule: Gs1Rule): Gs1Message {
  const digits = rule.parts.every((p) => p.set === "N");
  const one = rule.low === rule.high;
  const key = digits
    ? one ? "{1} digits" : "{1} to {2} digits"
    : one ? "{1} characters" : "{1} to {2} characters";
  return { key, args: [String(rule.low), String(rule.high)] };
}

const escaped = (rows: Row[]) =>
  rows.map((r) => `(${r.ai})${r.value.replace(/[\\()]/g, "\\$&")}`).join("");
const visible = (s: string) => s.replaceAll(GS, "<GS>");
const hexOf = (s: string) =>
  [...s].map((c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")).join(" ");
const picture = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

export function Gs1Tool() {
  const t = useToolText();
  const lang = useActiveLang("en");
  const say = (m: Gs1Message) => gs1Text(m, t);
  const box = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<Mode>("read");
  const [text, setText] = useState(SAMPLE);
  const [rows, setRows] = useState<Row[]>([]);

  const result = useMemo(
    () => (mode === "read" ? parseGs1(text) : buildGs1(rows.map((r) => ({ ai: r.ai.trim(), value: r.value.trim() })))),
    [mode, text, rows],
  );
  const elements = result.elements;
  const data = result.valid && elements ? gs1Data(elements) : null;
  const symbols = useMemo(() => {
    if (data === null) return null;
    const matrix = gs1DataMatrix(data), bars = gs1Code128(data);
    // Two pixels to a module, where there is room, keep the bars even on screen.
    const barsWidth = bars ? bars.reduce((a, b) => a + b, 20) : 0;
    return { barsWidth, matrix: matrix && gs1Svg(matrix), size: matrix?.width ?? 0, bars: bars && gs1Svg(bars) };
  }, [data]);

  function change(next: Mode) {
    if (next === mode) return;
    if (next === "build") {
      setRows(elements?.length ? elements.map(({ ai, value }) => ({ ai, value })) : [{ ai: "01", value: "" }]);
    } else if (rows.length) {
      setText(data !== null ? visible(data) : escaped(rows));
    }
    setMode(next);
  }

  function readyToScan() {
    change("read");
    setTimeout(() => { box.current?.focus(); box.current?.select(); });
  }

  /** Keyboard scanners send the separator as Ctrl+], which a text box would ignore, and Enter behind the code. */
  function catchScanner(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.currentTarget.select(); // The next scan replaces this one.
      return;
    }
    if (!e.ctrlKey || e.altKey || e.metaKey || (e.key !== "]" && e.key !== GS && e.code !== "BracketRight")) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setRangeText("<GS>", el.selectionStart, el.selectionEnd, "end");
    setText(el.value);
  }

  const setRow = (i: number, change: Partial<Row>) =>
    setRows((all) => all.map((r, k) => (k === i ? { ...r, ...change } : r)));

  function meaning(e: Gs1Element): string {
    const m = e.meaning;
    if (!m) return "";
    if (m.type === "gtin") return m.form === "GTIN-14" ? m.form : `${m.form}: ${m.value}`;
    if (m.type === "number") return m.unit ? `${m.text} ${m.unit}` : m.text;
    if (m.type === "piece") return say({ key: "Piece {1} of {2}", args: [String(m.piece), String(m.total)] });
    const day = new Intl.DateTimeFormat(lang, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${m.iso}T00:00:00Z`));
    if (m.wholeMonth) return say({ key: "{1} (day 00: end of the month)", args: [day] });
    return m.time ? `${day}, ${m.time}` : day;
  }

  function save(name: string, svg: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div className="flex rounded-btn border border-line-strong p-0.5 sm:max-w-sm" role="tablist" aria-label={t("Mode")}>
        {([["read", t("Read a code")], ["build", t("Build a code")]] as const).map(([id, name]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            onClick={() => change(id)}
            className={`flex-1 rounded-[6px] px-2 py-1.5 text-sm transition-colors ${mode === id ? "bg-elevated text-ink" : "text-mute hover:text-body"}`}
          >
            {name}
          </button>
        ))}
      </div>

      {mode === "read" ? (
        <div className="mt-4">
          <label htmlFor="gs1-text" className={labelCls}>{t("Scan into this box, or paste the text")}</label>
          <textarea
            id="gs1-text"
            ref={box}
            value={text}
            rows={3}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={catchScanner}
            placeholder="(01)09506000134352(17)271231(10)LOT42"
            className={`mt-1.5 resize-y break-all ${fieldCls}`}
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={buttonCls} onClick={() => { setText(""); box.current?.focus(); }}>{t("Clear")}</button>
            <button type="button" className={buttonCls} onClick={() => setText(SAMPLE)}>{t("Example")}</button>
            <button type="button" className={buttonCls} onClick={() => setText(SAMPLE_LOST)}>{t("Example with a lost separator")}</button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-2.5">
          {rows.map((r, i) => {
            const rule = GS1_RULES.get(r.ai.trim());
            const full = rule && completeGs1(rule, r.value.trim());
            return (
              <div key={i} className="rounded-btn border border-line-soft bg-elevated p-2.5">
                <div className="flex items-center gap-2">
                  <input
                    list="gs1-identifiers"
                    inputMode="numeric"
                    aria-label={t("Identifier")}
                    placeholder="01"
                    value={r.ai}
                    onChange={(e) => setRow(i, { ai: e.target.value })}
                    className={`${fieldCls} !w-20 shrink-0`}
                  />
                  <input
                    aria-label={t("Value")}
                    value={r.value}
                    spellCheck={false}
                    onChange={(e) => setRow(i, { value: e.target.value })}
                    className={`${fieldCls} min-w-0`}
                  />
                  <button
                    type="button"
                    aria-label={say({ key: "Remove ({1})", args: [r.ai] })}
                    onClick={() => setRows((all) => all.filter((_, k) => k !== i))}
                    className="shrink-0 rounded-btn px-2 py-2 text-mute transition-colors hover:text-ink"
                  >
                    ×
                  </button>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-mute">
                  {rule && <span>{rule.title} · {say(hint(rule))}</span>}
                  {full && (
                    <button type="button" className={buttonCls} onClick={() => setRow(i, { value: full })}>
                      {say({ key: "Complete it: {1}", args: [full] })}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <datalist id="gs1-identifiers">
            {[...GS1_RULES.values()].map((r) => <option key={r.ai} value={r.ai}>{r.title}</option>)}
          </datalist>
          <button type="button" className={buttonCls} onClick={() => setRows((all) => [...all, { ai: "", value: "" }])}>
            {t("Add a field")}
          </button>
        </div>
      )}

      <div aria-live="polite">
        {result.valid ? (
          <p className="mt-4 text-sm text-ok">{t("Every value fits the GS1 rules.")}</p>
        ) : (
          result.stop && <p className="mt-4 text-sm text-err" role="alert">{say(result.stop)}</p>
        )}
        {result.notes.map((m) => <p key={m.key} className="mt-1.5 text-sm text-body">{say(m)}</p>)}
        {result.symbology?.name && (
          <p className="mt-1.5 text-sm text-mute">
            {say({ key: "Type of code, from {1} at the start: {2}", args: [result.symbology.id, result.symbology.name] })}
          </p>
        )}
      </div>

      {elements && elements.length > 0 && (
        <dl className="mt-3 divide-y divide-line-soft rounded-btn border border-line-soft bg-elevated">
          {elements.map((e, i) => (
            <div key={i} className="grid grid-cols-1 gap-x-4 gap-y-0.5 px-3 py-2.5 sm:grid-cols-[13rem_1fr]">
              <dt className="text-sm text-body">
                <span className="font-mono text-ink">({e.ai})</span> {e.title}
              </dt>
              <dd className="min-w-0">
                <span className="break-all font-mono text-sm text-ink">{e.value}</span>
                {e.meaning && <span className="block text-sm text-body">{meaning(e)}</span>}
                {e.problem && <span className="block text-sm text-err">{say(e.problem)}</span>}
              </dd>
            </div>
          ))}
          {result.rest && (
            <div className="px-3 py-2.5 text-sm text-err">
              {t("Not read:")} <span className="break-all font-mono">{visible(result.rest)}</span>
            </div>
          )}
        </dl>
      )}

      {result.advice.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-warn">
          {result.advice.map((m, i) => <li key={i}>{say(m)}</li>)}
        </ul>
      )}

      {result.alternatives.length > 0 && (
        <section className="mt-4 rounded-btn border border-warn p-3">
          <h3 className="text-sm font-medium text-ink">
            {result.valid ? t("Did your scanner drop a separator?") : t("With a lost separator put back, this fits:")}
          </h3>
          {result.valid && (
            <p className="mt-1 text-sm text-body">
              {t("The text above is read by the GS1 rules. If a separator got lost on the way, it could also be one of these. The text alone cannot tell which is right.")}
            </p>
          )}
          <ul className="mt-2 space-y-1.5">
            {result.alternatives.map((a) => (
              <li key={gs1Brackets(a)}>
                <button
                  type="button"
                  onClick={() => setText(visible(gs1Data(a)))}
                  className="w-full break-all rounded-btn border border-line-soft bg-elevated px-3 py-2 text-left font-mono text-sm text-ink transition-colors hover:border-mute"
                >
                  {gs1Brackets(a)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data !== null && elements && symbols && (
        <>
          <div className="mt-4 grid grid-cols-1 gap-2.5">
            <ResultCard label={t("With brackets, as printed under the code")} value={gs1Brackets(elements)} />
            <ResultCard label={t("In the code, <GS> marks the separator")} value={visible(data)} />
            <ResultCard label={t("The same as hex bytes")} value={hexOf(data)} />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-[auto_minmax(0,1fr)]">
            {symbols.matrix && (
              <figure className="min-w-0">
                <figcaption className={labelCls}>GS1 DataMatrix · {symbols.size} × {symbols.size}</figcaption>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={picture(symbols.matrix)}
                  alt={`GS1 DataMatrix ${gs1Brackets(elements)}`}
                  width={(symbols.size + 4) * 5}
                  height={(symbols.size + 4) * 5}
                  className="mt-1.5 h-auto max-w-full"
                />
                <button type="button" className={`mt-2 ${buttonCls}`} onClick={() => save("gs1-datamatrix.svg", symbols.matrix!)}>
                  {t("Save as SVG")}
                </button>
              </figure>
            )}
            <figure className="min-w-0">
              <figcaption className={labelCls}>GS1-128</figcaption>
              {symbols.bars ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={picture(symbols.bars)} alt={`GS1-128 ${gs1Brackets(elements)}`} width={symbols.barsWidth * 2} className="mt-1.5 h-auto max-w-full" />
                  <button type="button" className={`mt-2 ${buttonCls}`} onClick={() => save("gs1-128.svg", symbols.bars!)}>
                    {t("Save as SVG")}
                  </button>
                </>
              ) : (
                <p className="mt-1.5 text-sm text-body">
                  {say({ key: "GS1-128 holds up to {1} characters. This text needs {2}. Split it over two codes, or use GS1 DataMatrix.", args: [String(GS1_128_MAX), String(data.length)] })}
                </p>
              )}
            </figure>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-mute">
            <button type="button" className={buttonCls} onClick={readyToScan}>{t("Test a scanner")}</button>
            <span className="min-w-0 flex-1 basis-60">
              {t("Press this, then scan one of these codes from the screen. What the scanner sends replaces the text in the box.")}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
