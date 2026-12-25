import { describe, expect, it } from "vitest";
import { adcBand, adcLsb, adcQuantise, adcRaw, adcStep, adcStepRange, adcSteps, enobFromSinad, idealSnr, parseAdcCode, type AdcSetup } from "./adc";
import { adcToVoltage, voltageToAdc } from "./scaling";

const setup = (p: Partial<AdcSetup> = {}): AdcSetup => ({ bits: 12, vref: 3.3, coding: "unipolar", topIsVref: true, quantiser: "round", ...p });

describe("ADC setups", () => {
  it("with the first settings is the calculation the page always had", () => {
    for (const bits of [8, 10, 12, 14, 16, 24]) {
      const s = setup({ bits });
      for (const v of [-1, 0, 0.4999, 1.65, 2.2, 3.3, 5]) expect(adcQuantise(v, s).step).toBe(voltageToAdc(v, bits, 3.3));
      expect(adcLsb(s)).toBe(adcToVoltage(0, bits, 3.3).lsb);
    }
  });
  it("ADS1115 data sheet SBAS444, ideal output codes: 16 bits, two's complement, ±FS in 2^15 steps", () => {
    const s = setup({ bits: 16, vref: 4.096, coding: "twos", topIsVref: false });
    expect(adcLsb(s)).toBe(125e-6);
    for (const [volts, code] of [[4.096, 0x7fff], [4.096 * (32767 / 32768), 0x7fff], [125e-6, 1], [0, 0], [-125e-6, 0xffff], [-4.096, 0x8000]] as const)
      expect(adcRaw(adcQuantise(volts, s).step, s), String(volts)).toBe(code);
    expect(parseAdcCode("0xFFFF", s)).toEqual({ ok: true, raw: 65535, step: -1 });
    expect(parseAdcCode("-1", s)).toEqual({ ok: true, raw: 65535, step: -1 });
    expect(parseAdcCode("65535", s)).toEqual({ ok: true, raw: 65535, step: -1 });
  });
  it("offset binary: STM32 differential input, half scale is 0 V", () => {
    const s = setup({ coding: "offset", topIsVref: false });
    expect(adcStep(2048, s)).toBe(0);
    expect(adcStep(0, s) * adcLsb(s)).toBeCloseTo(-3.3, 12);
    expect(adcRaw(adcQuantise(3.3, s).step, s)).toBe(4095);
  });
  it("raw bits and steps are inverses at both ends for every coding", () => {
    for (const coding of ["unipolar", "offset", "twos"] as const) for (const bits of [1, 8, 12, 24, 32]) {
      const s = setup({ bits, coding }), [low, high] = adcStepRange(s);
      for (const k of [low, high, 0, -1].filter((x) => x >= low && x <= high)) expect(adcStep(adcRaw(k, s), s)).toBe(k);
      expect(adcRaw(low, s)).toBe(coding === "twos" ? 2 ** (bits - 1) : 0);
      if (bits > 1) expect(high * adcLsb(s)).toBeCloseTo(3.3, 9);
    }
    expect(adcSteps(setup({ topIsVref: false }))).toBe(4096);
  });
  it("floor and round, bands and clipping", () => {
    const f = setup({ vref: 4.096, topIsVref: false, quantiser: "floor" }), r = { ...f, quantiser: "round" as const };
    expect(adcQuantise(1.0009, f).step).toBe(1000);
    expect(adcQuantise(1.0009, r).step).toBe(1001);
    for (let k = 0; k < 4096; k++) expect(adcQuantise(k / 1000, f).step, String(k)).toBe(k); // no step lost to rounding
    expect(adcBand(1000, f).map((x) => +x.toFixed(9))).toEqual([1, 1.001]);
    expect(adcBand(1000, r).map((x) => +x.toFixed(9))).toEqual([0.9995, 1.0005]);
    expect(adcQuantise(9, f)).toEqual({ step: 4095, clipped: true });
    expect(adcQuantise(-1, f)).toEqual({ step: 0, clipped: true });
  });
  it("refuses what is no code", () => {
    expect(parseAdcCode("4096", setup())).toEqual({ ok: false, reason: "range", min: 0, max: 4095 });
    expect(parseAdcCode("-1", setup())).toMatchObject({ ok: false, reason: "range" });
    expect(parseAdcCode("1.5", setup())).toMatchObject({ ok: false, reason: "syntax" });
    expect(parseAdcCode("0b1000_0000_0000", setup())).toMatchObject({ raw: 2048 });
    expect(parseAdcCode("40000", setup({ bits: 16, coding: "twos" }))).toMatchObject({ step: -25536 });
  });
  it("SNR and ENOB: the usual 6.02 N + 1.76 dB", () => {
    expect(idealSnr(12)).toBeCloseTo(6.0206 * 12 + 1.7609, 3);
    expect(enobFromSinad(74)).toBeCloseTo((74 - 1.76) / 6.02, 2);
    for (const n of [8, 12, 16, 24]) expect(enobFromSinad(idealSnr(n))).toBeCloseTo(n, 10);
  });
});
