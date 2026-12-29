// Derating limits copied from NASA EEE-INST-002 (NASA/TP-2003-212242, May 2003,
// with Addendum 1 of April 2008), a public document of the Goddard Space Flight
// Center: https://nepp.nasa.gov . Numbers only, as printed. Where the pages say
// something that can be read two ways, the stricter reading is taken in
// derating.ts and named there.
//
// The same pages were read a second time without sight of this file
// (../vectors/derating-reread.json); derating.test.ts compares the two.

/** Where a limit is printed. `page` is the number at the foot of that section. */
export interface DeratingSource {
  section: string;
  table: string;
  page: string;
  /** Page of the PDF file, counted from 1. */
  pdfPage: number;
}

const at = (section: string, table: string, page: string, pdfPage: number): DeratingSource => ({ section, table, page, pdfPage });

export const DERATING_SOURCES = {
  capacitor: at("C1", "Table 4", "23 of 23", 44),
  connector: at("C2", "Table 5", "54 of 54", 100),
  crystal: at("C3", "Table 4", "5 of 5", 107),
  oscillator: at("C4", "Table 4", "10 of 10", 119),
  filter: at("F2", "Table 4", "4 of 4", 142),
  fuse: at("F3", "Table 4", "7 of 7", 151),
  heater: at("H1", "Table 4", "4 of 4", 157),
  magnetics: at("M1", "Table 4", "11 of 11", 170),
  hybrid: at("M2", "Hybrid Microcircuit Derating Requirements", "12 of 12", 184),
  microcircuit: at("M3", "Table 4", "15 of 15", 201),
  pem: at("M4", "Table 4", "10 of 10", 213),
  relay: at("R1", "Table 4", "15 of 15", 230),
  resistor: at("R2", "Table 4", "24 of 24", 256),
  diode: at("S1", "Table 4 (diodes)", "12 of 13", 270),
  transistor: at("S1", "Table 4 (transistors)", "13 of 13", 271),
  switch: at("S2", "Table 4", "18 of 18", 291),
  thermistor: at("T1", "Table 4", "10 of 10", 303),
  wire: at("W1", "Table 4A", "30 of 32", 335),
} as const;

export type DeratingSourceId = keyof typeof DERATING_SOURCES;

/** C1 Table 4: voltage factor and the ambient temperature it is given for; `high` is the second line of a tantalum row. */
export const CAPACITORS = {
  ceramic: { factor: 0.6, maxC: 110 },
  glass: { factor: 0.5, maxC: 110 },
  film: { factor: 0.6, maxC: 85 },
  "tantalum-foil": { factor: 0.5, maxC: 70 },
  "tantalum-wet": { factor: 0.6, maxC: 70, high: { factor: 0.4, maxC: 110 } },
  "tantalum-solid": { factor: 0.5, maxC: 70, high: { factor: 0.3, maxC: 110 } },
} as const;

/** C1 Table 4 note 2: below this applied voltage, CCR, CKR and CDR styles are to be rated at least the second figure. */
export const CERAMIC_LOW_VOLTAGE = { appliedBelow: 10, ratedAtLeast: 100 } as const;

/** R2 Table 4. `t1`, `t2`, `t3` in °C; null where the table sends the reader to the part's own specification. */
export const RESISTORS = [
  { style: "Others", power: 0.5, voltage: 0.8, t1: null, t2: null, t3: null },
  { style: "G311P672", power: 0.6, voltage: 0.8, t1: 70, t2: 94, t3: 110 },
  { style: "G311P683", power: 0.6, voltage: 0.8, t1: 125, t2: 185, t3: 225 },
  { style: "G311P742", power: 0.6, voltage: 0.8, t1: 125, t2: 155, t3: 175 },
  { style: "RBR 1%", power: 0.6, voltage: 0.8, t1: 125, t2: 137, t3: 145 },
  { style: "RBR 0.5%", power: 0.35, voltage: 0.8, t1: 125, t2: 132, t3: 145 },
  { style: "RBR 0.1%", power: 0.25, voltage: 0.8, t1: 125, t2: 130, t3: 145 },
  { style: "RWR", power: 0.6, voltage: 0.8, t1: 25, t2: 160, t3: 250 },
  { style: "RCR", power: 0.6, voltage: 0.8, t1: 70, t2: null, t3: null },
  { style: "RER", power: 0.6, voltage: 0.8, t1: 25, t2: 160, t3: 250 },
  { style: "RTR", power: 0.6, voltage: 0.8, t1: 85, t2: 124, t3: 150 },
  { style: "RLR 100ppm", power: 0.6, voltage: 0.8, t1: 70, t2: 118, t3: 150 },
  { style: "RLR 350ppm", power: 0.6, voltage: 0.8, t1: 70, t2: 103, t3: 125 },
  { style: "RNX", power: 0.6, voltage: 0.8, t1: 125, t2: 155, t3: 175 },
  { style: "RM", power: 0.6, voltage: 0.8, t1: 70, t2: 118, t3: 150 },
  { style: "RZ", power: 0.6, voltage: 0.8, t1: 70, t2: 103, t3: 125 },
] as const;

/** S1 Table 4, diodes. Factors of the rating; `tjCap`: the row carries note 1. */
export const DIODES = {
  general: { piv: 0.7, surgeCurrent: 0.5, forwardCurrent: 0.5, tj: 0.8, tjCap: true },
  varactor: { power: 0.5, reverseVoltage: 0.75, forwardCurrent: 0.75, tj: 0.8, tjCap: true },
  regulator: { power: 0.5, zenerCurrent: 0.75, tj: 0.8, tjCap: true },
  reference: { tj: 0.8, tjCap: true },
  tvs: { power: 0.5, tj: 0.8, tjCap: true },
  "tvs-bidirectional": { power: 0.5, tj: 0.8, tjCap: false },
  "current-regulator": { peakVoltage: 0.8, tj: 0.8, tjCap: true },
} as const;

/** S1 Table 4, transistors: "All", and the rows for power MOSFETs. */
export const TRANSISTORS = { power: 0.6, current: 0.75, voltage: 0.75, tj: 0.8 } as const;
export const POWER_MOSFETS = { gateSource: 0.6, sourceDrain: 0.75, tj: 0.8 } as const;

/** "Do not exceed Tj = max °C or `below` °C under the maker's maximum, whichever is lower." */
export const TJ_CAPS = {
  diode: { max: 125, below: 40 },
  transistor: { max: 125, below: 40 },
  microcircuit: { max: 110, below: 40 },
  oscillator: { max: 110, below: 40 },
  pemPower: { max: 110, below: 40 },
} as const;

/** M3 Table 4. `regulator` is note 1: derate VIN − VOUT of a voltage regulator. */
export const MICROCIRCUITS = {
  digital: { supply: 0.9, power: 0.8, tj: 0.8, outputCurrent: 0.8, clock: 0.8 },
  linear: { supply: 0.8, power: 0.75, tj: 0.75, outputCurrent: 0.8, clock: 0.8 },
  regulatorDifferential: 0.9,
  lowVoltageBelow: 5,
} as const;

/** M4 Table 4. `supplyStep`: nominal + step × (maximum − nominal). */
export const PEMS = {
  digital: { supplyStep: 0.5, inputVoltage: null, tj: 0.8, tjMax: 95, outputCurrent: 0.8, frequency: 0.8 },
  linear: { supplyStep: 0.8, inputVoltage: 0.8, tj: 0.7, tjMax: 85, outputCurrent: 0.7, frequency: 0.7 },
} as const;

export const HYBRID_CASE = { factor: 0.75, max: 80 } as const;
export const CRYSTALS = { current: 0.5, power: 0.25 } as const;

/** C4 Table 4. */
export const OSCILLATORS = {
  digital: { supply: 0.9, tj: 0.8, outputCurrent: 0.8 },
  linear: { supply: 0.8, tj: 0.75, outputCurrent: 0.8 },
} as const;

/** F2 and H1: "max °C or `below` °C less than the maximum rated temperature, whichever is less". */
export const FILTERS = { current: 0.5, voltage: 0.5, ambientMax: 85, ambientBelow: 30 } as const;
export const HEATERS = { ambientMax: 85, ambientBelow: 30 } as const;

/** F3 Table 4: rated amperes and current factor; no other rating is listed. */
export const FUSES: readonly (readonly [number, number])[] = [
  [2, 0.5], [2.5, 0.5], [3, 0.5], [4, 0.5], [5, 0.5], [7, 0.5], [10, 0.5], [15, 0.5],
  [1, 0.45], [1.5, 0.45],
  [0.75, 0.4],
  [0.5, 0.4], [0.375, 0.35], [0.25, 0.3], [0.125, 0.25],
];
/** F3 Table 4: additional derating per °C of fuse body above `above`; note 5: voltage of 125 V fuses. */
export const FUSE_EXTRA = { perDegree: 0.002, above: 25, arcRatedVoltage: 125, arcLimit: 50, approvalAtOrBelow: 0.5 } as const;

/** R1 Table 4: I derated = I rated × T × R × L. */
export const RELAYS = {
  load: { switching: 1, carry: 1.5, other: 0.8 },
  rate: { over10: 0.85, from1to10: 0.9, under1: 0.85 },
  /** Temperature ranges as printed, in °C. */
  temperature: [
    { from: 85, to: 125, factor: 0.7 },
    { from: 40, to: 84, factor: 0.85 },
    { from: -20, to: 39, factor: 0.9 },
    { from: -65, to: -21, factor: 0.85 },
  ],
  /** Surges: up to `shortS`, Imax ≤ factor × rated; longer, Imax² × t ≤ i2 × rated² × scale. */
  surge: { shortS: 10e-6, factor: 4, i2: 16, scale: 1e-5 },
} as const;

/** S2 Table 4: factor of the rated load, at 0 to 85 °C and above 85 °C. */
export const SWITCHES = {
  /** Parts rated for the kind of load switched: factor of that rating. */
  military: { resistive: [0.75, 0.6], inductive: [0.75, 0.6], capacitive: [0.75, 0.6] },
  /** Parts with a resistive rating only: factor of the resistive rating. */
  commercial: { resistive: [0.75, 0.6], inductive: [0.4, 0.3], capacitive: [0.25, 0.2] },
  lowC: 0,
  highC: 85,
} as const;

/** C2 Table 5. */
export const CONNECTORS = { dielectricTest: 0.25, workingVoltage: 0.75, temperatureMargin: 25 } as const;

/** W1 Table 4A: AWG, single wire A, bundled or multi-conductor A. 200 °C wire, ambient 70 °C or less, hard vacuum. */
export const WIRE_CURRENTS: readonly (readonly [string, number, number])[] = [
  ["30", 1.3, 0.7], ["28", 1.8, 1.0], ["26", 2.5, 1.4], ["24", 3.3, 2.0], ["22", 4.5, 2.5], ["20", 6.5, 3.7], ["18", 9.2, 5.0], ["16", 13.0, 6.5],
  ["14", 19.0, 8.5], ["12", 25.0, 11.5], ["10", 33.0, 16.5], ["8", 44.0, 23.0], ["6", 60.0, 30.0], ["4", 81.0, 40.0], ["2", 108.0, 50.0], ["0", 147.0, 75.0], ["00", 169.0, 87.5],
];
/** W1 Table 4A note 2: share of the table by the wire's temperature rating. */
export const WIRE_INSULATION = { "200": 1, "150": 0.8, "135": 0.7, "260": 1.15 } as const;
export const WIRE_AMBIENT_MAX = 70;

/** M1 Table 4: maximum operating temperature of the class and the derated one. */
export const MAGNETICS = {
  classes: [
    { id: "85", rated: 85, derated: 65 },
    { id: "105", rated: 105, derated: 85 },
    { id: "125", rated: 125, derated: 105 },
    { id: "130", rated: 130, derated: 110 },
    { id: "150", rated: 150, derated: 130 },
  ],
  /** Class C, "> +125 °C": the maximum less this. */
  classCBelow: 20,
  /** Note 1c: ratings other than the military classes. */
  otherFactor: 0.75,
  /** Note 1a: allowance for hot spots, part of the operating temperature. */
  hotSpot: 10,
  voltage: 0.5,
} as const;

/** T1 Table 4, self-heating mode. */
export const THERMISTORS = { ptcPower: 0.5, ntcCaseMax: 100 } as const;
