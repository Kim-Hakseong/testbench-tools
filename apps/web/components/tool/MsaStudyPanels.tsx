"use client";

import { useDeferredValue, useMemo, useState } from "react";
import {
  attributeStudy, linearityStudy, readChecks, readColumns, readDecisions, readPairs, splitTable, stabilityStudy, type1Study, TYPE1_DEFAULTS,
  type Agreement, type MsaNote, type Signal, type Verdict,
} from "@testbench/bench-core/src/msa";
import type { SiteLocale } from "@/content/i18n";
import { ATTRIBUTE_EXAMPLE, LINEARITY_EXAMPLE, STABILITY_EXAMPLE, TYPE1_EXAMPLE } from "@/content/msa-examples";
import { LineChart } from "@/components/tool/MsaCharts";
import { area, button, field, td, th, useMsaText, VERDICT_CLASS, VERDICT_WORD, type MsaText } from "@/components/tool/msaUi";

/** Text box with an example, shared by the four studies. */
function Source({ value, onChange, example, hint, placeholder, text }: { value: string; onChange: (v: string) => void; example: string; hint: string; placeholder: string; text: MsaText }) {
  const { t } = text;
  return (
    <div>
      <p className="text-sm text-body">{hint}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => onChange(example)}>{t("Fill in an example")}</button>
        {value && <button type="button" className={button} onClick={() => onChange("")}>{t("Clear")}</button>}
      </div>
      <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={7} wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" className={`${area} mt-2`} aria-label={t("Paste your data")} placeholder={placeholder} />
    </div>
  );
}

function Verdicts({ verdict, notes, text }: { verdict: Verdict; notes: MsaNote[]; text: MsaText }) {
  return (
    <div className="mt-5" aria-live="polite">
      <p className={`text-lg font-medium ${VERDICT_CLASS[verdict]}`} data-verdict>{text.t(VERDICT_WORD[verdict])}</p>
      {notes.map((n, i) => <p key={i} className="mt-0.5 text-sm text-mute">{text.note(n)}</p>)}
    </div>
  );
}

const Problem = ({ note, text }: { note: MsaNote; text: MsaText }) => <p className="mt-4 text-sm text-warn" role="status">{text.note(note)}</p>;
const TextCells = ({ n, text }: { n: number; text: MsaText }) => (n > 0 ? <p className="mt-3 text-sm text-warn">{text.say("{n} cells hold no number and are left out.", { n })}</p> : null);

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="mt-4 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
      {rows.map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-3 border-b border-line-soft py-1.5 text-sm"><dt className="text-mute">{k}</dt><dd className="text-right font-mono text-ink">{v}</dd></div>)}
    </dl>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label className="flex min-w-0 flex-col gap-1 text-xs text-mute">{label}<input value={value} inputMode="decimal" onChange={(e) => onChange(e.target.value)} className={`${field} font-mono`} /></label>;
}

const amount = (s: string): number | null => {
  const v = Number(s.trim().replace(",", "."));
  return s.trim() !== "" && Number.isFinite(v) ? v : null;
};

export function Type1Panel({ routeLang }: { routeLang: SiteLocale }) {
  const text = useMsaText(routeLang);
  const { t, say, num, fix, p, note } = text;
  const [data, setData] = useState("");
  const [reference, setReference] = useState("");
  const [lsl, setLsl] = useState("");
  const [usl, setUsl] = useState("");
  const [share, setShare] = useState(String(TYPE1_DEFAULTS.share));
  const [width, setWidth] = useState(String(TYPE1_DEFAULTS.width));
  const [least, setLeast] = useState(String(TYPE1_DEFAULTS.least));
  const [chosen, setChosen] = useState(0);
  const slow = useDeferredValue(data);
  const columns = useMemo(() => (slow.trim() === "" ? [] : readColumns(splitTable(slow))), [slow]);
  const options = { share: amount(share) || TYPE1_DEFAULTS.share, width: amount(width) || TYPE1_DEFAULTS.width, least: amount(least) ?? TYPE1_DEFAULTS.least };
  const results = columns.map((c) => {
    const known = { reference: c.reference ?? amount(reference), lsl: c.lsl ?? amount(lsl), usl: c.usl ?? amount(usl) };
    return { c, ...known, r: type1Study(c.values, known.reference, known.lsl, known.usl, options) };
  });
  const one = results[Math.min(chosen, results.length - 1)];
  const band = one && one.lsl !== null && one.usl !== null && one.reference !== null ? ((one.usl - one.lsl) * options.share) / 200 : null;
  return (
    <div>
      <Source value={data} onChange={(v) => { setData(v); setChosen(0); }} example={TYPE1_EXAMPLE} text={text} placeholder={"Reference\t5\nLSL\t4.9\nUSL\t5.1\n\tRail 5 V\n\t5.001\n\t5.002"}
        hint={t("Measure one part with a known value 25 to 50 times and paste the readings, one column per test. The known value and the limits stand in rows named Reference, LSL and USL, or in the fields below.")} />
      <div className="mt-3 grid grid-cols-2 items-end gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <NumberField label={t("Known value")} value={reference} onChange={setReference} />
        <NumberField label={t("Lower limit (LSL)")} value={lsl} onChange={setLsl} />
        <NumberField label={t("Upper limit (USL)")} value={usl} onChange={setUsl} />
        <NumberField label={t("Share of the tolerance, %")} value={share} onChange={setShare} />
        <NumberField label={t("Spread, standard deviations")} value={width} onChange={setWidth} />
        <NumberField label={t("Smallest Cg and Cgk")} value={least} onChange={setLeast} />
      </div>
      {results.length > 0 && (
        <>
          <div className="mt-5 overflow-x-auto rounded-btn border border-line-soft">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line-soft"><th className={th}>{t("Test")}</th><th className={th}>{t("Verdict")}</th><th className={`${th} text-right`}>Cg</th><th className={`${th} text-right`}>Cgk</th><th className={`${th} text-right`}>{t("Bias")}</th><th className={`${th} text-right`}>{t("p of the bias")}</th><th className={`${th} text-right`}>{t("Std. dev.")}</th><th className={`${th} text-right`}>{t("Mean")}</th><th className={`${th} text-right`}>{t("Readings")}</th></tr></thead>
              <tbody>{results.map(({ c, r }, i) => (
                <tr key={i} className={`border-b border-line-soft last:border-0 ${one?.c === c ? "bg-elevated" : ""}`}>
                  <td className={`${td} max-w-[200px]`}><button type="button" onClick={() => setChosen(i)} className="block max-w-full truncate text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">{c.name}</button></td>
                  <td className={`${td} font-medium ${VERDICT_CLASS[r.verdict]}`}>{t(VERDICT_WORD[r.verdict])}</td>
                  <td className={`${td} text-right font-mono text-ink`}>{fix(r.cg, 2)}</td><td className={`${td} text-right font-mono text-ink`}>{fix(r.cgk, 2)}</td><td className={`${td} text-right font-mono text-body`}>{num(r.bias)}</td><td className={`${td} text-right font-mono text-body`}>{p(r.biasP)}</td><td className={`${td} text-right font-mono text-body`}>{num(r.sd)}</td><td className={`${td} text-right font-mono text-body`}>{num(r.mean, 7)}</td><td className={`${td} text-right font-mono text-body`}>{r.n}</td>
                </tr>))}</tbody>
            </table>
          </div>
          <TextCells n={columns.reduce((s, c) => s + c.text, 0)} text={text} />
          {one && (
            <div className="mt-5">
              {one.r.notes.map((n, i) => <p key={i} className="mb-1 text-sm text-mute">{note(n)}</p>)}
              {one.r.smallestTolerance !== null && <p className="mb-3 text-sm text-body">{say("The smallest tolerance (USL − LSL) this measurement is good enough for: {v}", { v: num(one.r.smallestTolerance) })}</p>}
              <LineChart title={one.c.name} labels={one.c.values.map((_, i) => String(i + 1))} series={[{ name: t("Reading"), y: one.c.values }]} xName={t("Reading")} yName={t("Value")} text={text}
                levels={one.reference === null ? [] : [{ y: one.reference, name: t("Known value") }, ...(band === null ? [] : [{ y: one.reference - band, name: say("± {n} % of the tolerance", { n: num(options.share / 2) }), dashed: true }, { y: one.reference + band, name: say("± {n} % of the tolerance", { n: num(options.share / 2) }), dashed: true }])]} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function LinearityPanel({ routeLang }: { routeLang: SiteLocale }) {
  const text = useMsaText(routeLang);
  const { t, num, fix, p } = text;
  const [data, setData] = useState("");
  const [tolerance, setTolerance] = useState("");
  const slow = useDeferredValue(data);
  const read = useMemo(() => (slow.trim() === "" ? null : readPairs(splitTable(slow))), [slow]);
  const r = read && read.pairs.length > 0 ? linearityStudy(read.pairs, amount(tolerance)) : null;
  const x = r && !("problem" in r) ? r.levels.map((l) => l.reference) : [];
  return (
    <div>
      <Source value={data} onChange={setData} example={LINEARITY_EXAMPLE} text={text} placeholder={"2\t4\t6\t8\t10\n2.01\t4.02\t6.01\t8.03\t10.02\n2.00\t4.01\t6.03\t8.02\t10.04"}
        hint={t("Measure five or more reference parts across the range, ten or more times each. One column per part with its known value on top, or two columns: known value and reading.")} />
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3"><NumberField label={t("Tolerance (USL − LSL), if you want % of it")} value={tolerance} onChange={setTolerance} /></div>
      {read && read.pairs.length === 0 && <p className="mt-4 text-sm text-warn" role="status">{t("No column with numbers was found. Check which column holds what.")}</p>}
      {read && <TextCells n={read.text} text={text} />}
      {r && ("problem" in r ? <Problem note={r.problem} text={text} /> : (
        <>
          <Verdicts verdict={r.verdict} notes={r.notes} text={text} />
          <Facts rows={[
            [t("Bias = intercept + slope × reference"), `${num(r.intercept)} ${r.slope < 0 ? "−" : "+"} ${num(Math.abs(r.slope))} × R`], [t("p that the slope is 0"), p(r.slopeP)], [t("p that the intercept is 0"), p(r.interceptP)],
            [t("Scatter about the line"), num(r.scatter)], ["R²", `${fix(100 * r.r2, 1)} %`], [t("Mean bias"), num(r.meanBias)], [t("Largest bias of one part"), num(r.largestBias)], [t("… in % of the tolerance"), r.largestShare === null ? "–" : `${fix(r.largestShare, 1)} %`],
          ]} />
          <div className="mt-5"><LineChart title={t("Bias along the measuring range")} labels={x.map((v) => num(v, 6))} x={x} series={[{ name: t("Mean bias"), y: r.levels.map((l) => l.bias), points: true }]} lines={[{ name: t("Fitted line"), x, y: r.levels.map((l) => l.fitted) }, { name: t("95 % band"), x, y: r.levels.map((l) => l.low), dashed: true }, { name: t("95 % band"), x, y: r.levels.map((l) => l.high), dashed: true }]} levels={[{ y: 0, name: t("No bias") }]} xName={t("Known value")} yName={t("Bias")} text={text} /></div>
          <div className="mt-4 overflow-x-auto rounded-btn border border-line-soft"><table className="w-full text-sm">
            <thead><tr className="border-b border-line-soft"><th className={`${th} text-right`}>{t("Known value")}</th><th className={`${th} text-right`}>{t("Readings")}</th><th className={`${th} text-right`}>{t("Mean")}</th><th className={`${th} text-right`}>{t("Bias")}</th><th className={`${th} text-right`}>{t("p of the bias")}</th><th className={`${th} text-right`}>{t("95 % band")}</th></tr></thead>
            <tbody>{r.levels.map((l) => <tr key={l.reference} className="border-b border-line-soft last:border-0 font-mono text-body"><td className={`${td} text-right text-ink`}>{num(l.reference, 7)}</td><td className={`${td} text-right`}>{l.n}</td><td className={`${td} text-right`}>{num(l.mean, 7)}</td><td className={`${td} text-right text-ink`}>{num(l.bias)}</td><td className={`${td} text-right`}>{p(l.p)}</td><td className={`${td} text-right`}>{num(l.low)} … {num(l.high)}</td></tr>)}</tbody>
          </table></div>
        </>
      ))}
    </div>
  );
}

const SIGNAL: Record<Signal, string> = { mean: "mean outside the limits", range: "range outside the limits", run: "8 or more means in a row on one side" };

export function StabilityPanel({ routeLang }: { routeLang: SiteLocale }) {
  const text = useMsaText(routeLang);
  const { t, num } = text;
  const [data, setData] = useState("");
  const slow = useDeferredValue(data);
  const read = useMemo(() => (slow.trim() === "" ? null : readChecks(splitTable(slow))), [slow]);
  const r = read && read.checks.length > 0 ? stabilityStudy(read.checks) : null;
  return (
    <div>
      <Source value={data} onChange={setData} example={STABILITY_EXAMPLE} text={text} placeholder={"Day\tx1\tx2\tx3\n11-02\t5.001\t5.002\t5.000\n11-03\t5.000\t5.001\t4.999"}
        hint={t("Measure one reference part two or more times at each check, for example every day. One row per check: a label, then the readings.")} />
      {read && <TextCells n={read.text} text={text} />}
      {r && ("problem" in r ? <Problem note={r.problem} text={text} /> : (
        <>
          <Verdicts verdict={r.verdict} notes={r.notes} text={text} />
          <Facts rows={[[t("Checks × readings"), `${r.checks.length} × ${r.size}`], [t("Overall mean"), num(r.mean, 7)], [t("Control limits of the mean"), `${num(r.lower, 7)} … ${num(r.upper, 7)}`], [t("Mean range"), num(r.meanRange)], [t("Control limits of the range"), `${num(r.rangeLower)} … ${num(r.rangeUpper)}`], [t("Std. dev. of the repeats"), num(r.sd)]]} />
          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <LineChart title={t("Mean of each check")} labels={r.checks.map((c) => c.label)} series={[{ name: t("Mean"), y: r.checks.map((c) => c.mean) }]} levels={[{ y: r.mean, name: t("Overall mean") }, { y: r.lower, name: t("Control limits"), dashed: true }, { y: r.upper, name: t("Control limits"), dashed: true }]} marked={r.checks.map((c) => c.signals.includes("mean") || c.signals.includes("run"))} xName={t("Check")} yName={t("Mean")} text={text} />
            <LineChart title={t("Range of each check")} labels={r.checks.map((c) => c.label)} series={[{ name: t("Range"), y: r.checks.map((c) => c.range) }]} levels={[{ y: r.rangeUpper, name: t("Control limits"), dashed: true }]} fromZero marked={r.checks.map((c) => c.signals.includes("range"))} xName={t("Check")} yName={t("Range")} text={text} />
          </div>
          {r.checks.some((c) => c.signals.length > 0) && <ul className="mt-4 space-y-1 text-sm text-body" data-signals>{r.checks.filter((c) => c.signals.length > 0).map((c, i) => <li key={i}><span className="font-mono text-ink">{c.label}</span>: {c.signals.map((s) => t(SIGNAL[s])).join(", ")}</li>)}</ul>}
        </>
      ))}
    </div>
  );
}

export function AttributePanel({ routeLang }: { routeLang: SiteLocale }) {
  const text = useMsaText(routeLang);
  const { t, say, fix } = text;
  const [data, setData] = useState("");
  const [least, setLeast] = useState("0.75");
  const slow = useDeferredValue(data);
  const read = useMemo(() => (slow.trim() === "" ? null : readDecisions(splitTable(slow))), [slow]);
  const r = read && !("problem" in read) ? attributeStudy(read, amount(least) ?? 0.75) : null;
  const share = (a: Agreement | null) => (a ? `${fix(a.percent, 1)} %` : "–");
  const range = (a: Agreement | null) => (a ? say("{k} of {n}, 95 %: {lo} to {hi}", { k: a.matched, n: a.of, lo: fix(a.low, 0), hi: fix(a.high, 0) }) : "");
  return (
    <div>
      <Source value={data} onChange={setData} example={ATTRIBUTE_EXAMPLE} text={text} placeholder={"Part\tTruth\tKim 1\tKim 2\tLee 1\tLee 2\nP1\t1\t1\t1\t1\t0\nP2\t0\t0\t0\t0\t0"}
        hint={t("Pass or fail for the same parts, several times by several people or stations. Columns: Part, Truth (the right answer), then one column per trial, named like Kim 1, Kim 2. Or one row per decision: Part, Appraiser, Truth, Result. Write 1 and 0, pass and fail, or OK and NOK.")} />
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3"><NumberField label={t("Smallest kappa for OK")} value={least} onChange={setLeast} /></div>
      {read && "problem" in read && <Problem note={read.problem} text={text} />}
      {r && ("problem" in r ? <Problem note={r.problem} text={text} /> : (
        <>
          {r.notes.map((n, i) => <p key={i} className="mt-3 text-sm text-mute">{text.note(n)}</p>)}
          <div className="mt-5 overflow-x-auto rounded-btn border border-line-soft"><table className="w-full text-sm">
            <thead><tr className="border-b border-line-soft"><th className={th}>{t("Appraiser")}</th><th className={th}>{t("Verdict")}</th><th className={`${th} text-right`}>{t("Always right")}</th><th className={`${th} text-right`}>{t("Bad parts passed")}</th><th className={`${th} text-right`}>{t("Good parts rejected")}</th><th className={`${th} text-right`}>{t("Kappa against the truth")}</th><th className={`${th} text-right`}>{t("Same decision every time")}</th></tr></thead>
            <tbody>{r.appraisers.map((a) => (
              <tr key={a.name} className="border-b border-line-soft last:border-0"><td className={`${td} text-ink`}>{a.name}</td><td className={`${td} font-medium ${VERDICT_CLASS[a.verdict]}`}>{a.right ? t(VERDICT_WORD[a.verdict]) : "–"}</td>
                <td className={`${td} text-right`}><span className="font-mono text-ink">{share(a.right)}</span><span className="block text-[11px] text-mute">{range(a.right)}</span></td>
                <td className={`${td} text-right font-mono text-body`}>{a.miss === null ? "–" : `${fix(a.miss, 1)} %`}</td><td className={`${td} text-right font-mono text-body`}>{a.falseAlarm === null ? "–" : `${fix(a.falseAlarm, 1)} %`}</td><td className={`${td} text-right font-mono text-ink`}>{fix(a.kappa, 3)}</td><td className={`${td} text-right`}><span className="font-mono text-body">{share(a.within)}</span><span className="block text-[11px] text-mute">{range(a.within)}</span></td></tr>
            ))}</tbody>
          </table></div>
          <Facts rows={[...r.pairs.map((q): [string, string] => [say("Kappa, {a} and {b}", { a: q.a, b: q.b }), fix(q.kappa, 3)]), ...(r.between ? [[t("All decisions the same"), share(r.between)] as [string, string]] : []), ...(r.allRight ? [[t("All decisions right"), share(r.allRight)] as [string, string]] : []), [t("Fleiss’ kappa, all decisions"), fix(r.fleiss, 3)]]} />
          <p className="mt-3 text-xs text-mute">{t("OK: always right on 90 % of the parts, at most 2 % of the bad passed, at most 5 % of the good rejected, and the kappa above. Marginal: 80 %, 5 %, 10 % and a kappa of 0.4.")}</p>
        </>
      ))}
    </div>
  );
}
