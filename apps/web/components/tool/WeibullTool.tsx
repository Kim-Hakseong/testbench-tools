"use client";

import { useDeferredValue, useMemo, useRef, useState } from "react";
// Imported by path: no other tool page needs this calculation.
import {
  aic, bLife, bLifeBounds, decodeText, fisherBounds, fitLognormal, fitWeibull, isFit, lifeSummary, lognormalBLife,
  meanLife, medianRanks, parseLifeData, reliabilityAt, reliabilityBounds, type FitMethod, type FitResult,
} from "@testbench/bench-core/src/weibull";
import { ResultCard } from "@/components/tool/ResultCard";
import { buttonCls, fieldCls } from "@/components/tool/filekit";
import { WeibullPlot } from "./WeibullPlot";
import { WEIBULL_TEXT, type WeibullLang } from "./weibullText";

/** The worked example of the NIST/SEMATECH e-Handbook, section 8.4.1.3. */
const EXAMPLE = "54\n187\n216\n240\n244\n335\n361\n373\n375\n386\n500 S 10";
const METHODS: FitMethod[] = ["mle", "rrx", "rry"];
const FILE_LIMIT = 2 * 1024 * 1024;

/** Six significant figures, the same in every browser. */
const num = (v: number) => (!Number.isFinite(v) ? "—" : v !== 0 && (Math.abs(v) >= 1e9 || Math.abs(v) < 1e-4) ? v.toExponential(4) : String(Number(v.toPrecision(6))));
const percent = (v: number) => `${(v * 100).toFixed(2)} %`;

const cell = "whitespace-nowrap px-3 py-2";

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-btn border border-line-soft">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line-soft text-xs text-mute">
            {head.map((h) => <th key={h} className={`${cell} font-medium`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line-soft last:border-0">
              {r.map((v, k) => <td key={k} className={`${cell} ${k ? "font-mono text-[13px] text-ink" : "text-body"}`}>{v}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WeibullTool({ locale = "en" }: { locale?: WeibullLang }) {
  const t = WEIBULL_TEXT[locale];
  const [text, setText] = useState(EXAMPLE);
  const [method, setMethod] = useState<FitMethod>("mle");
  const [three, setThree] = useState(false);
  const [confidence, setConfidence] = useState(0.9);
  const [time, setTime] = useState("200");
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const typed = useDeferredValue(text);

  const data = useMemo(() => parseLifeData(typed), [typed]);
  const readable = data.problems.length === 0 && data.rows.length > 0;
  const summary = useMemo(() => lifeSummary(data.rows), [data]);
  const fits = useMemo(
    () => (readable ? (Object.fromEntries(METHODS.map((m) => [m, fitWeibull(data.rows, m, three)])) as Record<FitMethod, FitResult>) : null),
    [data, readable, three],
  );
  // The comparison is between maximum likelihood fits, whatever method is shown above.
  const compared = useMemo(() => {
    if (!readable) return null;
    const two = fitWeibull(data.rows, "mle");
    return { two, ln: fitLognormal(data.rows) };
  }, [data, readable]);
  const ranks = useMemo(() => (readable ? medianRanks(data.rows) : []), [data, readable]);

  const chosen = fits?.[method];
  const fit = chosen && isFit(chosen) ? chosen : null;
  const bounds = useMemo(() => (fit ? fisherBounds(data.rows, fit, confidence) : null), [data, fit, confidence]);
  const at = Number(time);
  const atOk = time.trim() !== "" && Number.isFinite(at) && at > 0;
  const range = (lo: number, hi: number, f: (v: number) => string = num) => `  (${f(lo)} – ${f(hi)})`;

  async function openFile(file: File) {
    setProblem("");
    if (file.size > FILE_LIMIT) return setProblem(t.tooLarge);
    const content = decodeText(new Uint8Array(await file.arrayBuffer()));
    if (content.includes("\u0000") || content.startsWith("PK")) return setProblem(t.unreadable);
    setText(content);
  }

  const w3 = three && fits && isFit(fits.mle) ? fits.mle : null;

  return (
    <div
      className="space-y-5 rounded-card border border-line-strong bg-surface p-4 sm:p-5"
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
      onDrop={(e) => {
        const file = e.dataTransfer.files[0];
        if (!file) return;
        e.preventDefault();
        void openFile(file);
      }}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor="weibull-data" className="font-mono text-xs text-mute">{t.data}</label>
          <textarea id="weibull-data" value={text} onChange={(e) => { setText(e.target.value); setProblem(""); }} rows={12} spellCheck={false} className={`${fieldCls} mt-1 w-full resize-y font-mono`} />
          <p className="mt-1 text-xs text-mute">{t.format}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={buttonCls} onClick={() => input.current?.click()}>{t.open}</button>
            <button type="button" className={buttonCls} onClick={() => { setText(EXAMPLE); setProblem(""); }}>{t.example}</button>
            <button type="button" className={buttonCls} onClick={() => { setText(""); setProblem(""); }}>{t.clear}</button>
          </div>
          <input ref={input} type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" className="hidden" aria-label={t.open} data-life-file
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void openFile(file); }} />
          <p className="mt-2 text-xs text-ok">{t.local}</p>
          {problem && <p role="alert" className="mt-2 text-sm text-err">{problem}</p>}
        </div>

        <div className="min-w-0 space-y-2.5">
          <div>
            <label htmlFor="weibull-method" className="font-mono text-xs text-mute">{t.method}</label>
            <select id="weibull-method" value={method} onChange={(e) => setMethod(e.target.value as FitMethod)} className={`${fieldCls} mt-1 w-full`}>
              {METHODS.map((m) => <option key={m} value={m}>{t.methods[m]}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm text-body">
            <input type="checkbox" checked={three} onChange={(e) => setThree(e.target.checked)} />
            {t.three}
          </label>
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <label htmlFor="weibull-confidence" className="font-mono text-xs text-mute">{t.confidence}</label>
              <select id="weibull-confidence" value={confidence} onChange={(e) => setConfidence(Number(e.target.value))} className={`${fieldCls} mt-1 w-full`}>
                <option value={0.9}>90 %</option>
                <option value={0.95}>95 %</option>
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="weibull-time" className="font-mono text-xs text-mute">{t.at}</label>
              <input id="weibull-time" inputMode="decimal" value={time} onChange={(e) => setTime(e.target.value)} className={`${fieldCls} mt-1 w-full`} />
            </div>
          </div>

          <div aria-live="polite" className="space-y-2.5">
            {data.problems.length > 0 ? (
              <div role="alert" className="rounded-btn border border-err/40 px-3 py-2 text-sm text-err">
                <p>{t.problemHead(data.problems.length)}</p>
                <ul className="mt-1 space-y-0.5 break-words text-xs">
                  {data.problems.slice(0, 5).map((p) => <li key={p.line}>{t.problem(p.line, p.text, t.codes[p.code])}</li>)}
                </ul>
              </div>
            ) : !readable ? (
              <p className="rounded-btn border border-line-strong px-3 py-2 text-sm text-mute">{t.empty}</p>
            ) : (
              <>
                <p className="text-sm text-body" data-read>
                  {t.read(summary.failures, summary.suspensions, num(summary.first), num(summary.last))}
                  {data.ignored.length > 0 && ` ${t.ignored(data.ignored.join(", "))}`}
                </p>
                {chosen && !isFit(chosen) && <p className="rounded-btn border border-err/40 px-3 py-2 text-sm text-err">{t.issues[chosen.issue]}</p>}
              </>
            )}
            {fit && summary.failures < 5 && <p className="rounded-btn border border-err/40 px-3 py-2 text-sm text-err">{t.fewWarning}</p>}
          </div>
        </div>
      </div>

      {fit && (
        <>
          <div className="space-y-2" data-results>
            {/* The labels are set in capitals, which would turn β into Β and η into Η. */}
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 [&_.uppercase]:normal-case">
              <ResultCard label={t.beta} value={num(fit.beta) + (bounds ? range(...bounds.beta) : "")} />
              <ResultCard label={t.eta} value={num(fit.eta) + (bounds ? range(...bounds.eta) : "")} />
              {three && <ResultCard label={t.gamma} value={num(fit.gamma)} />}
              <ResultCard label={t.b1} value={num(bLife(fit, 0.01)) + (bounds ? range(...bLifeBounds(fit, bounds, 0.01)) : "")} />
              <ResultCard label={t.b10} value={num(bLife(fit, 0.1)) + (bounds ? range(...bLifeBounds(fit, bounds, 0.1)) : "")} />
              {atOk && <ResultCard label={t.rt(num(at))} value={percent(reliabilityAt(fit, at)) + (bounds ? range(...reliabilityBounds(fit, bounds, at), percent) : "")} />}
              <ResultCard label={t.mean} value={num(meanLife(fit))} />
            </div>
            <p className="text-xs text-mute">{bounds ? t.bounds(confidence * 100) : t.noBounds}</p>
            {three && fit.gamma === 0 && <p className="text-xs text-mute">{t.negativeHint}</p>}
            {bounds && <p className="text-sm text-body">{bounds.beta[0] > 1 ? t.rising : bounds.beta[1] < 1 ? t.falling : t.unclear}</p>}
          </div>

          <section>
            <h3 className="mb-2 text-sm font-medium text-ink">{t.plotHead}</h3>
            <WeibullPlot rows={data.rows} fit={fit} bounds={bounds} t={t} />
          </section>
        </>
      )}

      {fits && summary.failures >= 2 && (
        <section data-methods>
          <h3 className="mb-2 text-sm font-medium text-ink">{t.methodsHead}</h3>
          <Table
            head={[t.methodCol, "β", "η", ...(three ? ["γ"] : []), "B10", "r²"]}
            rows={METHODS.map((m) => {
              const f = fits[m];
              return isFit(f)
                ? [t.shortMethods[m], num(f.beta), num(f.eta), ...(three ? [num(f.gamma)] : []), num(bLife(f, 0.1)), f.r2 === undefined ? "—" : f.r2.toFixed(4)]
                : [t.shortMethods[m], "—", "—", ...(three ? ["—"] : []), "—", "—"];
            })}
          />
        </section>
      )}

      {compared && isFit(compared.two) && compared.ln && (
        <section data-compare>
          <h3 className="mb-2 text-sm font-medium text-ink">{t.compareHead}</h3>
          <Table
            head={[t.dist, "log L", "AIC", "B10"]}
            rows={[
              [t.dists.w2, compared.two.logLik.toFixed(3), aic(compared.two.logLik, 2).toFixed(2), num(bLife(compared.two, 0.1))],
              ...(w3 ? [[t.dists.w3, w3.logLik.toFixed(3), aic(w3.logLik, 3).toFixed(2), num(bLife(w3, 0.1))]] : []),
              [t.dists.ln, compared.ln.logLik.toFixed(3), aic(compared.ln.logLik, 2).toFixed(2), num(lognormalBLife(compared.ln, 0.1))],
            ]}
          />
          <p className="mt-2 text-xs text-mute">{t.compareNote}</p>
          {summary.failures < 30 && <p className="mt-1 text-xs text-warn">{t.compareWarning(summary.failures)}</p>}
        </section>
      )}

      {fit && ranks.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-body">{t.ranksHead}</summary>
          <div className="mt-2">
            <Table head={[t.rankTime, t.rank, t.medianRank]} rows={ranks.slice(0, 200).map((r) => [num(r.time), num(r.rank), (r.f * 100).toFixed(3)])} />
            {ranks.length > 200 && <p className="mt-1 text-xs text-mute">{t.ranksCut(ranks.length)}</p>}
          </div>
        </details>
      )}
    </div>
  );
}
