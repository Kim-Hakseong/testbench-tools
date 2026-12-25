// Step sizes for the usual resolutions, calculated here so that they agree with the tool.
import { adcLsb, idealSnr, type AdcSetup } from "@testbench/bench-core";

const HEADS = {
  en: ["Resolution", "Codes", "3.3 V / 2ᴺ", "3.3 V / (2ᴺ − 1)", "5 V / 2ᴺ", "Best SNR"],
  ko: ["분해능", "코드 수", "3.3 V / 2ᴺ", "3.3 V / (2ᴺ − 1)", "5 V / 2ᴺ", "최대 SNR"],
  ja: ["分解能", "コード数", "3.3 V / 2ᴺ", "3.3 V / (2ᴺ − 1)", "5 V / 2ᴺ", "最大 SNR"],
};
const BIT = { en: "-bit", ko: "비트", ja: " ビット" };

function step(volts: number): string {
  const [k, unit] = volts >= 1e-3 ? [1e3, "mV"] : volts >= 1e-6 ? [1e6, "µV"] : [1e9, "nV"];
  return `${(volts * k).toPrecision(5)} ${unit}`;
}

export function AdcResolutions({ locale = "en" }: { locale?: keyof typeof HEADS }) {
  const setup = (bits: number, vref: number, topIsVref: boolean): AdcSetup => ({ bits, vref, topIsVref, coding: "unipolar", quantiser: "round" });
  return (
    <div className="overflow-x-auto rounded-card border border-line-soft">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line-soft text-xs tracking-wide text-mute">
            {HEADS[locale].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2.5 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {[8, 10, 12, 14, 16, 18, 24].map((n) => (
            <tr key={n} className="border-b border-line-soft last:border-0">
              <td className="whitespace-nowrap px-3 py-2 text-body">{n}{BIT[locale]}</td>
              {[(2 ** n).toLocaleString("en-US"), step(adcLsb(setup(n, 3.3, false))), step(adcLsb(setup(n, 3.3, true))), step(adcLsb(setup(n, 5, false))), `${idealSnr(n).toFixed(1)} dB`].map((v, i) => (
                <td key={i} className="whitespace-nowrap px-3 py-2 font-mono text-[13px] text-ink">{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
