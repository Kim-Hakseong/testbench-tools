// CAN and CAN FD bit timing for real controllers: what fits into their
// registers, and the register values themselves. Pure TS.
//
// Limits and register layouts were taken from ST's CMSIS headers (STM32F4, G4,
// H7) and from the Linux drivers mcp251x, mcp251xfd, flexcan, sja1000 and m_can.

interface Limits {
  prescaler: number;
  /** Before the sample point (propagation and phase 1), without the sync quantum. */
  seg1: [number, number];
  seg2: [number, number];
  jump: number;
}

export type CanControllerId = "bxcan" | "fdcan" | "mcp2515" | "mcp251xfd" | "flexcan" | "sja1000" | "generic";

export interface CanController {
  id: CanControllerId;
  name: string;
  nominal: Limits;
  /** Null: no CAN FD. */
  data: Limits | null;
  /** Clock ticks of one quantum at prescaler 1. */
  ticks: number;
}

export const CAN_CONTROLLERS: CanController[] = [
  { id: "fdcan", name: "STM32 FDCAN / Bosch M_CAN (G0, G4, H5, H7, L5, U5)", nominal: { prescaler: 512, seg1: [2, 256], seg2: [2, 128], jump: 128 }, data: { prescaler: 32, seg1: [1, 32], seg2: [1, 16], jump: 16 }, ticks: 1 },
  { id: "bxcan", name: "STM32 bxCAN (F0, F1, F2, F3, F4, F7, L4)", nominal: { prescaler: 1024, seg1: [1, 16], seg2: [1, 8], jump: 4 }, data: null, ticks: 1 },
  { id: "mcp2515", name: "Microchip MCP2515", nominal: { prescaler: 64, seg1: [2, 16], seg2: [2, 8], jump: 4 }, data: null, ticks: 2 },
  { id: "mcp251xfd", name: "Microchip MCP2517FD / MCP2518FD", nominal: { prescaler: 256, seg1: [2, 256], seg2: [1, 128], jump: 128 }, data: { prescaler: 256, seg1: [1, 32], seg2: [1, 16], jump: 16 }, ticks: 1 },
  { id: "flexcan", name: "NXP FlexCAN (CTRL1)", nominal: { prescaler: 256, seg1: [4, 16], seg2: [2, 8], jump: 4 }, data: null, ticks: 1 },
  { id: "sja1000", name: "NXP SJA1000", nominal: { prescaler: 64, seg1: [1, 16], seg2: [1, 8], jump: 4 }, data: null, ticks: 2 },
];

export interface Phase {
  prescaler: number;
  quanta: number;
  seg1: number;
  seg2: number;
  jump: number;
  /** 0 to 1. */
  samplePoint: number;
  rate: number;
  /** Relative error of the bit rate. */
  error: number;
}

/** Fewer than this many quanta in a bit leave no room to place the sample point. */
const MIN_QUANTA = 5;

/** Every setting of one phase, the best split for each prescaler and number of quanta. */
function phases(clock: number, rate: number, target: number, l: Limits, ticks: number, minimum: number): Phase[] {
  const out: Phase[] = [];
  const most = 1 + l.seg1[1] + l.seg2[1], least = Math.max(minimum, 1 + l.seg1[0] + l.seg2[0]);
  for (let prescaler = 1; prescaler <= l.prescaler; prescaler++) {
    const exact = clock / (ticks * prescaler * rate), quanta = Math.round(exact);
    if (quanta < least) break;
    if (quanta > most) continue;
    // The sample point can only stand between two quanta: take the nearer one, the earlier one if both are as near.
    const want = quanta * target, near = [Math.floor(want), Math.ceil(want)].sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || a - b)[0]!;
    let seg1 = Math.min(Math.max(near - 1, l.seg1[0]), l.seg1[1]);
    const seg2 = Math.min(Math.max(quanta - 1 - seg1, l.seg2[0]), l.seg2[1]);
    seg1 = quanta - 1 - seg2;
    if (seg1 < l.seg1[0] || seg1 > l.seg1[1]) continue;
    const real = clock / (ticks * prescaler * quanta);
    out.push({ prescaler, quanta, seg1, seg2, jump: Math.min(seg2, seg1, l.jump), samplePoint: (1 + seg1) / quanta, rate: real, error: real / rate - 1 });
  }
  return out;
}

export interface CanTiming {
  nominal: Phase;
  data: Phase | null;
  /** Offset for the transceiver delay compensation, in clock periods: the sample point of the data phase. Null when not usable. */
  delayOffset: number | null;
}

export interface CanTimingRequest {
  controller: CanController;
  /** Clock of the CAN controller, Hz. */
  clock: number;
  rate: number;
  samplePoint: number;
  /** For CAN FD with a faster data phase. */
  dataRate?: number;
  dataSamplePoint?: number;
}

/** A rate is exact when the clock divides by it, apart from rounding in the last digit. */
const exact = (p: Phase) => Math.abs(p.error) < 1e-9;
const off = (p: Phase, target: number) => Math.abs(p.samplePoint - target);
/** Sample points this close are as good as each other. */
const CLOSE = 0.005;

/**
 * Settings that fit the controller, best first: exact bit rate, then the sample
 * point, then for CAN FD the same prescaler in both phases, then more quanta.
 */
export function canTimings(r: CanTimingRequest, limit = 12): CanTiming[] {
  const { controller: c, clock, rate, samplePoint } = r;
  if (!(clock > 0 && rate > 0 && samplePoint > 0 && samplePoint < 1)) return [];
  const nominal = phases(clock, rate, samplePoint, c.nominal, c.ticks, 8);
  const step = (x: number) => Math.floor(x / CLOSE + 1e-9);
  if (!r.dataRate || !c.data) {
    return nominal
      .sort((a, b) => Math.abs(a.error) - Math.abs(b.error) || step(off(a, samplePoint)) - step(off(b, samplePoint)) || b.quanta - a.quanta)
      .slice(0, limit).map((n) => ({ nominal: n, data: null, delayOffset: null }));
  }
  const dataTarget = r.dataSamplePoint ?? samplePoint;
  const data = phases(clock, r.dataRate, dataTarget, c.data, c.ticks, MIN_QUANTA);
  const pairs: CanTiming[] = [];
  for (const n of nominal) for (const d of data) {
    // The delay is measured in clock periods and compensated only at small prescalers; the register has 7 bits.
    const offset = d.prescaler * (1 + d.seg1);
    pairs.push({ nominal: n, data: d, delayOffset: d.prescaler <= 2 && offset <= 127 ? offset : null });
  }
  const errorOf = (p: CanTiming) => Math.max(Math.abs(p.nominal.error), Math.abs(p.data!.error));
  return pairs.sort((a, b) =>
    errorOf(a) - errorOf(b)
    || step(off(a.nominal, samplePoint) + off(a.data!, dataTarget)) - step(off(b.nominal, samplePoint) + off(b.data!, dataTarget))
    || Number(a.nominal.prescaler !== a.data!.prescaler) - Number(b.nominal.prescaler !== b.data!.prescaler)
    || a.data!.prescaler - b.data!.prescaler
    || a.nominal.prescaler - b.nominal.prescaler)
    .slice(0, limit);
}

export const canTimingExact = (t: CanTiming): boolean => exact(t.nominal) && (t.data === null || exact(t.data));

export interface RegisterValue { name: string; value: number; digits: number }

/** What to write into the registers of the controller. */
export function canRegisters(id: CanControllerId, t: CanTiming): RegisterValue[] {
  const n = t.nominal, d = t.data;
  switch (id) {
    case "bxcan": return [{ name: "CAN_BTR", digits: 8, value: ((n.jump - 1) << 24) | ((n.seg2 - 1) << 20) | ((n.seg1 - 1) << 16) | (n.prescaler - 1) }];
    case "fdcan": {
      const out = [{ name: "FDCAN_NBTP", digits: 8, value: (((n.jump - 1) << 25) | ((n.prescaler - 1) << 16) | ((n.seg1 - 1) << 8) | (n.seg2 - 1)) >>> 0 }];
      if (d) {
        out.push({ name: "FDCAN_DBTP", digits: 8, value: (t.delayOffset !== null ? 1 << 23 : 0) | ((d.prescaler - 1) << 16) | ((d.seg1 - 1) << 8) | ((d.seg2 - 1) << 4) | (d.jump - 1) });
        if (t.delayOffset !== null) out.push({ name: "FDCAN_TDCR", digits: 8, value: t.delayOffset << 8 });
      }
      return out;
    }
    case "mcp2515": {
      const { propagation, phase1 } = split(n.seg1);
      return [
        { name: "CNF1", digits: 2, value: ((n.jump - 1) << 6) | (n.prescaler - 1) },
        { name: "CNF2", digits: 2, value: 0x80 | ((phase1 - 1) << 3) | (propagation - 1) },
        { name: "CNF3", digits: 2, value: n.seg2 - 1 },
      ];
    }
    case "mcp251xfd": {
      const out = [{ name: "CiNBTCFG", digits: 8, value: (((n.prescaler - 1) << 24) | ((n.seg1 - 1) << 16) | ((n.seg2 - 1) << 8) | (n.jump - 1)) >>> 0 }];
      if (d) out.push({ name: "CiDBTCFG", digits: 8, value: (((d.prescaler - 1) << 24) | ((d.seg1 - 1) << 16) | ((d.seg2 - 1) << 8) | (d.jump - 1)) >>> 0 });
      return out;
    }
    case "flexcan": {
      const { propagation, phase1 } = split(n.seg1);
      return [{ name: "CTRL1 (timing bits)", digits: 8, value: (((n.prescaler - 1) << 24) | ((n.jump - 1) << 22) | ((phase1 - 1) << 19) | ((n.seg2 - 1) << 16) | (propagation - 1)) >>> 0 }];
    }
    case "sja1000": return [
      { name: "BTR0", digits: 2, value: ((n.jump - 1) << 6) | (n.prescaler - 1) },
      { name: "BTR1", digits: 2, value: ((n.seg2 - 1) << 4) | (n.seg1 - 1) },
    ];
    default: return [];
  }
}

/** Segment 1 in two parts of at most eight quanta each, where a controller wants them apart. */
export function split(seg1: number): { propagation: number; phase1: number } {
  const phase1 = Math.min(8, Math.floor(seg1 / 2));
  return { propagation: seg1 - phase1, phase1 };
}

/** The settings as C code for ST's HAL. Null for controllers without one. */
export function canHalCode(id: CanControllerId, t: CanTiming): string | null {
  const n = t.nominal, d = t.data;
  if (id === "bxcan") {
    return [
      `hcan1.Init.Prescaler     = ${n.prescaler};`, `hcan1.Init.SyncJumpWidth = CAN_SJW_${n.jump}TQ;`,
      `hcan1.Init.TimeSeg1      = CAN_BS1_${n.seg1}TQ;`, `hcan1.Init.TimeSeg2      = CAN_BS2_${n.seg2}TQ;`,
    ].join("\n");
  }
  if (id !== "fdcan") return null;
  const lines = [
    `hfdcan1.Init.NominalPrescaler     = ${n.prescaler};`, `hfdcan1.Init.NominalSyncJumpWidth = ${n.jump};`,
    `hfdcan1.Init.NominalTimeSeg1      = ${n.seg1};`, `hfdcan1.Init.NominalTimeSeg2      = ${n.seg2};`,
  ];
  if (d) {
    lines.push(`hfdcan1.Init.DataPrescaler        = ${d.prescaler};`, `hfdcan1.Init.DataSyncJumpWidth    = ${d.jump};`, `hfdcan1.Init.DataTimeSeg1         = ${d.seg1};`, `hfdcan1.Init.DataTimeSeg2         = ${d.seg2};`);
    if (t.delayOffset !== null) lines.push("", "/* after HAL_FDCAN_Init(), before HAL_FDCAN_Start() */", `HAL_FDCAN_ConfigTxDelayCompensation(&hfdcan1, ${t.delayOffset}, 0);`, "HAL_FDCAN_EnableTxDelayCompensation(&hfdcan1);");
  }
  return lines.join("\n");
}
