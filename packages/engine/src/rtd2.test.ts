import { describe, expect, it } from "vitest";
import { rtdCelsius, rtdOhms, rtdResistance, rtdTemperature, rtdTolerance } from "./rtd";

describe("Pt100 over the whole range of IEC 60751", () => {
  it("gives the values printed in the tables of the standard", () => {
    for (const [t, r] of [[-200, 18.52], [-150, 39.72], [-100, 60.26], [-50, 80.31], [-10, 96.09], [0, 100], [100, 138.51], [400, 247.09], [850, 390.48]] as const) expect(rtdOhms(t)!.toFixed(2)).toBe(r.toFixed(2));
  });
  it("is the older function from 0 °C up", () => {
    for (let t = 0; t <= 850; t += 0.5) {
      expect(rtdOhms(t, 1000)).toBeCloseTo(rtdResistance(t, 1000)!, 9);
      expect(rtdCelsius(rtdOhms(t)!)).toBeCloseTo(rtdTemperature(rtdOhms(t)!) ?? 0, 9);
    }
  });
  it("comes back to the same temperature, and refuses what is outside", () => {
    for (let t = -200; t <= 850; t += 0.37) expect(rtdCelsius(rtdOhms(t)!), String(t)).toBeCloseTo(t, 7);
    expect(rtdOhms(-200.1)).toBeNull();
    expect(rtdOhms(NaN)).toBeNull();
    expect(rtdCelsius(18)).toBeNull();
    expect(rtdCelsius(391)).toBeNull();
    expect(rtdCelsius(rtdOhms(-200)!)).toBeCloseTo(-200, 7);
  });
  it("tolerance classes", () => {
    expect(rtdTolerance(100, "B")).toBeCloseTo(0.8, 12);
    expect(rtdTolerance(-100, "A")).toBeCloseTo(0.35, 12);
    expect(rtdTolerance(0, "AA")).toBe(0.1);
  });
});
