import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import vectors from "../../vectors/canlog.json";
import {
  BRS, CanLogError, ERROR, ESI, EXTENDED, FD, framesToAsc, framesToCandump, framesToCsv, readCanLog, REMOTE, SENT, signalsToCsv, summarize, type CanLog,
} from "./canlog";
import { dbcText, parseDbc } from "./dbc";

const load = (path: string) => new Uint8Array(readFileSync(new URL(path, import.meta.url)));
const read = (b: Uint8Array) => readCanLog({ size: b.length, read: (at, n) => b.subarray(at, at + n) });
const vector = (name: string) => load(`../../vectors/canlog/${name}`);
const samples = "../../../../apps/web/public/samples/";
const dbc = parseDbc(dbcText(load(`${samples}sample-vehicle.dbc`)));
const text = (r: { parts: Uint8Array[] }) => Buffer.concat(r.parts).toString("utf8");
const keep = (b: Uint8Array) => b;

type Row = [number, string, number, boolean, boolean, boolean, boolean, boolean, boolean, number, string, boolean];

/** A log in the shape of the vectors. */
function rows(log: CanLog, epoch = false): unknown[] {
  return Array.from({ length: log.count }, (_, i) => {
    const f = log.frame(i), has = (bit: number) => (f.flags & bit) !== 0;
    return [
      Number((f.time - (epoch ? log.time(0) : 0)).toFixed(5)), epoch ? f.channel : String(Number(f.channel) - 1), // python-can counts channels from 0
      f.id, has(EXTENDED) && !has(ERROR), has(REMOTE), has(ERROR), has(FD), has(BRS), has(ESI), f.length, Buffer.from(f.data).toString("hex"), !has(SENT),
    ];
  });
}
const wanted = (r: Row[], epoch = false) => r.map(([t, c, id, x, remote, error, ...more]) =>
  // python-can calls every error frame extended
  [Number((t - (epoch ? r[0]![0] : 0)).toFixed(5)), c, id, x && !error, remote, error, ...more]);

describe("reading, against python-can", () => {
  for (const [name, want] of Object.entries(vectors as unknown as Record<string, Row[]>)) {
    it(name, () => {
      const log = read(vector(name)), epoch = name.endsWith(".log");
      expect(log.count).toBe(want.length);
      expect([log.damaged, log.cut]).toEqual([0, false]);
      const ours = rows(log, epoch) as unknown[][], theirs = wanted(want, epoch);
      expect(ours.map((r) => r.slice(1))).toEqual(theirs.map((r) => r.slice(1)));
      ours.forEach((r, i) => expect(Math.abs((r[0] as number) - (theirs[i]![0] as number))).toBeLessThan(2e-5)); // python-can adds the time since 1970 first
      if (!epoch) expect(Math.abs(log.start! - 1_700_000_000_250)).toBeLessThan(20);
      else expect(log.epoch).toBe(true);
    });
  }
  it("a decimal ASC file with German month names, events and a line cut short", () => {
    const log = read(vector("hand-written.asc"));
    expect(new Date(log.start!).toISOString()).toBe("2020-03-02T15:04:05.678Z");
    expect(rows(log)).toEqual([
      [0.02, "0", 291, false, false, false, false, false, false, 3, "1122ff", true],
      [0.03, "1", 419361280, true, false, false, false, false, false, 0, "", false],
      [0.06, "0", 0, false, false, true, false, false, false, 0, "", true],
    ]);
    expect([log.others, log.damaged]).toEqual([2 + 1, 1]); // start, statistic, a request to send; one with too few bytes
  });
  it("times that count from the line before", () => {
    const log = read(new TextEncoder().encode("date Thu Apr 28 10:44:52.298 2022\nbase hex timestamps relative\n 0.5 1 100 Rx d 1 FF\n 0.25 1 Statistic: D 0\n 0.25 1 100 Rx d 1 FE\n"));
    expect([log.time(0), log.time(1)]).toEqual([0.5, 1]);
  });
  it("what candump prints on the screen", () => {
    const log = read(new TextEncoder().encode("  can0  123   [3]  11 22 33\n  can1  18FEF100   [0]\n  can0  7FF   [2]  remote request\n"));
    expect(Array.from({ length: 3 }, (_, i) => { const f = log.frame(i); return [f.channel, f.id, f.flags, f.length, f.data.length]; })).toEqual([["can0", 0x123, 0, 3, 3], ["can1", 0x18fef100, EXTENDED, 0, 0], ["can0", 0x7ff, REMOTE, 2, 0]]);
  });
  it("refuses other files", () => {
    for (const t of ["", "hello", "a,b\n1,2\n", "MDF     4.10"]) expect(() => read(new TextEncoder().encode(t))).toThrow(CanLogError);
  });
  it("survives damage: fewer frames or a CanLogError, and it ends", () => {
    let seed = 3;
    const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    for (const name of [...Object.keys(vectors), "hand-written.asc"]) {
      const good = vector(name);
      for (let k = 0; k < 200; k++) {
        let b = good.slice();
        if (k % 4 === 0) b = b.subarray(0, random(b.length));
        else for (let i = 0; i <= k % 6; i++) b[random(b.length)] = [0, 255, random(256)][k % 3]!;
        try { const log = read(b); summarize(log, dbc); framesToAsc(log, { keep }); } catch (e) { if (!(e instanceof CanLogError)) throw new Error(`${name} ${k} ${(e as Error).stack}`); }
      }
    }
  });
  it("keeps the frames in front of a cut", () => {
    const b = vector("plain.blf"), log = read(b.subarray(0, b.length - 30));
    expect(log.cut).toBe(true);
    expect(log.count).toBeGreaterThan(40);
  });
});

describe("writing", () => {
  const log = read(vector("packed.blf"));
  it("ASC that reads back the same", () => {
    expect(rows(read(Buffer.concat(framesToAsc(log, { keep }).parts)))).toEqual(rows(log));
  });
  it("candump that reads back the same, without error frames", () => {
    const r = framesToCandump(log, { keep }), back = read(Buffer.concat(r.parts));
    expect(r.rows).toBe(back.count);
    const strip = (x: unknown[]) => (x as Row[]).filter((f) => !f[5]).map((f) => [...f.slice(2, 9), f[10]]);
    expect(strip(rows(back))).toEqual(strip(rows(log)));
    expect(text(r).slice(0, 14)).toBe("(1700000000.25");
  });
  it("CSV", () => {
    const lines = text(framesToCsv(read(load(`${samples}sample-drive.blf`)), dbc, ",", { keep })).split("\r\n");
    expect(lines[0]).toBe("﻿Time [s];Channel;ID;Frame;Direction;Type;Length;Data;Message");
    expect(lines[1]).toMatch(/^0,000\d+;1;0x100;standard;Rx;data;8;([0-9A-F]{2} ){7}[0-9A-F]{2};EngineData$/);
  });
});

describe("with a database", () => {
  const log = read(load(`${samples}sample-drive.blf`));
  const pick = (name: string) => { const message = dbc.messages.findIndex((m) => m.signals.some((s) => s.name === name)); return { message, signal: dbc.messages[message]!.signals.findIndex((s) => s.name === name) }; };
  it("sums up each identifier", () => {
    const s = summarize(log, dbc);
    expect(s.map((x) => [x.message, x.channel, x.count])).toEqual([["EngineData", "1", 2000], ["WheelSpeeds", "1", 1000], ["GearboxStatus", "1", 200], ["BatteryCells", "2", 100], ["AmbientConditions", "1", 20]]);
    expect(s[0]!.mean).toBeCloseTo(0.01, 4);
  });
  it("a row for each frame", () => {
    const r = signalsToCsv(log, dbc, [pick("Gear"), pick("CellVoltage4"), pick("PackCurrent")], { step: null, decimal: ".", names: true }, { keep });
    const lines = text(r).trimEnd().split("\r\n");
    expect(lines[0]).toBe("﻿Time [s],Gear,CellVoltage4 [V],PackCurrent [A]");
    expect(lines[1]).toMatch(/^0\.00\d+,neutral,,$/);
    expect(r.rows).toBe(200 + 33 + 33); // cell groups 1 and 2 each come with every third frame
    expect(lines.filter((l) => l.includes(",3.709,")).length).toBe(33);
  });
  it("a row every tenth of a second, with the last values", () => {
    const r = signalsToCsv(log, dbc, [pick("Gear"), pick("CellVoltage4")], { step: 0.1, decimal: ",", names: false }, { keep });
    const lines = text(r).trimEnd().split("\r\n");
    expect(lines[0]).toBe("﻿Time [s];Gear;CellVoltage4 [V]");
    expect(lines[1]).toBe("0,1;0;"); // the first cell group comes at 0.2 s
    expect(lines[3]).toBe("0,3;0;3,709");
    expect(lines.length).toBe(1 + 199 + 1);
  });
});
