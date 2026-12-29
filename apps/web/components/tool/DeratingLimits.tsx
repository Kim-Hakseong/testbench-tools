// Every limit the derating check uses, written out from the same numbers it
// computes with, with the table and page of NASA EEE-INST-002 for each.

import {
  CAPACITORS, CERAMIC_LOW_VOLTAGE, CONNECTORS, CRYSTALS, DERATING_SOURCES, DIODES, FILTERS, FUSES, FUSE_EXTRA, HEATERS, HYBRID_CASE, MAGNETICS,
  MICROCIRCUITS, OSCILLATORS, PEMS, POWER_MOSFETS, RELAYS, RESISTORS, SWITCHES, THERMISTORS, TJ_CAPS, TRANSISTORS, WIRE_AMBIENT_MAX, WIRE_CURRENTS,
  WIRE_INSULATION, type DeratingSourceId,
} from "@testbench/bench-core/src/derating";

type Lang = "en" | "ko";

interface Group {
  source: DeratingSourceId;
  name: string;
  lines: string[];
}

function groups(lang: Lang): Group[] {
  const w = <T,>(en: T, ko: T) => (lang === "ko" ? ko : en);
  const tj = (factor: number, cap: { max: number; below: number } | null) =>
    cap
      ? w(`Tj ≤ ${factor} × maximum, and ≤ ${cap.max} °C, and ≤ maximum − ${cap.below} °C`, `Tj ≤ 최대값 × ${factor}, ${cap.max} °C 이하, (최대값 − ${cap.below} °C) 이하`)
      : w(`Tj ≤ ${factor} × maximum`, `Tj ≤ 최대값 × ${factor}`);
  const x = (name: string, factor: number) => `${name} × ${factor}`;
  const [v, a, p] = [w("voltage", "전압"), w("current", "전류"), w("power", "전력")];
  const d = DIODES;
  const cap = (name: string, row: { factor: number; maxC: number; high?: { factor: number; maxC: number } }, note = "") =>
    `${name}: ${x(v, row.factor)} (≤ ${row.maxC} °C)${row.high ? `; ${x(v, row.high.factor)} (≤ ${row.high.maxC} °C)` : ""}${note}`;

  return [
    {
      source: "capacitor", name: w("Capacitors (DC plus peak ripple)", "커패시터 (직류 + 리플 피크)"),
      lines: [
        cap(w("Ceramic CCR, CKS, CKR, CDR", "세라믹 CCR, CKS, CKR, CDR"), CAPACITORS.ceramic),
        w(`CCR, CKR, CDR below ${CERAMIC_LOW_VOLTAGE.appliedBelow} V applied: rated at least ${CERAMIC_LOW_VOLTAGE.ratedAtLeast} V (flagged, not failed)`,
          `CCR, CKR, CDR 에 ${CERAMIC_LOW_VOLTAGE.appliedBelow} V 미만을 걸 때: 정격 ${CERAMIC_LOW_VOLTAGE.ratedAtLeast} V 이상 (알림만 표시)`),
        cap(w("Glass CYR", "유리 CYR"), CAPACITORS.glass),
        cap(w("Plastic film CRH, CHS", "플라스틱 필름 CRH, CHS"), CAPACITORS.film),
        cap(w("Foil tantalum", "박 탄탈"), CAPACITORS["tantalum-foil"]),
        cap(w("Wet slug tantalum", "습식 탄탈"), CAPACITORS["tantalum-wet"], w(", linear between 70 and 110 °C", ", 70–110 °C 는 직선 경감")),
        cap(w("Solid tantalum", "고체 탄탈"), CAPACITORS["tantalum-solid"]),
      ],
    },
    {
      source: "resistor", name: w("Resistors: power factor, T1 / T2 / T3 (°C); voltage", "저항: 전력 계수, T1 / T2 / T3 (°C); 전압"),
      lines: [
        ...RESISTORS.map((r) => `${r.style}: ${x(p, r.power)}, ${r.t1 ?? w("maker", "제조사")} / ${r.t2 ?? w("note 3", "주 3")} / ${r.t3 ?? w("maker", "제조사")}`),
        w("All rows: voltage ≤ the lesser of 0.8 × rated and √(derated power × resistance). Power falls in a straight line from T1 to zero at T2.",
          "모든 행: 전압 ≤ 정격 × 0.8 과 √(경감 전력 × 저항) 중 낮은 값. 전력은 T1 부터 T2 의 0 까지 직선으로 줄어듭니다."),
      ],
    },
    {
      source: "diode", name: w("Diodes", "다이오드"),
      lines: [
        `${w("Rectifier, switching, PIN, Schottky, thyristor", "정류·스위칭·PIN·쇼트키·사이리스터")}: ${x("PIV", d.general.piv)}, ${x(w("surge current", "서지 전류"), d.general.surgeCurrent)}, ${x(w("forward current", "순전류"), d.general.forwardCurrent)}, ${tj(d.general.tj, TJ_CAPS.diode)}`,
        `${w("Varactor", "바랙터")}: ${x(p, d.varactor.power)}, ${x(w("reverse voltage", "역전압"), d.varactor.reverseVoltage)}, ${x(w("forward current", "순전류"), d.varactor.forwardCurrent)}, ${tj(d.varactor.tj, TJ_CAPS.diode)}`,
        `${w("Voltage regulator", "정전압")}: ${x(p, d.regulator.power)}, ${x(w("zener current", "제너 전류"), d.regulator.zenerCurrent)}, ${tj(d.regulator.tj, TJ_CAPS.diode)}`,
        `${w("Voltage reference", "기준 전압")}: ${tj(d.reference.tj, TJ_CAPS.diode)} (${w("zener current: N/A", "제너 전류: N/A")})`,
        `${w("Zener voltage suppressor", "제너 전압 억제")}: ${x(p, d.tvs.power)}, ${tj(d.tvs.tj, TJ_CAPS.diode)}`,
        `${w("Bidirectional voltage suppressor", "양방향 전압 억제")}: ${x(p, d["tvs-bidirectional"].power)}, ${tj(d["tvs-bidirectional"].tj, null)}`,
        `${w("FET current regulator", "FET 정전류")}: ${x(w("peak operating voltage", "최대 동작 전압"), d["current-regulator"].peakVoltage)}, ${tj(d["current-regulator"].tj, TJ_CAPS.diode)}`,
      ],
    },
    {
      source: "transistor", name: w("Transistors", "트랜지스터"),
      lines: [
        `${w("All", "전체")}: ${x(p, TRANSISTORS.power)}, ${x(a, TRANSISTORS.current)}, ${x(v, TRANSISTORS.voltage)}, ${tj(TRANSISTORS.tj, TJ_CAPS.transistor)}`,
        `${w("Power MOSFETs also", "전력 MOSFET 추가")}: ${x(w("gate to source voltage", "게이트-소스 전압"), POWER_MOSFETS.gateSource)}, ${x(w("source to drain voltage", "소스-드레인 전압"), POWER_MOSFETS.sourceDrain)}, ${tj(POWER_MOSFETS.tj, TJ_CAPS.transistor)}`,
      ],
    },
    {
      source: "pem", name: w("Plastic encapsulated microcircuits", "플라스틱 봉지 IC"),
      lines: (["digital", "linear"] as const).map((k) => {
        const r = PEMS[k];
        return `${k === "digital" ? w("Digital", "디지털") : w("Linear / mixed signal", "선형·혼성")}: ${w("supply", "전원")} ≤ Vnom + ${r.supplyStep} × (Vmax − Vnom)${r.inputVoltage ? `, ${x(w("input voltage", "입력 전압"), r.inputVoltage)}` : ""}, Tj ≤ ${w("the lesser of", "")} ${r.tj} × ${w("maximum and", "최대값과")} ${r.tjMax} °C${w("", " 중 낮은 값")}, ${x(w("output current", "출력 전류"), r.outputCurrent)}, ${x(w("frequency", "주파수"), r.frequency)}`;
      }).concat(w(`Power devices: also ≤ ${TJ_CAPS.pemPower.max} °C and ≤ rating − ${TJ_CAPS.pemPower.below} °C`, `전력 소자: ${TJ_CAPS.pemPower.max} °C 이하, (정격 − ${TJ_CAPS.pemPower.below} °C) 이하도 적용`)),
    },
    {
      source: "microcircuit", name: w("Monolithic microcircuits (hermetic)", "모놀리식 IC (기밀 봉지)"),
      lines: (["digital", "linear"] as const).map((k) => {
        const r = MICROCIRCUITS[k];
        return `${k === "digital" ? w("Digital", "디지털") : w("Linear", "선형")}: ${x(w("supply and input voltage", "전원·입력 전압"), r.supply)}, ${x(p, r.power)}, ${tj(r.tj, TJ_CAPS.microcircuit)}, ${x(w("output current", "출력 전류"), r.outputCurrent)}, ${x(w("clock", "클럭"), r.clock)}`;
      }).concat(w(
        `Voltage regulators: ${x("VIN − VOUT", MICROCIRCUITS.regulatorDifferential)}. Devices below ${MICROCIRCUITS.lowVoltageBelow} V: the maker's recommended operating conditions.`,
        `전압 레귤레이터: ${x("VIN − VOUT", MICROCIRCUITS.regulatorDifferential)}. ${MICROCIRCUITS.lowVoltageBelow} V 미만 소자: 제조사 권장 동작 조건.`)),
    },
    {
      source: "hybrid", name: w("Hybrid microcircuits", "하이브리드 IC"),
      lines: [w(`Case temperature ≤ the lower of ${HYBRID_CASE.factor} × maximum rated and ${HYBRID_CASE.max} °C`, `케이스 온도 ≤ 최대 정격 × ${HYBRID_CASE.factor} 과 ${HYBRID_CASE.max} °C 중 낮은 값`)],
    },
    { source: "crystal", name: w("Crystals (one of the two)", "수정 진동자 (둘 중 하나)"), lines: [x(a, CRYSTALS.current), x(p, CRYSTALS.power)] },
    {
      source: "oscillator", name: w("Crystal oscillators", "수정 발진기"),
      lines: (["digital", "linear"] as const).map((k) => `${k === "digital" ? w("Digital", "디지털") : w("Linear", "선형")}: ${x(w("supply", "전원"), OSCILLATORS[k].supply)}, ${tj(OSCILLATORS[k].tj, TJ_CAPS.oscillator)}, ${x(w("output current", "출력 전류"), OSCILLATORS[k].outputCurrent)}`),
    },
    {
      source: "magnetics", name: w("Inductors and transformers (temperature = ambient + rise + 10 °C)", "인덕터·트랜스 (온도 = 주위 + 상승 + 10 °C)"),
      lines: [
        ...MAGNETICS.classes.map((c) => w(`${c.rated} °C class: ≤ ${c.derated} °C`, `${c.rated} °C 등급: ${c.derated} °C 이하`)),
        w(`Class C (above 125 °C): maximum − ${MAGNETICS.classCBelow} °C. Other ratings: ${MAGNETICS.otherFactor} × maximum.`, `C 등급(125 °C 초과): 최대값 − ${MAGNETICS.classCBelow} °C. 그 밖의 정격: 최대값 × ${MAGNETICS.otherFactor}.`),
        x(w("voltage (of the dielectric withstanding voltage)", "전압 (내전압 기준)"), MAGNETICS.voltage),
      ],
    },
    {
      source: "filter", name: w("Filters (rated operating values)", "필터 (정격 동작값)"),
      lines: [x(a, FILTERS.current), x(v, FILTERS.voltage), w(`Ambient ≤ the lesser of ${FILTERS.ambientMax} °C and maximum rated − ${FILTERS.ambientBelow} °C`, `주위 온도 ≤ ${FILTERS.ambientMax} °C 와 (최대 정격 − ${FILTERS.ambientBelow} °C) 중 낮은 값`)],
    },
    {
      source: "fuse", name: w("Fuses, cartridge style (rating: current factor)", "퓨즈, 카트리지형 (정격: 전류 계수)"),
      lines: [
        [...FUSES].sort((m, n) => n[0] - m[0]).map(([amps, f]) => `${amps} A: ${f}`).join(", "),
        w(`Less ${FUSE_EXTRA.perDegree * 100} points per °C of fuse body above ${FUSE_EXTRA.above} °C. Fuses rated ${FUSE_EXTRA.arcRatedVoltage} V: ≤ ${FUSE_EXTRA.arcLimit} V.`,
          `퓨즈 몸체가 ${FUSE_EXTRA.above} °C 를 넘으면 1 °C 마다 ${FUSE_EXTRA.perDegree * 100} %p 를 더 뺍니다. 정격 ${FUSE_EXTRA.arcRatedVoltage} V 퓨즈: ${FUSE_EXTRA.arcLimit} V 이하.`),
      ],
    },
    {
      source: "heater", name: w("Heaters", "히터"),
      lines: [w("Current and voltage within the maker's recommendation", "전류·전압은 제조사 권장 범위"), w(`Ambient ≤ the lesser of ${HEATERS.ambientMax} °C and maximum rated − ${HEATERS.ambientBelow} °C`, `주위 온도 ≤ ${HEATERS.ambientMax} °C 와 (최대 정격 − ${HEATERS.ambientBelow} °C) 중 낮은 값`)],
    },
    {
      source: "relay", name: w("Relay contacts: rated × T × R × L", "릴레이 접점: 정격 × T × R × L"),
      lines: [
        `T: ${RELAYS.temperature.map((r) => `${r.from}…${r.to} °C ${r.factor}`).join(", ")}`,
        `R (${w("cycles per hour", "시간당 횟수")}): >10 ${RELAYS.rate.over10}, 1–10 ${RELAYS.rate.from1to10}, <1 ${RELAYS.rate.under1}`,
        `L: ${w("on 0–500 ms", "0–500 ms 통전")} ${RELAYS.load.switching}, ${w("carry only", "통전만")} ${RELAYS.load.carry}, ${w("other", "그 밖")} ${RELAYS.load.other}`,
        w("Surges over the derated current: up to 10 µs, ≤ 4 × rated; longer, Imax² × t ≤ 16 × rated² × 10⁻⁵ A²s. The coil is not derated.", "경감 전류를 넘는 서지: 10 µs 이하는 정격의 4배 이하, 그보다 길면 Imax² × t ≤ 16 × 정격² × 10⁻⁵ A²s. 코일은 경감하지 않습니다."),
      ],
    },
    {
      source: "switch", name: w("Switch contacts: 0–85 °C / above 85 °C", "스위치 접점: 0–85 °C / 85 °C 초과"),
      lines: ([["military", w("rated for the load", "해당 부하 정격 있음")], ["commercial", w("resistive rating only", "저항 부하 정격만")]] as const).map(([k, name]) =>
        `${name}: ${(["resistive", "inductive", "capacitive"] as const).map((l, i) => `${[w("resistive", "저항"), w("inductive/motor", "유도·모터"), w("capacitive/lamp", "용량·램프")][i]} ${SWITCHES[k][l][0]} / ${SWITCHES[k][l][1]}`).join(", ")}`),
    },
    {
      source: "connector", name: w("Connectors", "커넥터"),
      lines: [
        w(`Voltage ≤ the lower of ${CONNECTORS.dielectricTest} × dielectric withstanding test voltage and ${CONNECTORS.workingVoltage} × rated working voltage`,
          `전압 ≤ 내전압 시험 전압 × ${CONNECTORS.dielectricTest} 과 정격 사용 전압 × ${CONNECTORS.workingVoltage} 중 낮은 값`),
        w(`Ambient ≤ rated maximum − ${CONNECTORS.temperatureMargin} °C. Contact current: the wire table for the conductor size (ambient ≤ ${WIRE_AMBIENT_MAX} °C).`, `주위 온도 ≤ 정격 최대값 − ${CONNECTORS.temperatureMargin} °C. 접점 전류: 도체 굵기의 전선 표 (주위 ${WIRE_AMBIENT_MAX} °C 이하).`),
      ],
    },
    {
      source: "thermistor", name: w("Thermistors, self-heating", "서미스터, 자기 발열"),
      lines: [`PTC: ${x(p, THERMISTORS.ptcPower)}`, w(`NTC: case ≤ ${THERMISTORS.ntcCaseMax} °C`, `NTC: 케이스 ${THERMISTORS.ntcCaseMax} °C 이하`)],
    },
    {
      source: "wire", name: w(`Wire: AWG single / bundled, A (200 °C wire, ambient ≤ ${WIRE_AMBIENT_MAX} °C, hard vacuum)`, `전선: AWG 단선 / 다발, A (200 °C 전선, 주위 ${WIRE_AMBIENT_MAX} °C 이하, 고진공)`),
      lines: [
        WIRE_CURRENTS.map(([awg, one, many]) => `${awg}: ${one} / ${many}`).join(", "),
        `${w("Wire temperature rating", "전선 온도 정격")}: ${Object.entries(WIRE_INSULATION).map(([c, f]) => `${c} °C × ${f}`).join(", ")}`,
      ],
    },
  ];
}

export function DeratingLimits({ lang = "en" }: { lang?: Lang }) {
  return (
    <div className="space-y-2">
      {groups(lang).map((g) => {
        const s = DERATING_SOURCES[g.source];
        return (
          <details key={g.source} className="rounded-btn border border-line-soft px-3 py-2" data-limits={g.source}>
            <summary className="cursor-pointer text-sm text-ink">
              {g.name} <span className="font-mono text-xs text-mute">· Section {s.section}, {s.table.replace(/ \(.*/, "")}, {lang === "ko" ? "쪽" : "page"} {s.page}</span>
            </summary>
            <ul className="mt-2 space-y-1 break-words font-mono text-xs text-body">
              {g.lines.map((l) => <li key={l}>{l}</li>)}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
