import { describe, expect, it } from "vitest";
import {
  DERATING_CATEGORIES, DERATING_CHOICES, DERATING_INPUTS, deratingNumber, relayTemperatureFactor, screenDerating,
  type DeratingCategory, type DeratingCheckId, type DeratingInputs,
} from "./derating";
import * as T from "./deratingtables";
import second from "../vectors/derating-reread.json";

type Entry = (typeof second.entries)[number];

/** What deratingtables.ts holds for one entry of the second reading; undefined when the entry has no counterpart. */
function ours(e: Entry): number | undefined {
  const part = e.part_type.toLowerCase();
  const what = e.parameter.toLowerCase();
  const n = e.limit;
  switch (e.section) {
    case "C1": {
      const type = part.startsWith("ceramic") ? "ceramic" : part.startsWith("glass") ? "glass" : part.startsWith("plastic") ? "film"
        : part.includes("foil") ? "tantalum-foil" : part.includes("wet") ? "tantalum-wet" : "tantalum-solid";
      const row: { factor: number; maxC: number; high?: { factor: number; maxC: number } } = T.CAPACITORS[type];
      if (what === "voltage") return n === row.high?.factor ? row.high.factor : row.factor;
      if (what === "temperature") return n === row.high?.maxC ? row.high.maxC : row.maxC;
      if (what === "minimum voltage rating") return T.CERAMIC_LOW_VOLTAGE.ratedAtLeast;
      return undefined;
    }
    case "C2":
      if (what === "operating voltage") return n === 25 ? T.CONNECTORS.dielectricTest * 100 : T.CONNECTORS.workingVoltage * 100;
      return what === "temperature" ? T.CONNECTORS.temperatureMargin : undefined;
    case "C3":
      return what === "current" ? T.CRYSTALS.current : T.CRYSTALS.power;
    case "C4": {
      const row = T.OSCILLATORS[part.includes("linear") ? "linear" : "digital"];
      if (what === "voltage") return row.supply;
      if (what === "junction temperature") return e.unit === "factor" ? row.tj : e.unit === "degC" ? T.TJ_CAPS.oscillator.max : T.TJ_CAPS.oscillator.below;
      return what === "output current" ? row.outputCurrent : undefined;
    }
    case "F2":
      if (what === "current") return T.FILTERS.current;
      if (what === "voltage") return T.FILTERS.voltage;
      return e.unit === "degC" ? T.FILTERS.ambientMax : T.FILTERS.ambientBelow;
    case "F3": {
      if (what === "voltage") return T.FUSE_EXTRA.arcLimit;
      if (what.includes("additional")) return T.FUSE_EXTRA.perDegree * 100;
      const [, whole, , over, under] = /style, (\d+)(-(\d)\/(\d))? a$/.exec(part) ?? /style, ()()()()(?:)/.exec(part)!;
      const fraction = /style, (\d+)\/(\d+) a$/.exec(part);
      const amps = fraction ? Number(fraction[1]) / Number(fraction[2]) : Number(whole) + (over ? Number(over) / Number(under) : 0);
      const row = T.FUSES.find((f) => f[0] === amps);
      return row && row[1] * 100;
    }
    case "H1":
      return e.unit === "degC" ? T.HEATERS.ambientMax : T.HEATERS.ambientBelow;
    case "M1": {
      if (what === "operating voltage") return T.MAGNETICS.voltage * 100;
      if (part.includes("custom")) return T.MAGNETICS.otherFactor;
      if (e.unit === "degC below maximum temperature") return T.MAGNETICS.classCBelow;
      return T.MAGNETICS.classes.find((c) => e.condition.includes(`+${c.rated} °C`))?.derated;
    }
    case "M2":
      return e.unit === "percent" ? T.HYBRID_CASE.factor * 100 : T.HYBRID_CASE.max;
    case "M3": {
      if (part.includes("regulator")) return T.MICROCIRCUITS.regulatorDifferential;
      const row = T.MICROCIRCUITS[part.includes("linear") ? "linear" : "digital"];
      if (what === "junction temperature") return e.unit === "factor" ? row.tj : e.unit === "degC" ? T.TJ_CAPS.microcircuit.max : T.TJ_CAPS.microcircuit.below;
      return ({ voltage: row.supply, power: row.power, "output current": row.outputCurrent, "clock frequency": row.clock } as Record<string, number>)[what];
    }
    case "M4": {
      if (part.includes("power devices")) return e.unit === "degC" ? T.TJ_CAPS.pemPower.max : T.TJ_CAPS.pemPower.below;
      const row = T.PEMS[part.includes("linear") ? "linear" : "digital"];
      if (what === "junction temperature") return e.unit === "factor" ? row.tj : row.tjMax;
      return ({ "supply voltage": row.supplyStep, "input voltage": row.inputVoltage ?? undefined, "output current": row.outputCurrent, "operating frequency": row.frequency } as Record<string, number | undefined>)[what];
    }
    case "R1": {
      const temperature = /range ([+-]\d+) °c/i.exec(e.condition);
      if (what.includes("(t,")) return T.RELAYS.temperature.find((x) => x.from === Number(temperature?.[1]))?.factor;
      if (what.includes("(l,")) return n === 1 ? T.RELAYS.load.switching : n === 1.5 ? T.RELAYS.load.carry : T.RELAYS.load.other;
      if (what.includes("(r,")) return e.condition.includes(">10") ? T.RELAYS.rate.over10 : e.condition.includes("1 to 10") ? T.RELAYS.rate.from1to10 : T.RELAYS.rate.under1;
      if (what === "transient surge current") return T.RELAYS.surge.factor;
      return what === "transient surge i2t" ? T.RELAYS.surge.i2 : undefined;
    }
    case "R2": {
      const row = T.RESISTORS.find((r) => part === r.style.toLowerCase() || part.startsWith(`${r.style.toLowerCase()} -`));
      if (!row) return undefined;
      if (what === "power") return row.power;
      if (what === "voltage") return row.voltage;
      const key = what.includes("t1 (") ? row.t1 : what.includes("t2 (") ? row.t2 : what.includes("t3 (") ? row.t3 : null;
      return key ?? undefined;
    }
    case "S1": {
      if (e.pdf_page === 271) {
        if (e.unit === "degC") return T.TJ_CAPS.transistor.max;
        if (e.unit === "degC below maximum rating") return T.TJ_CAPS.transistor.below;
        const row: Record<string, number> = part.includes("mosfets") && !part.includes("all")
          ? { "gate to source voltage": T.POWER_MOSFETS.gateSource, "source to drain voltage": T.POWER_MOSFETS.sourceDrain, "junction temperature": T.POWER_MOSFETS.tj }
          : { power: T.TRANSISTORS.power, current: T.TRANSISTORS.current, voltage: T.TRANSISTORS.voltage, "junction temperature": T.TRANSISTORS.tj };
        return row[what];
      }
      if (e.unit === "degC") return T.TJ_CAPS.diode.max;
      if (e.unit === "degC below maximum rating") return T.TJ_CAPS.diode.below;
      const kind = part.includes("general") ? "general" : part.includes("varactor") ? "varactor" : part.includes("voltage regulator") ? "regulator"
        : part.includes("reference") ? "reference" : part.includes("zener voltage suppressor") ? "tvs" : part.includes("bidirectional") ? "tvs-bidirectional" : "current-regulator";
      const row = T.DIODES[kind] as unknown as Record<string, number>;
      const key: Record<string, string> = {
        "piv (voltage)": "piv", "surge current": "surgeCurrent", "forward current": "forwardCurrent", "junction temperature": "tj", power: "power",
        "power dissipation": "power", "reverse voltage": "reverseVoltage", "zener current": "zenerCurrent", "peak operating voltage": "peakVoltage",
      };
      return row[key[what]!];
    }
    case "S2": {
      if (e.unit === "degC") return T.SWITCHES.highC;
      const kind = part.includes("military") ? T.SWITCHES.military : T.SWITCHES.commercial;
      const load = part.includes("resistive load") ? "resistive" : part.includes("inductive") ? "inductive" : "capacitive";
      return kind[load][e.condition.includes("above") ? 1 : 0] * 100;
    }
    case "T1":
      if (e.unit === "percent") return T.THERMISTORS.ptcPower * 100;
      return e.unit === "degC" ? T.THERMISTORS.ntcCaseMax : undefined;
    case "W1": {
      if (e.unit === "degC") return T.WIRE_AMBIENT_MAX;
      if (e.unit === "percent") return T.WIRE_INSULATION[/^(\d+)/.exec(part)![1] as keyof typeof T.WIRE_INSULATION] * 100;
      const row = T.WIRE_CURRENTS.find((w) => part.startsWith(`wire awg ${w[0]},`));
      return row && row[part.includes("bundled wire") ? 2 : 1];
    }
    default:
      return undefined;
  }
}

/** Figures of the second reading that no check uses, and why. */
const NOT_USED: Record<string, string> = {
  "C1 minimum effective series resistance": "per volt of which voltage is not said; shown to the reader as a note",
  "C4 voltage (VIN - VOUT)": "a voltage regulator is not an oscillator; the microcircuit table prints the same 0.9 for it",
  "M1 temperature (maximum operating, not derated)": "a rating of one specification, not a derating",
  "T1 power (dissipation constant increase)": "the rule cannot be read with certainty; left out, and the line says so",
};

describe("EEE-INST-002 tables", () => {
  it("every figure of the second reading is the figure of the first", () => {
    const skipped = new Set<string>();
    let compared = 0;
    for (const e of second.entries) {
      if (e.limit === null) continue;
      const key = `${e.section} ${e.parameter}`;
      if (NOT_USED[key]) {
        skipped.add(key);
        continue;
      }
      expect(ours(e), `${e.section} | ${e.part_type} | ${e.parameter}`).toBeCloseTo(e.limit, 12);
      compared++;
    }
    expect([...skipped].sort()).toEqual(Object.keys(NOT_USED).sort());
    expect(compared).toBe(272);
  });

  it("every row of the first reading is in the second", () => {
    const count = (section: string, test: (e: Entry) => boolean = () => true) => second.entries.filter((e) => e.section === section && e.limit !== null && test(e)).length;
    expect(count("R2", (e) => e.parameter === "power")).toBe(T.RESISTORS.length);
    expect(count("R2", (e) => e.parameter === "voltage")).toBe(T.RESISTORS.length);
    for (const key of ["t1", "t2", "t3"] as const) expect(count("R2", (e) => e.parameter.includes(`${key.toUpperCase()} (`))).toBe(T.RESISTORS.filter((r) => r[key] !== null).length);
    expect(count("F3", (e) => e.parameter === "current")).toBe(T.FUSES.length);
    expect(count("W1", (e) => e.unit === "A")).toBe(T.WIRE_CURRENTS.length * 2);
    expect(count("W1", (e) => e.unit === "percent")).toBe(Object.keys(T.WIRE_INSULATION).length - 1);
    expect(count("R1", (e) => e.parameter.includes("(T,"))).toBe(T.RELAYS.temperature.length);
    expect(count("M1", (e) => e.parameter === "temperature (derated operating)" && e.unit === "degC")).toBe(T.MAGNETICS.classes.length);
    expect(count("S2", (e) => e.unit === "percent")).toBe(12);
  });

  it("both readings put each table on the same page", () => {
    for (const source of Object.values(T.DERATING_SOURCES)) {
      const found = second.entries.find((e) => e.section === source.section && e.pdf_page === source.pdfPage);
      expect(found?.printed_page, source.section).toBe(`Page ${source.page}`);
    }
  });

  it("the printed T2 of each resistor style follows note 3", () => {
    for (const r of T.RESISTORS) if (r.t1 !== null && r.t2 !== null) expect(Math.round(r.power * (r.t3! - r.t1) + r.t1), r.style).toBe(r.t2);
  });
});

/** [name, category, check, inputs, limit]: the input named last is tried at the limit, a hair above and a hair below. */
type Edge = [string, DeratingCategory, DeratingCheckId, DeratingInputs, keyof DeratingInputs, number];

const EDGES: Edge[] = [
  ["C1 ceramic", "cap-ceramic", "voltage", { v_rated: "16", temp: "25" }, "v_applied", 9.6],
  ["C1 ceramic maximum ambient", "cap-ceramic", "temperature", {}, "temp", 110],
  ["C1 glass", "cap-glass", "voltage", { v_rated: "100", temp: "25" }, "v_applied", 50],
  ["C1 film maximum ambient", "cap-film", "temperature", {}, "temp", 85],
  ["C1 foil", "cap-tantalum-foil", "voltage", { v_rated: "50", temp: "70" }, "v_applied", 25],
  ["C1 wet slug at 70", "cap-tantalum-wet", "voltage", { v_rated: "50", temp: "70" }, "v_applied", 30],
  ["C1 wet slug half way", "cap-tantalum-wet", "voltage", { v_rated: "50", temp: "90" }, "v_applied", 25],
  ["C1 wet slug at 110", "cap-tantalum-wet", "voltage", { v_rated: "50", temp: "110" }, "v_applied", 20],
  ["C1 solid to 70", "cap-tantalum-solid", "voltage", { v_rated: "25", temp: "70" }, "v_applied", 12.5],
  ["C1 solid above 70", "cap-tantalum-solid", "voltage", { v_rated: "25", temp: "70.1" }, "v_applied", 7.5],
  ["C2 voltage by working rating", "connector", "voltage", { v_rated: "400", dwv: "1300" }, "v_applied", 300],
  ["C2 voltage by test voltage", "connector", "voltage", { v_rated: "600", dwv: "1000" }, "v_applied", 250],
  ["C2 temperature", "connector", "temperature", { temp_rated: "125" }, "temp", 100],
  ["C2 contact as bundled 20 AWG", "connector", "current", { awg: "20" }, "i_applied", 3.7],
  ["C3 current", "crystal", "current", { i_rated: "2" }, "i_applied", 1],
  ["C3 power", "crystal", "power", { derate_by: "power", p_rated: "4" }, "p_applied", 1],
  ["C4 digital supply", "oscillator-digital", "supply", { v_rated: "6" }, "v_applied", 5.4],
  ["C4 linear junction", "oscillator-linear", "junction", { tj_rated: "120" }, "tj_applied", 80],
  ["C4 junction cap", "oscillator-digital", "junction", { tj_rated: "175" }, "tj_applied", 110],
  ["F2 voltage", "filter", "voltage", { v_rated: "50" }, "v_applied", 25],
  ["F2 current", "filter", "current", { i_rated: "10" }, "i_applied", 5],
  ["F2 ambient 85", "filter", "temperature", { temp_rated: "125" }, "temp", 85],
  ["F2 ambient 30 under", "filter", "temperature", { temp_rated: "105" }, "temp", 75],
  ["F3 2 A at 25", "fuse", "current", { i_rated: "2", temp: "25" }, "i_applied", 1],
  ["F3 1 A at 25", "fuse", "current", { i_rated: "1", temp: "25" }, "i_applied", 0.45],
  ["F3 3/4 A", "fuse", "current", { i_rated: "3/4", temp: "20" }, "i_applied", 0.3],
  ["F3 1/8 A", "fuse", "current", { i_rated: "1/8", temp: "25" }, "i_applied", 0.03125],
  ["F3 2 A at 75", "fuse", "current", { i_rated: "2", temp: "75" }, "i_applied", 0.8],
  ["F3 125 V fuse", "fuse", "voltage", { v_rated: "125" }, "v_applied", 50],
  ["H1 ambient", "heater", "temperature", { temp_rated: "100" }, "temp", 70],
  ["H1 current", "heater", "current", { i_recommended: "2" }, "i_applied", 2],
  ["M1 other rating", "magnetic", "operating-temperature", { temp_rated: "100", temp: "-10" }, "rise", 75],
  ["M1 class 105", "magnetic", "operating-temperature", { mag_class: "105", temp: "-10" }, "rise", 85],
  ["M1 class C", "magnetic", "operating-temperature", { mag_class: "C", temp_rated: "155", temp: "-10" }, "rise", 135],
  ["M1 voltage", "magnetic", "voltage", { dwv: "500" }, "v_applied", 250],
  ["M2 case by share", "hybrid", "case", { temp_rated: "100" }, "case_applied", 75],
  ["M2 case by 80", "hybrid", "case", { temp_rated: "125" }, "case_applied", 80],
  ["M3 digital supply", "ic-digital", "supply", { v_rated: "7" }, "v_applied", 6.3],
  ["M3 linear supply", "ic-linear", "supply", { v_rated: "40" }, "v_applied", 32],
  ["M3 recommended is lower", "ic-linear", "supply", { v_rated: "40", v_recommended: "30" }, "v_applied", 30],
  ["M3 low voltage", "ic-digital", "supply", { low_voltage: "yes", v_rated: "4", v_recommended: "3.6" }, "v_applied", 3.6],
  ["M3 regulator", "ic-linear", "differential", { diff_rated: "20" }, "diff_applied", 18],
  ["M3 linear power", "ic-linear", "power", { p_rated: "2" }, "p_applied", 1.5],
  ["M3 linear junction", "ic-linear", "junction", { tj_rated: "140" }, "tj_applied", 100],
  ["M3 junction 40 under", "ic-digital", "junction", { tj_rated: "125" }, "tj_applied", 85],
  ["M3 output", "ic-digital", "output-current", { i_rated: "0.05" }, "i_applied", 0.04],
  ["M3 clock", "ic-digital", "frequency", { f_rated: "100MHz" }, "f_applied", 80e6],
  ["M4 digital supply", "pem-digital", "supply", { vnom: "3.3", v_rated: "4" }, "v_applied", 3.65],
  ["M4 linear supply", "pem-linear", "supply", { vnom: "12", v_rated: "22" }, "v_applied", 20],
  ["M4 linear input", "pem-linear", "input-voltage", { vin_rated: "10" }, "vin_applied", 8],
  ["M4 digital junction share", "pem-digital", "junction", { tj_rated: "100" }, "tj_applied", 80],
  ["M4 digital junction 95", "pem-digital", "junction", { tj_rated: "150" }, "tj_applied", 95],
  ["M4 linear junction 85", "pem-linear", "junction", { tj_rated: "150" }, "tj_applied", 85],
  ["M4 power device", "pem-digital", "junction", { tj_rated: "125", power_device: "yes" }, "tj_applied", 85],
  ["M4 linear frequency", "pem-linear", "frequency", { f_rated: "1MHz" }, "f_applied", 700e3],
  ["R1 other load", "relay", "current", { i_rated: "10", temp: "25" }, "i_applied", 10 * 0.9 * 0.85 * 0.8],
  ["R1 carry, 1 to 10 an hour, hot", "relay", "current", { i_rated: "2", temp: "100", cycle: "from1to10", relay_load: "carry" }, "i_applied", 2 * 0.7 * 0.9 * 1.5],
  ["R1 short surge", "relay", "surge-transient", { i_rated: "2", surge_us: "10" }, "surge_i", 8],
  ["R1 long surge", "relay", "surge-transient", { i_rated: "2", surge_us: "1000" }, "surge_i", 0.8],
  ["R2 others below T1", "resistor", "power", { p_rated: "0.1", t1: "70", t3: "150", temp: "25" }, "p_applied", 0.05],
  ["R2 others on the slope", "resistor", "power", { p_rated: "0.1", t1: "70", t3: "150", temp: "90" }, "p_applied", 0.025],
  ["R2 RM below T1", "resistor", "power", { style: "RM", p_rated: "1/4", temp: "70" }, "p_applied", 0.15],
  ["R2 RM on the slope", "resistor", "power", { style: "RM", p_rated: "1", temp: "94" }, "p_applied", 0.3],
  ["R2 RBR 0.1%", "resistor", "power", { style: "RBR 0.1%", p_rated: "1", temp: "25" }, "p_applied", 0.25],
  ["R2 voltage by rating", "resistor", "voltage", { style: "RM", v_rated: "50", p_rated: "0.1", resistance: "1M", temp: "25" }, "v_applied", 40],
  ["R2 voltage by power", "resistor", "voltage", { style: "RM", v_rated: "50", p_rated: "0.1", resistance: "600", temp: "25" }, "v_applied", 6],
  ["R2 zero power temperature", "resistor", "temperature", { style: "RM" }, "temp", 150],
  ["S1 diode PIV", "diode", "voltage", { v_rated: "100" }, "v_applied", 70],
  ["S1 diode forward", "diode", "current", { i_rated: "3" }, "i_applied", 1.5],
  ["S1 diode surge", "diode", "surge-current", { surge_rated: "30" }, "surge_applied", 15],
  ["S1 diode junction share", "diode", "junction", { tj_rated: "200" }, "tj_applied", 125],
  ["S1 diode junction 40 under", "diode", "junction", { tj_rated: "150" }, "tj_applied", 110],
  ["S1 bidirectional has no cap", "diode-tvs-bidirectional", "junction", { tj_rated: "175" }, "tj_applied", 140],
  ["S1 zener current", "diode-regulator", "current", { i_rated: "0.2" }, "i_applied", 0.15],
  ["S1 suppressor power", "diode-tvs", "power", { p_rated: "5" }, "p_applied", 2.5],
  ["S1 varactor voltage", "diode-varactor", "voltage", { v_rated: "20" }, "v_applied", 15],
  ["S1 current regulator", "diode-current-regulator", "voltage", { v_rated: "100" }, "v_applied", 80],
  ["S1 transistor power", "transistor", "power", { p_rated: "1" }, "p_applied", 0.6],
  ["S1 transistor current", "transistor", "current", { i_rated: "0.6" }, "i_applied", 0.45],
  ["S1 transistor voltage", "transistor", "voltage", { v_rated: "40" }, "v_applied", 30],
  ["S1 gate to source", "mosfet-power", "gate-source", { vgs_rated: "20" }, "vgs_applied", 12],
  ["S1 MOSFET junction", "mosfet-power", "junction", { tj_rated: "150" }, "tj_applied", 110],
  ["S2 resistive", "switch", "current", { i_rated: "10", temp: "85" }, "i_applied", 7.5],
  ["S2 resistive above 85", "switch", "current", { i_rated: "10", temp: "86" }, "i_applied", 6],
  ["S2 motor on a resistive rating", "switch", "current", { load: "inductive", i_rated: "10", temp: "25" }, "i_applied", 4],
  ["S2 lamp on a resistive rating, hot", "switch", "current", { load: "capacitive", i_rated: "10", temp: "100" }, "i_applied", 2],
  ["S2 lamp with its own rating", "switch", "current", { load: "capacitive", rating_kind: "per-load", i_rated: "4", temp: "25" }, "i_applied", 3],
  ["S2 thermostatic", "switch", "current", { switch_type: "thermostatic", i_rated: "10", temp: "100" }, "i_applied", 7.5],
  ["T1 PTC", "thermistor-ptc", "power", { p_rated: "0.5" }, "p_applied", 0.25],
  ["T1 NTC case", "thermistor-ntc", "case", {}, "case_applied", 100],
  ["W1 single 22 AWG", "wire", "current", { awg: "22", bundle: "single", insulation: "200", temp: "70" }, "i_applied", 4.5],
  ["W1 bundled 150 °C wire", "wire", "current", { awg: "20", insulation: "150", temp: "25" }, "i_applied", 2.96],
  ["W1 260 °C wire", "wire", "current", { awg: "00", insulation: "260", temp: "25" }, "i_applied", 100.625],
];

describe("derating check", () => {
  it.each(EDGES)("%s: at and just below the limit passes, just above fails", (_, category, id, inputs, field, limit) => {
    const run = (x: number) => screenDerating(category, { ...inputs, [field]: String(x) }).checks.find((c) => c.id === id)!;
    expect(run(limit).limit).toBeCloseTo(limit, 9);
    expect(run(limit).status).toBe("pass");
    expect(run(Number((limit * 0.999).toPrecision(9))).status).toBe("pass");
    expect(run(Number((limit * 1.001).toPrecision(9))).status).toBe("fail");
  });

  it("every category has an edge and runs on nothing without passing", () => {
    for (const c of DERATING_CATEGORIES) {
      if (c !== "diode-reference") expect(EDGES.some((e) => e[1] === c), c).toBe(true);
      expect(screenDerating(c, {}).status, c).toBe("empty");
      expect(DERATING_INPUTS[c].length, c).toBeGreaterThan(0);
    }
    expect(screenDerating("diode-reference", { tj_rated: "150", tj_applied: "111" }).status).toBe("fail");
    expect(screenDerating("diode-reference", { tj_rated: "150", tj_applied: "110" }).status).toBe("pass");
  });

  it("passes a line only when every required figure is in", () => {
    const some = screenDerating("cap-ceramic", { v_rated: "16V", v_applied: "5" });
    expect(some.status).toBe("partial");
    expect(some.checks.map((c) => c.status)).toEqual(["pass", "missing"]);
    expect(screenDerating("cap-ceramic", { v_rated: "16V", v_applied: "5" }, "40").status).toBe("pass");
    // The line's own temperature goes before the list's.
    expect(screenDerating("cap-ceramic", { v_rated: "16V", v_applied: "5", temp: "120" }, "40").status).toBe("fail");
    // A tantalum's factor depends on the temperature, so none is assumed.
    expect(screenDerating("cap-tantalum-solid", { v_rated: "25", v_applied: "10" }).checks[0]!.status).toBe("missing");
  });

  it("fails what is over any limit the document could give, whatever else is missing", () => {
    expect(screenDerating("cap-tantalum-solid", { v_rated: "25", v_applied: "13" }).status).toBe("fail");
    expect(screenDerating("resistor", { p_rated: "0.1", p_applied: "0.051" }).status).toBe("fail");
    expect(screenDerating("resistor", { p_rated: "0.1", p_applied: "0.05" }).status).toBe("empty");
    expect(screenDerating("diode", { tj_applied: "126" }).status).toBe("fail");
    expect(screenDerating("fuse", { i_rated: "2", i_applied: "1.1" }).status).toBe("fail");
    expect(screenDerating("connector", { v_rated: "400", v_applied: "301" }).status).toBe("fail");
    expect(screenDerating("connector", { v_rated: "400", v_applied: "299" }).checks[0]!.status).toBe("missing");
  });

  it("gives no limit where the document gives none", () => {
    const at = (category: DeratingCategory, inputs: DeratingInputs) => screenDerating(category, inputs).checks[0]!;
    expect(at("fuse", { i_rated: "6", i_applied: "1", temp: "25" })).toMatchObject({ status: "none", limit: null });
    expect(at("switch", { i_rated: "6", i_applied: "1", temp: "-10" }).status).toBe("none");
    expect(at("relay", { i_rated: "6", i_applied: "1", temp: "126" }).status).toBe("none");
    expect(at("wire", { awg: "20", insulation: "200", i_applied: "1", temp: "71" }).status).toBe("none");
    expect(at("cap-ceramic", { v_rated: "16", v_applied: "1", temp: "111" }).status).toBe("none");
    expect(screenDerating("thermistor-ntc", { case_applied: "50" }).status).toBe("partial");
  });

  it("derives a resistor's power or voltage from its resistance", () => {
    const r = screenDerating("resistor", { style: "RM", p_rated: "0.1", v_rated: "75", resistance: "1k", v_applied: "10", temp: "25" });
    expect(r.checks[0]).toMatchObject({ applied: 0.1, limit: 0.06, status: "fail" });
    expect(r.checks[1]!.limit).toBeCloseTo(Math.sqrt(60), 9);
    const p = screenDerating("resistor", { style: "RM", p_rated: "0.1", v_rated: "75", resistance: "1k", p_applied: "0.04", temp: "25" });
    expect(p.checks[1]!.applied).toBeCloseTo(Math.sqrt(40), 9);
    expect(p.status).toBe("pass");
    // Above T2 no power is left.
    expect(screenDerating("resistor", { style: "RM", p_rated: "1", p_applied: "0.001", temp: "130" }).checks[0]).toMatchObject({ limit: 0, status: "fail" });
  });

  it("applies the relay surge formula only above the derated contact current", () => {
    const surge = (surge_i: string) => screenDerating("relay", { i_rated: "10", temp: "25", surge_i, surge_us: "1000000" }).checks[1]!;
    // Derated: 10 × 0.9 × 0.85 × 0.8 = 6.12 A, far above what the formula gives for a second.
    expect(surge("6.12")).toMatchObject({ status: "pass", limit: 6.12 });
    expect(surge("6.13").status).toBe("fail");
  });

  it("has no connector contact current above the wire table's ambient", () => {
    const at = (temp: string, i_applied: string) => screenDerating("connector", { awg: "20", temp, i_applied }).checks[2]!;
    expect(at("70", "3").status).toBe("pass");
    expect(at("71", "3")).toMatchObject({ status: "none", limit: null });
    expect(at("71", "4").status).toBe("fail");
  });

  it("uses the lower relay factor between two printed ranges", () => {
    expect([-66, -65, -20.5, -20, 39, 39.5, 84, 84.5, 125, 126].map(relayTemperatureFactor)).toEqual([null, 0.85, 0.85, 0.9, 0.9, 0.85, 0.85, 0.7, 0.7, null]);
  });

  it("notes what the reader has to check by hand", () => {
    expect(screenDerating("cap-ceramic", { v_rated: "16", v_applied: "3.3" }).notes).toContain("ceramic-low-voltage");
    expect(screenDerating("cap-ceramic", { v_rated: "100", v_applied: "3.3" }).notes).not.toContain("ceramic-low-voltage");
    expect(screenDerating("cap-tantalum-solid", {}).notes).toContain("tantalum-esr");
    expect(screenDerating("resistor", {}).notes).toContain("resistor-others");
  });

  it("reads entries as engineers write them, and refuses the rest", () => {
    const read: [string, number][] = [["16", 16], ["16V", 16], ["100 mW", 0.1], ["1/4", 0.25], ["1/10W", 0.1], ["4.7k", 4700], ["100u", 1e-4], ["-40 °C", -40], ["'-40", -40], ["−5", -5], ["10MHz", 1e7], ["85C", 85], ["5us", 5], ["50Vdc", 50]];
    for (const [text, n] of read) expect(deratingNumber(text), text).toBe(n);
    for (const text of ["", "  ", undefined]) expect(deratingNumber(text)).toBeNull();
    for (const text of ["abc", "1,5", "5 volts", "1e3", "10 to 20", "1/0"]) expect(deratingNumber(text), text).toBeNaN();
    expect(screenDerating("diode", { v_rated: "100", v_applied: "about 5" }).status).toBe("invalid");
    expect(screenDerating("diode", { v_rated: "100", v_applied: "-5" }).status).toBe("invalid");
    for (const [field, list] of Object.entries(DERATING_CHOICES)) expect(list.length, field).toBeGreaterThan(1);
    expect(screenDerating("switch", { load: "motor", i_rated: "1", i_applied: "0.1", temp: "25" }).status).toBe("invalid");
    expect(screenDerating("wire", { awg: "21", insulation: "200", i_applied: "1", temp: "25" }).status).toBe("invalid");
  });
});

describe("relay carry-only", () => {
  it("never gives a limit above the contact rating", () => {
    const r = screenDerating("relay", { i_rated: "2", i_applied: "2.1", temp: "25", cycle: "from1to10", relay_load: "carry" });
    expect(r.checks[0]!.limit).toBe(2);
    expect(r.checks[0]!.status).not.toBe("pass");
  });
});
