// The definitions of MIL-STD-1629A the worksheet uses, each with its page. The
// English wording is the standard's own; it is a public US government document.
import { FMECA_BETA, FMECA_LEVELS, FMECA_SEVERITY } from "@testbench/bench-core/src/fmeca";
import { FMECA_TEXT, type FmecaLang } from "./fmecaText";

const WORDS = {
  en: {
    severity: "Severity classification (General Requirements, 4.4.3, pp. 9–10)",
    level: "Probability of occurrence level (Task 102, 3.1, pp. 102-1 to 102-2)",
    share: "Share of the item’s overall probability of failure in the operating time",
    beta: "Failure effect probability β (Task 102, 3.2.1.2, p. 102-3)",
    effect: "Failure effect",
    value: "β",
    category: "Category",
    meaning: "Definition",
    levelName: "Level",
  },
  ko: {
    severity: "심각도 등급 (General Requirements, 4.4.3, pp. 9–10)",
    level: "발생 확률 수준 (Task 102, 3.1, pp. 102-1 ~ 102-2)",
    share: "작동 시간 동안 품목 전체 고장 확률에서 차지하는 몫",
    beta: "고장 영향 확률 β (Task 102, 3.2.1.2, p. 102-3)",
    effect: "고장 영향",
    value: "β",
    category: "등급",
    meaning: "정의",
    levelName: "수준",
  },
};

/** Translations of the four definitions; the English text is the one that counts. */
const SEVERITY_KO = {
  I: "사망 또는 무기 체계(항공기, 전차, 미사일, 함정 등)의 상실을 일으킬 수 있는 고장.",
  II: "중상, 큰 재산 피해, 또는 임무 실패로 이어지는 큰 시스템 손상을 일으킬 수 있는 고장.",
  III: "경상, 작은 재산 피해, 또는 지연·가용도 상실·임무 저하로 이어지는 작은 시스템 손상을 일으킬 수 있는 고장.",
  IV: "부상, 재산 피해, 시스템 손상을 일으킬 만큼 심각하지 않지만 계획에 없던 정비나 수리가 필요한 고장.",
};
const BETA_KO = ["실제 손실", "손실 가능성 높음", "손실 가능", "영향 없음"];

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-mute">
          <tr>{head.map((h) => <th key={h} scope="col" className="py-1 pr-4 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-t border-line-soft align-top">
              {r.map((c, i) => <td key={i} className={`py-1.5 pr-4 ${i ? "" : "whitespace-nowrap text-ink"}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FmecaDefinitions({ lang = "en" }: { lang?: FmecaLang }) {
  const w = WORDS[lang];
  const t = FMECA_TEXT[lang];
  return (
    <div className="space-y-4">
      <h3 className="text-sm font-medium text-ink">{w.severity}</h3>
      <Table head={[w.category, w.meaning]} rows={FMECA_SEVERITY.map((c) => [`${c.id} ${lang === "ko" ? `${t.severities[c.id]} (${c.name})` : c.name}`, lang === "ko" ? `${SEVERITY_KO[c.id]} — “${c.text}”` : c.text])} />
      <h3 className="text-sm font-medium text-ink">{w.beta}</h3>
      <Table head={[w.effect, w.value]} rows={FMECA_BETA.map((b, i) => [lang === "ko" ? `${BETA_KO[i]} (${b.effect})` : b.effect, b.value])} />
      <h3 className="text-sm font-medium text-ink">{w.level}</h3>
      <Table head={[w.levelName, w.share]} rows={FMECA_LEVELS.map((l) => [`${l.id} ${lang === "ko" ? `${t.levels[l.id]} (${l.name})` : l.name}`, l.share])} />
    </div>
  );
}
