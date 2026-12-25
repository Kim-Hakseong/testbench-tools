// Ideal ADC transfer with the choices data sheets make differently: divisor,
// output coding and quantiser. scaling.ts keeps the plain unipolar pair.

export type AdcCoding = "unipolar" | "offset" | "twos";

export interface AdcSetup {
  bits: number; // 1..32
  /** Volts at full scale: the range is 0…vref (unipolar) or −vref…+vref. */
  vref: number;
  coding: AdcCoding;
  /** true: the highest code reads exactly vref. false: the range is split into 2^N steps. */
  topIsVref: boolean;
  /** Code changes half an LSB before the nominal voltage ("round") or at it ("floor"). */
  quantiser: "round" | "floor";
}

/** Steps between 0 V and vref. */
export function adcSteps({ bits, coding, topIsVref }: AdcSetup): number {
  return 2 ** (coding === "unipolar" ? bits : bits - 1) - (topIsVref ? 1 : 0);
}

export const adcLsb = (s: AdcSetup): number => s.vref / adcSteps(s);

/** Lowest and highest step as signed numbers. */
export function adcStepRange({ bits, coding }: AdcSetup): [number, number] {
  return coding === "unipolar" ? [0, 2 ** bits - 1] : [-(2 ** (bits - 1)), 2 ** (bits - 1) - 1];
}

/** The bits the converter puts out for a step, as an unsigned number. */
export function adcRaw(step: number, { bits, coding }: AdcSetup): number {
  if (coding === "offset") return step + 2 ** (bits - 1);
  return step < 0 ? step + 2 ** bits : step;
}

/** The step behind the output bits; the inverse of adcRaw. */
export function adcStep(raw: number, { bits, coding }: AdcSetup): number {
  const half = 2 ** (bits - 1);
  return coding === "offset" ? raw - half : coding === "twos" && raw >= half ? raw - 2 * half : raw;
}

export type AdcCodeText = { ok: true; raw: number; step: number } | { ok: false; reason: "syntax" | "range"; min: number; max: number };

/**
 * Reads a typed code: decimal, 0x… or 0b…. With two's complement a minus sign
 * gives the signed value, and a number above the positive half is taken as the
 * bits read into an unsigned variable.
 */
export function parseAdcCode(text: string, s: AdcSetup): AdcCodeText {
  const [low, high] = adcStepRange(s), max = 2 ** s.bits - 1, min = s.coding === "twos" ? low : 0;
  const m = /^([+-]?)(\d+|0x[0-9a-f]+|0b[01]+)$/i.exec(text.trim().replace(/−/g, "-").replace(/_/g, ""));
  if (!m) return { ok: false, reason: "syntax", min, max: s.coding === "twos" ? high : max };
  const v = Number(m[2]) * (m[1] === "-" ? -1 : 1);
  if (v < min || v > max) return { ok: false, reason: "range", min, max: s.coding === "twos" ? high : max };
  const raw = v < 0 ? v + 2 ** s.bits : v;
  return { ok: true, raw, step: adcStep(raw, s) };
}

/** The step for a voltage at the converter, and whether it lies outside the range. */
export function adcQuantise(volts: number, s: AdcSetup): { step: number; clipped: boolean } {
  const [low, high] = adcStepRange(s), exact = (volts * adcSteps(s)) / s.vref;
  // 1.1 V / 1 mV is 1100.0000000000002 in floating point, and 0.3 V / 0.1 V 2.9999999999999996.
  const near = Math.round(exact), clean = Math.abs(exact - near) < 1e-9 * Math.max(1, Math.abs(exact)) ? near : exact;
  const step = s.quantiser === "round" ? Math.floor(clean + 0.5) : Math.floor(clean);
  return { step: Math.min(high, Math.max(low, step)) + 0, clipped: step < low || step > high };
}

/** Input voltages that give this step, first and last; the end steps take everything beyond. */
export function adcBand(step: number, s: AdcSetup): [number, number] {
  const from = step - (s.quantiser === "round" ? 0.5 : 0);
  return [from * adcLsb(s), (from + 1) * adcLsb(s)];
}

/** Signal-to-noise ratio of an ideal converter for a full-scale sine, in dB: 20·log10(2^N·√1.5). */
export const idealSnr = (bits: number): number => 20 * Math.log10(2 ** bits * Math.sqrt(1.5));
/** Effective number of bits for a measured SINAD in dB: the inverse of idealSnr. */
export const enobFromSinad = (db: number): number => (db - 20 * Math.log10(Math.sqrt(1.5))) / (20 * Math.log10(2));
