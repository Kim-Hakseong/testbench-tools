// Screens the stresses of a parts list against the derating limits of NASA
// EEE-INST-002 (deratingtables.ts). Pure TS, no DOM. Nothing here comes from
// any other standard. A limit the document does not give is reported as "none",
// never filled in; where a page can be read two ways the stricter way is taken,
// and the line says so with a note.

import {
  CAPACITORS, CERAMIC_LOW_VOLTAGE, CONNECTORS, CRYSTALS, DIODES, FILTERS, FUSES, FUSE_EXTRA, HEATERS, HYBRID_CASE, MAGNETICS,
  MICROCIRCUITS, OSCILLATORS, PEMS, POWER_MOSFETS, RELAYS, RESISTORS, SWITCHES, THERMISTORS, TJ_CAPS, TRANSISTORS,
  WIRE_AMBIENT_MAX, WIRE_CURRENTS, WIRE_INSULATION, type DeratingSourceId,
} from "./deratingtables";

export const DERATING_CATEGORIES = [
  "cap-ceramic", "cap-glass", "cap-film", "cap-tantalum-solid", "cap-tantalum-wet", "cap-tantalum-foil",
  "resistor", "thermistor-ptc", "thermistor-ntc",
  "diode", "diode-regulator", "diode-reference", "diode-tvs", "diode-tvs-bidirectional", "diode-varactor", "diode-current-regulator",
  "transistor", "mosfet-power",
  "pem-digital", "pem-linear", "ic-digital", "ic-linear", "hybrid",
  "crystal", "oscillator-digital", "oscillator-linear",
  "magnetic", "filter", "fuse", "relay", "switch", "connector", "wire", "heater",
] as const;
export type DeratingCategory = (typeof DERATING_CATEGORIES)[number];

/** Every input a line may have. The names are also the columns of the worksheet file. */
export const DERATING_FIELDS = [
  "temp", "v_rated", "v_applied", "i_rated", "i_applied", "p_rated", "p_applied", "resistance",
  "tj_rated", "tj_applied", "temp_rated", "case_applied",
  "vgs_rated", "vgs_applied", "surge_rated", "surge_applied", "vnom", "v_recommended", "vin_rated", "vin_applied",
  "diff_rated", "diff_applied", "f_rated", "f_applied", "i_recommended", "dwv", "rise", "t1", "t3",
  "surge_i", "surge_us",
  "style", "low_voltage", "power_device", "derate_by", "load", "rating_kind", "switch_type", "cycle", "relay_load",
  "awg", "bundle", "insulation", "mag_class",
] as const;
export type DeratingField = (typeof DERATING_FIELDS)[number];
export type DeratingInputs = Partial<Record<DeratingField, string>>;

/** Fields chosen from a list; the first is what an empty one means. "" means no default. */
export const DERATING_CHOICES: Partial<Record<DeratingField, readonly string[]>> = {
  style: RESISTORS.map((r) => r.style),
  low_voltage: ["no", "yes"],
  power_device: ["no", "yes"],
  derate_by: ["current", "power"],
  load: ["resistive", "inductive", "capacitive"],
  rating_kind: ["resistive-only", "per-load"],
  switch_type: ["other", "thermostatic"],
  cycle: ["over10", "from1to10", "under1"],
  relay_load: ["other", "switching", "carry"],
  awg: ["", ...WIRE_CURRENTS.map((w) => w[0])],
  bundle: ["bundled", "single"],
  insulation: ["", "200", "150", "135", "260"],
  mag_class: ["other", ...MAGNETICS.classes.map((c) => c.id), "C"],
};

/** The inputs shown for a category, besides `temp` (the line's own ambient temperature). */
export const DERATING_INPUTS: Record<DeratingCategory, readonly DeratingField[]> = {
  "cap-ceramic": ["v_rated", "v_applied"],
  "cap-glass": ["v_rated", "v_applied"],
  "cap-film": ["v_rated", "v_applied"],
  "cap-tantalum-solid": ["v_rated", "v_applied"],
  "cap-tantalum-wet": ["v_rated", "v_applied"],
  "cap-tantalum-foil": ["v_rated", "v_applied"],
  resistor: ["style", "p_rated", "p_applied", "v_rated", "v_applied", "resistance", "t1", "t3"],
  "thermistor-ptc": ["p_rated", "p_applied"],
  "thermistor-ntc": ["case_applied"],
  diode: ["v_rated", "v_applied", "i_rated", "i_applied", "surge_rated", "surge_applied", "tj_rated", "tj_applied"],
  "diode-regulator": ["p_rated", "p_applied", "i_rated", "i_applied", "tj_rated", "tj_applied"],
  "diode-reference": ["tj_rated", "tj_applied"],
  "diode-tvs": ["p_rated", "p_applied", "tj_rated", "tj_applied"],
  "diode-tvs-bidirectional": ["p_rated", "p_applied", "tj_rated", "tj_applied"],
  "diode-varactor": ["p_rated", "p_applied", "v_rated", "v_applied", "i_rated", "i_applied", "tj_rated", "tj_applied"],
  "diode-current-regulator": ["v_rated", "v_applied", "tj_rated", "tj_applied"],
  transistor: ["p_rated", "p_applied", "i_rated", "i_applied", "v_rated", "v_applied", "tj_rated", "tj_applied"],
  "mosfet-power": ["p_rated", "p_applied", "i_rated", "i_applied", "v_rated", "v_applied", "vgs_rated", "vgs_applied", "tj_rated", "tj_applied"],
  "pem-digital": ["vnom", "v_rated", "v_applied", "tj_rated", "tj_applied", "power_device", "i_rated", "i_applied", "f_rated", "f_applied"],
  "pem-linear": ["vnom", "v_rated", "v_applied", "tj_rated", "tj_applied", "power_device", "vin_rated", "vin_applied", "i_rated", "i_applied", "f_rated", "f_applied"],
  "ic-digital": ["v_rated", "v_applied", "low_voltage", "v_recommended", "vin_rated", "vin_applied", "p_rated", "p_applied", "tj_rated", "tj_applied", "i_rated", "i_applied", "f_rated", "f_applied"],
  "ic-linear": ["v_rated", "v_applied", "low_voltage", "v_recommended", "vin_rated", "vin_applied", "diff_rated", "diff_applied", "p_rated", "p_applied", "tj_rated", "tj_applied", "i_rated", "i_applied", "f_rated", "f_applied"],
  hybrid: ["temp_rated", "case_applied"],
  crystal: ["derate_by", "i_rated", "i_applied", "p_rated", "p_applied"],
  "oscillator-digital": ["v_rated", "v_applied", "v_recommended", "tj_rated", "tj_applied", "i_rated", "i_applied"],
  "oscillator-linear": ["v_rated", "v_applied", "v_recommended", "tj_rated", "tj_applied", "i_rated", "i_applied"],
  magnetic: ["mag_class", "temp_rated", "rise", "dwv", "v_applied"],
  filter: ["v_rated", "v_applied", "i_rated", "i_applied", "temp_rated"],
  fuse: ["i_rated", "i_applied", "v_rated", "v_applied"],
  relay: ["i_rated", "i_applied", "relay_load", "cycle", "surge_i", "surge_us"],
  switch: ["load", "rating_kind", "switch_type", "i_rated", "i_applied"],
  connector: ["v_rated", "dwv", "v_applied", "temp_rated", "awg", "bundle", "i_applied"],
  wire: ["awg", "bundle", "insulation", "i_applied"],
  heater: ["i_recommended", "i_applied", "v_recommended", "v_applied", "temp_rated"],
};

export const DERATING_CHECKS = [
  "voltage", "current", "power", "junction", "temperature", "case", "surge-current", "gate-source", "supply", "input-voltage",
  "differential", "frequency", "output-current", "dissipation", "surge-transient", "operating-temperature",
] as const;
export type DeratingCheckId = (typeof DERATING_CHECKS)[number];

export const DERATING_NOTES = [
  "ceramic-low-voltage", "tantalum-esr", "tantalum-solid-step", "resistor-others", "resistor-pulse", "ntc-dissipation", "reference-current",
  "bidirectional-no-cap", "mosfet-radiation", "pem-power-cap", "pem-regulator", "ic-radiation", "low-voltage-part", "crystal-one", "magnetic-current",
  "fuse-cartridge", "fuse-temperature", "fuse-small", "relay-coil", "relay-cap", "switch-below-zero", "connector-voltage", "connector-current", "wire-vacuum",
  "heater-recommended", "hybrid-electrical",
] as const;
export type DeratingNote = (typeof DERATING_NOTES)[number];

export interface DeratingCheck {
  id: DeratingCheckId;
  /** "none": the document gives no figure for this case. "invalid": an entry is not a usable number. */
  status: "pass" | "fail" | "missing" | "none" | "invalid";
  applied: number | null;
  rated: number | null;
  limit: number | null;
  /** limit ÷ rated, where the limit is a share of a rating. */
  factor: number | null;
  unit: "V" | "A" | "W" | "°C" | "Hz";
  source: DeratingSourceId;
}

export type DeratingStatus = "fail" | "invalid" | "partial" | "empty" | "pass";

export interface DeratingResult {
  status: DeratingStatus;
  checks: DeratingCheck[];
  notes: DeratingNote[];
}

const SCALE: Record<string, number> = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, "μ": 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };

/** "16", "16V", "100 mW", "1/4", "-40 °C", "10MHz". NaN when it is not a number; null when empty. */
export function deratingNumber(text: string | undefined): number | null {
  const t = (text ?? "").trim().replace(/^'/, "").replace(/−/g, "-");
  if (!t) return null;
  const m = /^([-+]?(?:\d+(?:\.\d*)?|\.\d+))(?:\s*\/\s*(\d+))?\s*(?:([pnuµμmkKMG])(?=\s*(?:V|A|W|Hz|Ω|ohm)?(?:dc|DC|ac|AC|rms|pk)?$))?\s*(?:V|A|W|Hz|°C|℃|°|C|Ω|ohm|us|µs|s)?(?:dc|DC|ac|AC|rms|pk)?$/.exec(t);
  if (!m) return NaN;
  const n = (Number(m[1]) / (m[2] ? Number(m[2]) : 1)) * (m[3] ? SCALE[m[3]]! : 1);
  return Number.isFinite(n) ? Number(n.toPrecision(12)) : NaN;
}

const round = (x: number) => Number(x.toPrecision(12));

interface Reader {
  /** A magnitude: 0 or more. NaN when unusable. */
  num: (f: DeratingField) => number | null;
  /** A temperature: any number. */
  deg: (f: DeratingField) => number | null;
  pick: (f: DeratingField) => string;
  given: (...f: DeratingField[]) => boolean;
  ambient: number | null;
}

function reader(inputs: DeratingInputs, ambient: string): Reader {
  const num = (f: DeratingField) => {
    const n = deratingNumber(inputs[f]);
    return n !== null && n < 0 ? NaN : n;
  };
  const deg = (f: DeratingField) => deratingNumber(inputs[f]);
  return {
    num,
    deg,
    pick: (f) => {
      const v = (inputs[f] ?? "").trim();
      const list = DERATING_CHOICES[f]!;
      return list.find((c) => c.toLowerCase() === v.toLowerCase()) ?? (v ? "?" : list[0]!);
    },
    given: (...f) => f.some((k) => (inputs[k] ?? "").trim() !== ""),
    ambient: deg("temp") ?? deratingNumber(ambient),
  };
}

interface Bound {
  id: DeratingCheckId;
  source: DeratingSourceId;
  unit: DeratingCheck["unit"];
  applied: number | null;
  rated?: number | null;
  /** The limit, when every figure it needs is there; null when one is missing. */
  limit: number | null;
  /** The most the limit could be whatever the missing figure is: above it the line fails anyway. */
  ceiling?: number | null;
  factor?: number | null;
  /** The document gives no figure for this case. */
  none?: boolean;
}

function judge(b: Bound): DeratingCheck {
  const rated = b.rated ?? null;
  const limit = b.limit === null || Number.isNaN(b.limit) ? null : round(b.limit);
  const base = { id: b.id, source: b.source, unit: b.unit, applied: b.applied, rated, limit, factor: b.factor ?? null };
  if (Number.isNaN(b.applied) || Number.isNaN(rated) || Number.isNaN(b.limit)) {
    return { ...base, status: "invalid", applied: Number.isNaN(b.applied) ? null : b.applied, rated: Number.isNaN(rated) ? null : rated };
  }
  if (b.none) return { ...base, limit: null, status: "none" };
  if (b.applied !== null) {
    if (limit !== null) return { ...base, status: b.applied <= limit ? "pass" : "fail" };
    const ceiling = b.ceiling ?? null;
    if (ceiling !== null && !Number.isNaN(ceiling) && b.applied > round(ceiling)) return { ...base, status: "fail" };
  }
  return { ...base, status: "missing" };
}

const times = (factor: number | null, rated: number | null) => (factor === null || rated === null ? null : factor * rated);
const lowest = (...values: (number | null)[]) => {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? (known.some(Number.isNaN) ? NaN : Math.min(...known)) : null;
};

/** A share of a rating. */
function share(r: Reader, id: DeratingCheckId, source: DeratingSourceId, unit: DeratingCheck["unit"], rated: DeratingField, applied: DeratingField, factor: number): DeratingCheck {
  const value = r.num(rated);
  return judge({ id, source, unit, applied: r.num(applied), rated: value, limit: times(factor, value), factor });
}

/** Junction temperature: factor × the maker's maximum, and not above the note's two figures. */
function junction(r: Reader, source: DeratingSourceId, factor: number, caps: (number | null)[], below: number | null): DeratingCheck {
  const rated = r.deg("tj_rated");
  const fixed = caps.filter((c): c is number => c !== null);
  const limit = rated === null ? null : lowest(factor * rated, ...fixed, below === null ? null : rated - below);
  return judge({ id: "junction", source, unit: "°C", applied: r.deg("tj_applied"), rated, limit, ceiling: fixed.length ? Math.min(...fixed) : null });
}

/** "max °C or `below` °C less than the maximum rated temperature, whichever is less". */
function ambientUnder(r: Reader, source: DeratingSourceId, max: number, below: number): DeratingCheck {
  const rated = r.deg("temp_rated");
  return judge({ id: "temperature", source, unit: "°C", applied: r.ambient, rated, limit: rated === null ? null : lowest(max, rated - below), ceiling: max });
}

type Screen = (r: Reader, notes: DeratingNote[]) => DeratingCheck[];

function capacitor(type: keyof typeof CAPACITORS): Screen {
  return (r, notes) => {
    const row: { factor: number; maxC: number; high?: { factor: number; maxC: number } } = CAPACITORS[type];
    const top = row.high?.maxC ?? row.maxC;
    const t = r.ambient;
    const usable = t !== null && !Number.isNaN(t);
    let factor: number | null = row.factor;
    if (row.high) {
      if (!usable) factor = null;
      else if (t > row.maxC) {
        // Note 3 makes the wet slug line sloped; the solid line has no such note, so it is a step.
        factor = type === "tantalum-wet" ? round(row.factor + ((row.high.factor - row.factor) * (t - row.maxC)) / (row.high.maxC - row.maxC)) : row.high.factor;
      }
    }
    const rated = r.num("v_rated");
    const applied = r.num("v_applied");
    const voltage = judge({
      id: "voltage", source: "capacitor", unit: "V", applied, rated,
      limit: times(factor, rated), ceiling: times(row.factor, rated), factor, none: usable && t > top,
    });
    const temperature = judge({ id: "temperature", source: "capacitor", unit: "°C", applied: t, limit: top });
    if (type === "ceramic" && applied !== null && rated !== null && applied < CERAMIC_LOW_VOLTAGE.appliedBelow && rated < CERAMIC_LOW_VOLTAGE.ratedAtLeast) notes.push("ceramic-low-voltage");
    if (type === "tantalum-solid") {
      notes.push("tantalum-esr");
      if (usable && t > row.maxC) notes.push("tantalum-solid-step");
    }
    return [voltage, temperature];
  };
}

const resistor: Screen = (r, notes) => {
  const name = r.pick("style");
  const row = RESISTORS.find((x) => x.style === name);
  if (!row) return [judge({ id: "power", source: "resistor", unit: "W", applied: NaN, limit: null })];
  if (row.style === "Others") notes.push("resistor-others");
  const ambient = r.ambient;
  // Where the table gives the temperatures they are used; else the part's own, as typed.
  const t1: number | null = row.t1 ?? r.deg("t1");
  const t3: number | null = row.t3 ?? r.deg("t3");
  const t2: number | null = row.t2 ?? (t1 === null || t3 === null ? null : t3 > t1 ? round(row.power * (t3 - t1) + t1) : NaN);

  const resistance = r.num("resistance");
  const ohms = resistance !== null && resistance > 0 ? resistance : null;
  let power = r.num("p_applied");
  let volts = r.num("v_applied");
  if (power === null && volts !== null && ohms !== null) power = round((volts * volts) / ohms);
  else if (volts === null && power !== null && ohms !== null) volts = round(Math.sqrt(power * ohms));

  const rated = r.num("p_rated");
  const ceiling = times(row.power, rated);
  let factor: number | null = null;
  if (ambient !== null && t1 !== null) {
    if (ambient <= t1) factor = row.power;
    else if (t2 !== null) factor = ambient >= t2 ? 0 : (row.power * (t2 - ambient)) / (t2 - t1);
  }
  if (Number.isNaN(ambient) || Number.isNaN(t1) || Number.isNaN(t2)) factor = NaN;
  const derated = times(factor, rated);
  const checks = [judge({ id: "power", source: "resistor", unit: "W", applied: power, rated, limit: derated, ceiling, factor: factor === null || Number.isNaN(factor) ? null : round(factor) })];

  // Note 2: the lesser of 80 % of the rated voltage and √(P R), P being the derated power.
  const vRated = r.num("v_rated");
  const byRating = times(row.voltage, vRated);
  const byPower = derated === null || ohms === null ? null : Math.sqrt(derated * ohms);
  const known = lowest(byRating, byPower);
  checks.push(judge({
    id: "voltage", source: "resistor", unit: "V", applied: volts, rated: vRated,
    // Without the rated voltage the limit is not known; √(PR) alone can still fail the line.
    limit: byRating === null || (ohms !== null && byPower === null) ? null : known,
    ceiling: known,
    factor: known !== null && vRated ? round(known / vRated) : null,
  }));
  checks.push(judge({ id: "temperature", source: "resistor", unit: "°C", applied: ambient, limit: t3 }));
  if (power !== null || volts !== null) notes.push("resistor-pulse");
  return checks;
};

function pem(kind: "digital" | "linear"): Screen {
  return (r, notes) => {
    const row = PEMS[kind];
    const nominal = r.num("vnom");
    const max = r.num("v_rated");
    const usable = nominal !== null && max !== null && !(max < nominal);
    const supply = judge({
      id: "supply", source: "pem", unit: "V", applied: r.num("v_applied"), rated: max,
      limit: usable ? nominal + row.supplyStep * (max - nominal) : nominal !== null && max !== null ? NaN : null,
      ceiling: max,
    });
    const powerDevice = r.pick("power_device") === "yes";
    if (powerDevice) notes.push("pem-power-cap");
    const checks = [supply, junction(r, "pem", row.tj, [row.tjMax, powerDevice ? TJ_CAPS.pemPower.max : null], powerDevice ? TJ_CAPS.pemPower.below : null)];
    if (row.inputVoltage !== null && r.given("vin_rated", "vin_applied")) checks.push(share(r, "input-voltage", "pem", "V", "vin_rated", "vin_applied", row.inputVoltage));
    if (r.given("i_rated", "i_applied")) checks.push(share(r, "output-current", "pem", "A", "i_rated", "i_applied", row.outputCurrent));
    if (r.given("f_rated", "f_applied")) checks.push(share(r, "frequency", "pem", "Hz", "f_rated", "f_applied", row.frequency));
    if (kind === "linear") notes.push("pem-regulator");
    notes.push("ic-radiation");
    return checks;
  };
}

/** Supply of a monolithic part or oscillator: the factor, and the maker's recommended maximum where it is lower. */
function supplyOf(r: Reader, source: DeratingSourceId, factor: number, lowVoltage: boolean): DeratingCheck {
  const max = r.num("v_rated");
  const recommended = r.num("v_recommended");
  return judge({
    id: "supply", source, unit: "V", applied: r.num("v_applied"), rated: max,
    limit: lowVoltage ? recommended : lowest(times(factor, max), max === null ? null : recommended),
    ceiling: lowVoltage ? max : lowest(times(factor, max), recommended),
    factor: lowVoltage || max === null || (recommended !== null && recommended < factor * max) ? null : factor,
  });
}

function monolithic(kind: "digital" | "linear"): Screen {
  return (r, notes) => {
    const row = MICROCIRCUITS[kind];
    const low = r.pick("low_voltage") === "yes";
    if (low) notes.push("low-voltage-part");
    const checks = [supplyOf(r, "microcircuit", row.supply, low), junction(r, "microcircuit", row.tj, [TJ_CAPS.microcircuit.max], TJ_CAPS.microcircuit.below)];
    if (!low && r.given("vin_rated", "vin_applied")) checks.push(share(r, "input-voltage", "microcircuit", "V", "vin_rated", "vin_applied", row.supply));
    if (kind === "linear" && r.given("diff_rated", "diff_applied")) checks.push(share(r, "differential", "microcircuit", "V", "diff_rated", "diff_applied", MICROCIRCUITS.regulatorDifferential));
    if (r.given("p_rated", "p_applied")) checks.push(share(r, "power", "microcircuit", "W", "p_rated", "p_applied", row.power));
    if (r.given("i_rated", "i_applied")) checks.push(share(r, "output-current", "microcircuit", "A", "i_rated", "i_applied", row.outputCurrent));
    if (r.given("f_rated", "f_applied")) checks.push(share(r, "frequency", "microcircuit", "Hz", "f_rated", "f_applied", row.clock));
    notes.push("ic-radiation");
    return checks;
  };
}

function oscillator(kind: "digital" | "linear"): Screen {
  return (r) => {
    const row = OSCILLATORS[kind];
    const checks = [supplyOf(r, "oscillator", row.supply, false), junction(r, "oscillator", row.tj, [TJ_CAPS.oscillator.max], TJ_CAPS.oscillator.below)];
    if (r.given("i_rated", "i_applied")) checks.push(share(r, "output-current", "oscillator", "A", "i_rated", "i_applied", row.outputCurrent));
    return checks;
  };
}

const diodeJunction = (r: Reader, row: { tj: number; tjCap: boolean }) =>
  junction(r, "diode", row.tj, [row.tjCap ? TJ_CAPS.diode.max : null], row.tjCap ? TJ_CAPS.diode.below : null);

const transistorJunction = (r: Reader, factor: number) => junction(r, "transistor", factor, [TJ_CAPS.transistor.max], TJ_CAPS.transistor.below);

const transistorRows = (r: Reader) => [
  share(r, "power", "transistor", "W", "p_rated", "p_applied", TRANSISTORS.power),
  share(r, "current", "transistor", "A", "i_rated", "i_applied", TRANSISTORS.current),
  share(r, "voltage", "transistor", "V", "v_rated", "v_applied", TRANSISTORS.voltage),
];

const magnetic: Screen = (r, notes) => {
  const picked = r.pick("mag_class");
  const rated = r.deg("temp_rated");
  const cls = MAGNETICS.classes.find((c) => c.id === picked);
  let limit: number | null = null;
  if (cls) limit = cls.derated;
  else if (rated !== null) {
    if (picked === "C") limit = rated > 125 ? rated - MAGNETICS.classCBelow : NaN;
    else limit = picked === "other" ? MAGNETICS.otherFactor * rated : NaN;
  }
  const ambient = r.ambient;
  const rise = r.num("rise");
  const operating = ambient === null || rise === null ? null : round(ambient + rise + MAGNETICS.hotSpot);
  notes.push("magnetic-current");
  return [
    judge({ id: "operating-temperature", source: "magnetics", unit: "°C", applied: operating, rated: cls ? cls.rated : rated, limit }),
    share(r, "voltage", "magnetics", "V", "dwv", "v_applied", MAGNETICS.voltage),
  ];
};

const fuse: Screen = (r, notes) => {
  notes.push("fuse-cartridge", "fuse-temperature");
  const rating = r.num("i_rated");
  const row = FUSES.find(([amps]) => rating !== null && Math.abs(amps - rating) < 1e-9);
  const t = r.ambient;
  // The additional derating is taken off the factor (0.2 points a degree), the stricter of the two readings.
  const extra = t === null || Number.isNaN(t) ? null : Math.max(0, t - FUSE_EXTRA.above) * FUSE_EXTRA.perDegree;
  const factor = !row || extra === null ? null : round(Math.max(0, row[1] - extra));
  if (rating !== null && rating <= FUSE_EXTRA.approvalAtOrBelow) notes.push("fuse-small");
  const current = judge({
    id: "current", source: "fuse", unit: "A", applied: r.num("i_applied"), rated: rating,
    limit: times(factor, rating), ceiling: row ? times(row[1], rating) : null, factor,
    none: rating !== null && !Number.isNaN(rating) && !row,
  });
  const checks = [current];
  const volts = r.num("v_rated");
  if (volts === FUSE_EXTRA.arcRatedVoltage) checks.push(judge({ id: "voltage", source: "fuse", unit: "V", applied: r.num("v_applied"), rated: volts, limit: FUSE_EXTRA.arcLimit }));
  return checks;
};

/** Note: between two printed ranges (84 to 85 °C and so on) the lower factor of the two is used. */
export function relayTemperatureFactor(t: number): number | null {
  if (t < -65 || t > 125) return null;
  const [hot, warm, room, cold] = RELAYS.temperature;
  if (t > warm.to) return hot.factor;
  if (t > room.to) return warm.factor;
  if (t >= room.from) return room.factor;
  return cold.factor;
}

const relay: Screen = (r, notes) => {
  notes.push("relay-coil");
  const rated = r.num("i_rated");
  const load = RELAYS.load[r.pick("relay_load") as keyof typeof RELAYS.load] ?? NaN;
  const rate = RELAYS.rate[r.pick("cycle") as keyof typeof RELAYS.rate] ?? NaN;
  const t = r.ambient;
  const temperature = t === null || Number.isNaN(t) ? null : relayTemperatureFactor(t);
  const outside = t !== null && !Number.isNaN(t) && temperature === null;
  let factor = temperature === null ? (Number.isNaN(load * rate) ? NaN : null) : round(temperature * rate * load);
  // The carry-only factor can lift the product above 1: never let a screening limit pass the contact rating.
  if (factor !== null && factor > 1) { factor = 1; notes.push("relay-cap"); }
  const top = Math.min(1, Math.max(...RELAYS.temperature.map((x) => x.factor)) * rate * load);
  const checks = [judge({
    id: "current", source: "relay", unit: "A", applied: r.num("i_applied"), rated,
    limit: times(factor, rated), ceiling: times(top, rated), factor: Number.isNaN(factor) ? null : factor, none: outside,
  })];
  if (r.given("surge_i", "surge_us")) {
    const us = r.num("surge_us");
    const s = us === null ? null : us * 1e-6;
    const { shortS, factor: short, i2, scale } = RELAYS.surge;
    const formula = rated === null || s === null ? null : s <= shortS ? short * rated : Math.sqrt((i2 * rated * rated * scale) / s);
    // Note 3: the formula is for surges over the derated contact current, so it never limits one below that.
    const derated = times(factor, rated);
    const limit = formula === null || derated === null || Number.isNaN(derated) ? formula : Math.max(formula, derated);
    checks.push(judge({ id: "surge-transient", source: "relay", unit: "A", applied: r.num("surge_i"), rated, limit, ceiling: rated === null ? null : short * rated }));
  }
  return checks;
};

const switches: Screen = (r, notes) => {
  const load = r.pick("load") as keyof typeof SWITCHES.military;
  const kind = r.pick("rating_kind") === "per-load" ? SWITCHES.military : SWITCHES.commercial;
  const row = kind[load];
  const thermostatic = r.pick("switch_type") === "thermostatic";
  const t = r.ambient;
  const usable = t !== null && !Number.isNaN(t);
  const below = usable && t < SWITCHES.lowC;
  if (below) notes.push("switch-below-zero");
  const factor = !row ? NaN : !usable || below ? null : t > SWITCHES.highC && !thermostatic ? row[1] : row[0];
  const rated = r.num("i_rated");
  return [judge({
    id: "current", source: "switch", unit: "A", applied: r.num("i_applied"), rated,
    limit: times(factor, rated), ceiling: row ? times(row[0], rated) : null, factor: factor === null || Number.isNaN(factor) ? null : factor, none: below,
  })];
};

const wireRow = (awg: string) => WIRE_CURRENTS.find((w) => w[0] === awg);

const connector: Screen = (r, notes) => {
  const working = r.num("v_rated");
  const dwv = r.num("dwv");
  const a = times(CONNECTORS.workingVoltage, working);
  const b = times(CONNECTORS.dielectricTest, dwv);
  notes.push("connector-voltage");
  const checks = [
    // "Whichever is lower" needs both figures; either alone can already fail the line.
    judge({ id: "voltage", source: "connector", unit: "V", applied: r.num("v_applied"), rated: working, limit: a === null || b === null ? null : lowest(a, b), ceiling: lowest(a, b) }),
    judge({ id: "temperature", source: "connector", unit: "°C", applied: r.ambient, rated: r.deg("temp_rated"), limit: r.deg("temp_rated") === null ? null : r.deg("temp_rated")! - CONNECTORS.temperatureMargin }),
  ];
  const awg = r.pick("awg");
  const bundle = r.pick("bundle");
  const row = wireRow(awg);
  const amps = !row ? (awg === "" ? null : NaN) : bundle === "single" ? row[1] : bundle === "bundled" ? row[2] : NaN;
  notes.push("connector-current");
  // The wire table stops at 70 °C ambient. Above it a current over the table still fails; one under it has no figure.
  const applied = r.num("i_applied");
  const t = r.ambient;
  const hot = t !== null && !Number.isNaN(t) && t > WIRE_AMBIENT_MAX;
  const over = amps !== null && applied !== null && applied > amps;
  checks.push(judge({ id: "current", source: "wire", unit: "A", applied, limit: amps, none: hot && !over && !Number.isNaN(amps) }));
  return checks;
};

const wire: Screen = (r, notes) => {
  notes.push("wire-vacuum");
  const awg = r.pick("awg");
  const bundle = r.pick("bundle");
  const insulation = r.pick("insulation");
  const row = wireRow(awg);
  const table = !row ? (awg === "" ? null : NaN) : bundle === "single" ? row[1] : bundle === "bundled" ? row[2] : NaN;
  const share_ = insulation === "" ? null : (WIRE_INSULATION[insulation as keyof typeof WIRE_INSULATION] ?? NaN);
  const t = r.ambient;
  const hot = t !== null && !Number.isNaN(t) && t > WIRE_AMBIENT_MAX;
  const known = times(share_, table);
  return [judge({
    id: "current", source: "wire", unit: "A", applied: r.num("i_applied"), rated: table,
    limit: t === null ? null : Number.isNaN(t) ? NaN : known,
    ceiling: times(Math.max(...Object.values(WIRE_INSULATION)), table), factor: share_ === null || Number.isNaN(share_) ? null : share_, none: hot,
  })];
};

const SCREENS: Record<DeratingCategory, Screen> = {
  "cap-ceramic": capacitor("ceramic"),
  "cap-glass": capacitor("glass"),
  "cap-film": capacitor("film"),
  "cap-tantalum-solid": capacitor("tantalum-solid"),
  "cap-tantalum-wet": capacitor("tantalum-wet"),
  "cap-tantalum-foil": capacitor("tantalum-foil"),
  resistor,
  "thermistor-ptc": (r) => [share(r, "power", "thermistor", "W", "p_rated", "p_applied", THERMISTORS.ptcPower)],
  "thermistor-ntc": (r, notes) => {
    notes.push("ntc-dissipation");
    return [
      judge({ id: "case", source: "thermistor", unit: "°C", applied: r.deg("case_applied"), limit: THERMISTORS.ntcCaseMax }),
      // The other half of the rule ("dissipation constant … 50 times") is not clear enough to compute.
      judge({ id: "dissipation", source: "thermistor", unit: "W", applied: null, limit: null, none: true }),
    ];
  },
  diode: (r) => {
    const row = DIODES.general;
    const checks = [
      share(r, "voltage", "diode", "V", "v_rated", "v_applied", row.piv),
      share(r, "current", "diode", "A", "i_rated", "i_applied", row.forwardCurrent),
      diodeJunction(r, row),
    ];
    if (r.given("surge_rated", "surge_applied")) checks.push(share(r, "surge-current", "diode", "A", "surge_rated", "surge_applied", row.surgeCurrent));
    return checks;
  },
  "diode-regulator": (r) => [
    share(r, "power", "diode", "W", "p_rated", "p_applied", DIODES.regulator.power),
    share(r, "current", "diode", "A", "i_rated", "i_applied", DIODES.regulator.zenerCurrent),
    diodeJunction(r, DIODES.regulator),
  ],
  "diode-reference": (r, notes) => {
    notes.push("reference-current");
    return [diodeJunction(r, DIODES.reference)];
  },
  "diode-tvs": (r) => [share(r, "power", "diode", "W", "p_rated", "p_applied", DIODES.tvs.power), diodeJunction(r, DIODES.tvs)],
  "diode-tvs-bidirectional": (r, notes) => {
    notes.push("bidirectional-no-cap");
    const row = DIODES["tvs-bidirectional"];
    return [share(r, "power", "diode", "W", "p_rated", "p_applied", row.power), diodeJunction(r, row)];
  },
  "diode-varactor": (r) => {
    const row = DIODES.varactor;
    return [
      share(r, "power", "diode", "W", "p_rated", "p_applied", row.power),
      share(r, "voltage", "diode", "V", "v_rated", "v_applied", row.reverseVoltage),
      share(r, "current", "diode", "A", "i_rated", "i_applied", row.forwardCurrent),
      diodeJunction(r, row),
    ];
  },
  "diode-current-regulator": (r) => {
    const row = DIODES["current-regulator"];
    return [share(r, "voltage", "diode", "V", "v_rated", "v_applied", row.peakVoltage), diodeJunction(r, row)];
  },
  transistor: (r) => [...transistorRows(r), transistorJunction(r, TRANSISTORS.tj)],
  "mosfet-power": (r, notes) => {
    notes.push("mosfet-radiation");
    return [...transistorRows(r), share(r, "gate-source", "transistor", "V", "vgs_rated", "vgs_applied", POWER_MOSFETS.gateSource), transistorJunction(r, POWER_MOSFETS.tj)];
  },
  "pem-digital": pem("digital"),
  "pem-linear": pem("linear"),
  "ic-digital": monolithic("digital"),
  "ic-linear": monolithic("linear"),
  hybrid: (r, notes) => {
    notes.push("hybrid-electrical");
    const rated = r.deg("temp_rated");
    return [judge({ id: "case", source: "hybrid", unit: "°C", applied: r.deg("case_applied"), rated, limit: rated === null ? null : lowest(HYBRID_CASE.factor * rated, HYBRID_CASE.max), ceiling: HYBRID_CASE.max })];
  },
  crystal: (r, notes) => {
    notes.push("crystal-one");
    const by = r.pick("derate_by");
    return [by === "power" ? share(r, "power", "crystal", "W", "p_rated", "p_applied", CRYSTALS.power) : share(r, "current", "crystal", "A", "i_rated", "i_applied", by === "current" ? CRYSTALS.current : NaN)];
  },
  "oscillator-digital": oscillator("digital"),
  "oscillator-linear": oscillator("linear"),
  magnetic,
  filter: (r) => [
    share(r, "voltage", "filter", "V", "v_rated", "v_applied", FILTERS.voltage),
    share(r, "current", "filter", "A", "i_rated", "i_applied", FILTERS.current),
    ambientUnder(r, "filter", FILTERS.ambientMax, FILTERS.ambientBelow),
  ],
  fuse,
  relay,
  switch: switches,
  connector,
  wire,
  heater: (r, notes) => {
    notes.push("heater-recommended");
    return [
      judge({ id: "current", source: "heater", unit: "A", applied: r.num("i_applied"), limit: r.num("i_recommended") }),
      judge({ id: "voltage", source: "heater", unit: "V", applied: r.num("v_applied"), limit: r.num("v_recommended") }),
      ambientUnder(r, "heater", HEATERS.ambientMax, HEATERS.ambientBelow),
    ];
  },
};

/** `ambient` is the list's temperature; a line's own `temp` goes before it. */
export function screenDerating(category: DeratingCategory, inputs: DeratingInputs, ambient = ""): DeratingResult {
  const notes: DeratingNote[] = [];
  const checks = SCREENS[category](reader(inputs, ambient), notes);
  const has = (s: DeratingCheck["status"]) => checks.some((c) => c.status === s);
  const status: DeratingStatus = has("fail") ? "fail" : has("invalid") ? "invalid" : !has("pass") ? "empty" : has("missing") || has("none") ? "partial" : "pass";
  return { status, checks, notes };
}
