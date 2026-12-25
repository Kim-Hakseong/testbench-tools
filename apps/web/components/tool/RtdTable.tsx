// The Pt100 characteristic of DIN EN 60751 as a German table, calculated with the tool's own functions.
import { rtdOhms, rtdTolerance } from "@testbench/bench-core";

const STEPS = [-200, -150, -100, -50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 120, 140, 160, 180, 200, 250, 300, 350, 400, 500, 600, 700, 800, 850];
const de = (v: number, digits: number) => v.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function RtdTable() {
  return (
    <div className="max-h-[32rem] overflow-auto rounded-card border border-line-soft" tabIndex={0} role="region" aria-label="Pt100-Tabelle">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line-soft text-xs tracking-wide text-mute">
            {["Temperatur", "Pt100", "Pt1000", "Klasse B"].map((h) => <th key={h} className="whitespace-nowrap px-4 py-2.5 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {STEPS.map((t) => (
            <tr key={t} className="border-b border-line-soft font-mono text-[13px] last:border-0">
              <td className="whitespace-nowrap px-4 py-2 text-body">{t < 0 ? `−${-t}` : t} °C</td>
              <td className="whitespace-nowrap px-4 py-2 text-ink">{de(rtdOhms(t)!, 2)} Ω</td>
              <td className="whitespace-nowrap px-4 py-2 text-body">{de(rtdOhms(t, 1000)!, 1)} Ω</td>
              <td className="whitespace-nowrap px-4 py-2 text-mute">± {de(rtdTolerance(t, "B"), 2)} °C</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
