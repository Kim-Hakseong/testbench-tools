import { describe, expect, it } from "vitest";
import vectors from "../vectors/cantiming.json";
import { CAN_CONTROLLERS, canHalCode, canRegisters, canTimingExact, canTimings, split, type CanControllerId, type CanTiming, type Phase } from "./cantiming";

const controller = (id: CanControllerId) => CAN_CONTROLLERS.find((c) => c.id === id)!;
const phase = ([prescaler, seg1, seg2, jump]: number[]): Phase => ({ prescaler: prescaler!, seg1: seg1!, seg2: seg2!, jump: jump!, quanta: 1 + seg1! + seg2!, samplePoint: 0, rate: 0, error: 0 });

describe("search, against python-can", () => {
  it("finds every exact classic setting, and a sample point as close as any", () => {
    for (const v of vectors.classic) {
      const all = canTimings({ controller: controller("bxcan"), clock: v.clock, rate: v.rate, samplePoint: v.sp }, 1000).filter(canTimingExact);
      const found = new Set(all.map((t) => `${t.nominal.prescaler}/${t.nominal.quanta}`));
      for (const [brp, quanta] of v.all) expect(found.has(`${brp}/${quanta}`), `${v.clock} ${v.rate} ${brp} ${quanta}`).toBe(true);
      if (v.best !== null) expect(Math.abs(all[0]!.nominal.samplePoint - v.sp) * 100, `${v.clock} ${v.rate} ${v.sp}`).toBeLessThanOrEqual(v.best + 0.5);
      else expect(all.filter((t) => t.nominal.quanta <= 25 && t.nominal.prescaler <= 64)).toEqual([]);
    }
  });
  it("the same for CAN FD", () => {
    for (const v of vectors.fd) {
      const best = canTimings({ controller: controller("fdcan"), clock: v.clock, rate: v.rate, samplePoint: v.sp, dataRate: v.dataRate, dataSamplePoint: v.dsp })[0];
      if (v.best === null) continue; // python-can asks for eight quanta in the data phase
      expect(canTimingExact(best!), `${v.clock} ${v.rate} ${v.dataRate}`).toBe(true);
      expect((Math.abs(best!.nominal.samplePoint - v.sp) + Math.abs(best!.data!.samplePoint - v.dsp)) * 100).toBeLessThanOrEqual(v.best + 0.5);
    }
  });
});

describe("registers, against the vendors' headers and the Linux drivers", () => {
  it(`${vectors.registers.length} random settings`, () => {
    for (const v of vectors.registers as { id: string; n: number[]; d?: number[]; want: number[] }[]) {
      const data = v.d ? phase(v.d) : null;
      const t: CanTiming = { nominal: phase(v.n), data, delayOffset: v.id === "fdcan" ? data!.prescaler * (1 + data!.seg1) : null };
      expect(canRegisters(v.id as CanControllerId, t).map((r) => r.value), `${v.id} ${v.n}`).toEqual(v.want);
    }
  });
});

describe("results", () => {
  it("stay within the registers of each controller", () => {
    for (const c of CAN_CONTROLLERS) for (const clock of [8e6, 16e6, 42e6, 80e6, 170e6]) for (const rate of [10e3, 125e3, 500e3, 1e6]) {
      for (const t of canTimings({ controller: c, clock, rate, samplePoint: 0.8, dataRate: c.data ? 2e6 : undefined }, 50)) {
        for (const [p, l] of [[t.nominal, c.nominal], ...(t.data ? [[t.data, c.data!] as const] : [])] as const) {
          expect(p.prescaler).toBeLessThanOrEqual(l.prescaler);
          expect(p.seg1).toBeGreaterThanOrEqual(l.seg1[0]);
          expect(p.seg1).toBeLessThanOrEqual(l.seg1[1]);
          expect(p.seg2).toBeGreaterThanOrEqual(l.seg2[0]);
          expect(p.seg2).toBeLessThanOrEqual(l.seg2[1]);
          expect(p.jump).toBeLessThanOrEqual(Math.min(l.jump, p.seg2));
          expect(1 + p.seg1 + p.seg2).toBe(p.quanta);
          expect(p.rate).toBeCloseTo(clock / (c.ticks * p.prescaler * p.quanta), 6);
        }
      }
    }
  });
  it("STM32F4 at 42 MHz and 500 kbit/s", () => {
    const t = canTimings({ controller: controller("bxcan"), clock: 42e6, rate: 500e3, samplePoint: 0.875 })[0]!;
    expect(t.nominal).toMatchObject({ prescaler: 6, quanta: 14, seg1: 11, seg2: 2, error: 0 });
    expect(canRegisters("bxcan", t)).toEqual([{ name: "CAN_BTR", digits: 8, value: 0x011a0005 }]);
    expect(canHalCode("bxcan", t)).toContain("CAN_BS1_11TQ");
  });
  it("STM32G4 at 80 MHz, 500 kbit/s and 2 Mbit/s: one prescaler for both phases", () => {
    const t = canTimings({ controller: controller("fdcan"), clock: 80e6, rate: 500e3, samplePoint: 0.8, dataRate: 2e6, dataSamplePoint: 0.8 })[0]!;
    expect(t.nominal).toMatchObject({ prescaler: 1, quanta: 160, seg1: 127, seg2: 32 });
    expect(t.data).toMatchObject({ prescaler: 1, quanta: 40, seg1: 31, seg2: 8 });
    expect(t.delayOffset).toBe(32);
    expect(canHalCode("fdcan", t)).toContain("HAL_FDCAN_ConfigTxDelayCompensation(&hfdcan1, 32, 0);");
  });
  it("MCP2515 with an 8 MHz crystal: two clocks for each quantum", () => {
    const t = canTimings({ controller: controller("mcp2515"), clock: 8e6, rate: 500e3, samplePoint: 0.75 })[0]!;
    expect(t.nominal).toMatchObject({ prescaler: 1, quanta: 8, seg1: 5, seg2: 2, error: 0 });
    expect(canTimings({ controller: controller("mcp2515"), clock: 8e6, rate: 1e6, samplePoint: 0.75 })).toEqual([]);
  });
  it("splits segment 1", () => {
    for (let s = 2; s <= 16; s++) { const x = split(s); expect(x.propagation + x.phase1).toBe(s); expect(Math.max(x.propagation, x.phase1)).toBeLessThanOrEqual(8); expect(Math.min(x.propagation, x.phase1)).toBeGreaterThanOrEqual(1); }
  });
  it("gives nothing for nonsense", () => {
    expect(canTimings({ controller: controller("fdcan"), clock: 0, rate: 5e5, samplePoint: 0.8 })).toEqual([]);
    expect(canTimings({ controller: controller("fdcan"), clock: 8e6, rate: 5e6, samplePoint: 0.8 })).toEqual([]);
  });
});
