import { describe, expect, it } from "vitest";
import { MTBF217_FAMILIES, mtbf217Part } from "./mtbf217";
import vectors from "../vectors/mtbf217.json";

const fpmh = (family: string, levels: Record<string, string>, values: Record<string, number>) => {
  const r = mtbf217Part({ family, levels, values });
  if (!r.ok) throw new Error(r.error);
  return r.fpmh;
};

describe("MIL-HDBK-217F part stress models", () => {
  it("agrees with the desktop engine on every family", () => {
    expect(new Set(vectors.cases.map((c) => c.family)).size).toBe(MTBF217_FAMILIES.length);
    for (const c of vectors.cases) {
      const got = fpmh(c.family, c.levels as unknown as Record<string, string>, c.values as unknown as Record<string, number>);
      expect(Math.abs(got / c.fpmh - 1), c.family).toBeLessThan(1e-9);
    }
  });

  it("handbook example, p. 5-20: CMOS gate array, .15", () => {
    expect(fpmh("ic-mos-digital",
      { C1: "101 to 1000 gates", C2: "Hermetic DIP glass seal", piE: "AIC Airborne Inhabited Cargo", piQ: "Screened groups 1 and 3 B-level (80 points)" },
      { piT: 50, C2: 24, piL: 3 })).toBeCloseTo(0.15, 2);
  });

  it("handbook example, p. 6-25: dual transistor, .011", () => {
    const levels = { piA: "Linear amplification", piQ: "JAN", piE: "NS Naval Sheltered" };
    expect(fpmh("transistor-bipolar", levels, { piT: 62, piR: 0.35, piS: 0.5 }) +
      fpmh("transistor-bipolar", levels, { piT: 59, piR: 0.35, piS: 0.3 })).toBeCloseTo(0.011, 3);
  });

  it("handbook example, p. 5-20 to 5-21: Flotox EEPROM, .93", () => {
    expect(fpmh("memory-eeprom",
      { C1: "Above 64K to 256K bits", C2: "Hermetic DIP glass seal", piE: "AUC Airborne Uninhabited Cargo", A1: "Above 7K to 15K", piECC: "No on-chip ECC", piQ: "Class B-1" },
      { piT: 80, C2: 28, life: 10000, B1size: 131072, B1temp: 80, piL: 3 })).toBeCloseTo(0.93, 1);
  });

  it("handbook example, p. 16-3 to 16-4: surface mount board, .23 / 629,767 h", () => {
    const levels = { piLC: "Leadless", alphaS: "Epoxy/glass laminate", alphaCC: "Plastic", CR: "Military ground", piE: "GF Ground Fixed" };
    const got = fpmh("board-smt", levels, { d: 740, h: 5, Trise: 10, years: 20 });
    expect(Math.abs(got / ((0.23 / 629767) * 1e6) - 1)).toBeLessThan(1e-3);
    // 15 * 21 = 7 * (21 + 24): board and package grow alike, so there is no strain.
    expect(fpmh("board-smt", levels, { d: 740, h: 5, Trise: 24, years: 20 })).toBe(0);
    expect(mtbf217Part({ family: "board-smt", levels: { ...levels, piE: "ML Missile Launch" }, values: { d: 740, h: 5, Trise: 10, years: 20 } }).ok).toBe(false);
  });

  it("through hole board, p. 16-1", () => {
    expect(fpmh("board-pth", { hand: "Added for each hand soldered hole", piQ: "Lower", piE: "GM Ground Mobile" }, { N1: 500, N2: 20, piC: 2 }))
      .toBeCloseTo(0.000017 * (500 + 20 * 14) * 2 * 7, 12);
  });

  it("refuses what it cannot compute", () => {
    // The handbook prints N/A for mechanical relays in a cannon launch.
    const relay = mtbf217Part({
      family: "relay-mechanical-85C",
      levels: { piL: "Resistive load", piC: "SPST", piCYC: "MIL-SPEC", piF: "0-5 A polarized - Meter movement", piQ: "M", piE: "CL Cannon Launch" },
      values: { piT: 40, piL: 0.5, piCYC: 1 },
    });
    expect(relay).toEqual({ ok: false, error: 'piE: the handbook gives no value for "CL Cannon Launch"' });
    expect(mtbf217Part({ family: "nope", levels: {}, values: {} }).ok).toBe(false);
    const levels = { piQ: "M", piE: "GB Ground Benign" };
    expect(mtbf217Part({ family: "capacitor-CQ", levels, values: { piT: 25, piC: 1, piV: 1.2 } })).toEqual(
      { ok: false, error: "piV (voltage stress ratio ((DC + peak AC) / rated)) must be between 0 and 1" });
    expect(mtbf217Part({ family: "capacitor-CQ", levels, values: { piT: NaN, piC: 1, piV: 0.5 } }).ok).toBe(false);
    expect(mtbf217Part({ family: "capacitor-CQ", levels: { piQ: "toString", piE: "GB Ground Benign" }, values: { piT: 25, piC: 1, piV: 0.5 } }).ok).toBe(false);
  });
});
