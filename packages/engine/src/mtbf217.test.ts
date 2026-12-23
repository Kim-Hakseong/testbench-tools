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

  it("refuses what it cannot compute", () => {
    expect(mtbf217Part({ family: "nope", levels: {}, values: {} }).ok).toBe(false);
    const levels = { piQ: "M", piE: "GB Ground Benign" };
    expect(mtbf217Part({ family: "capacitor-CQ", levels, values: { piT: 25, piC: 1, piV: 1.2 } })).toEqual(
      { ok: false, error: "piV (voltage stress ratio ((DC + peak AC) / rated)) must be between 0 and 1" });
    expect(mtbf217Part({ family: "capacitor-CQ", levels, values: { piT: NaN, piC: 1, piV: 0.5 } }).ok).toBe(false);
    expect(mtbf217Part({ family: "capacitor-CQ", levels: { piQ: "toString", piE: "GB Ground Benign" }, values: { piT: 25, piC: 1, piV: 0.5 } }).ok).toBe(false);
  });
});
