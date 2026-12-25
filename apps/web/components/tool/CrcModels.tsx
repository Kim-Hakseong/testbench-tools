// The CRC models of the catalogue as a table, with the check value of each over
// "123456789". Rendered on the server: it is text, not a control.
import { asciiToBytes, crcLabel, crcWide, WIDE_CRC_PRESETS } from "@testbench/bench-core";

const HEADS = {
  en: ["Model", "Polynomial", "Start", "Reflected", "Final XOR", "Check"],
  ko: ["모델", "다항식", "초기값", "반전", "최종 XOR", "확인값"],
  de: ["Modell", "Polynom", "Startwert", "gespiegelt", "End-XOR", "Prüfwert"],
  ja: ["モデル", "生成多項式", "初期値", "ビット反転", "最終 XOR", "チェック値"],
};
const YES = { en: "yes", ko: "예", de: "ja", ja: "あり" }, NO = { en: "no", ko: "아니요", de: "nein", ja: "なし" };

export function CrcModels({ width, poly, locale = "en" }: { width?: number; poly?: number; locale?: keyof typeof HEADS }) {
  const check = asciiToBytes("123456789");
  const rows = WIDE_CRC_PRESETS.filter((p) => (!width || p.width === width) && (!poly || p.poly === BigInt(poly))).sort((a, b) => a.width - b.width);
  const hex = (n: bigint, w: number) => `0x${n.toString(16).toUpperCase().padStart(Math.ceil(w / 4), "0")}`;
  return (
    <div className="overflow-x-auto rounded-card border border-line-soft">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line-soft text-xs uppercase tracking-wide text-mute">
            {HEADS[locale].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2.5 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.name} className="border-b border-line-soft last:border-0">
              <td className="px-3 py-2 text-body">{crcLabel(p.name)}</td>
              <td className="px-3 py-2 font-mono text-[13px] text-ink">{hex(p.poly, p.width)}</td>
              <td className="px-3 py-2 font-mono text-[13px] text-ink">{hex(p.init, p.width)}</td>
              <td className="px-3 py-2 text-mute">{p.refin ? YES[locale] : NO[locale]}</td>
              <td className="px-3 py-2 font-mono text-[13px] text-ink">{hex(p.xorout, p.width)}</td>
              <td className="px-3 py-2 font-mono text-[13px] text-ink">{hex(crcWide(check, p), p.width)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
