import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import vectors from "../../vectors/stdf.json";
import { figures, histogram, partTable, shortFloat, StdfError, StdfFile, testTable, testTitle } from "./stdf";

const load = (path: string) => new Uint8Array(readFileSync(new URL(path, import.meta.url)));
const vector = (name: string) => load(`../../vectors/stdf/${name}`);
function read(b: Uint8Array, step = b.length || 1): StdfFile {
  const f = new StdfFile();
  for (let i = 0; i < b.length; i += step) f.push(b.subarray(i, i + step));
  f.finish();
  return f;
}
const sample = () => read(new Uint8Array(gunzipSync(load("../../../../apps/web/public/samples/sample-lot.stdf.gz"))));

type Want = {
  records: Record<string, number>;
  tests: Record<string, { n: number; f: number; lo: number | null; hi: number | null; u: string }>;
  parts: { id: string; site: number; x: number; hb: number; sb: number; flag: number; t: number; r: Record<string, [boolean, (number | null)[]]> }[];
};

describe("reading, against pystdf", () => {
  for (const [name, want] of Object.entries(vectors as unknown as Record<string, Want>)) {
    it(name, () => {
      const f = read(vector(name), 97); // in small pieces, so that records are split
      expect(f.records).toEqual(want.records);
      expect([f.cut, f.damaged]).toEqual([false, 0]);
      expect(f.parts.map((p) => [p.id, p.site, p.x, p.hardBin, p.softBin, p.passed, p.retest, p.time])).toEqual(
        want.parts.map((p) => [p.id, p.site, null, p.hb, p.sb === 65535 ? null : p.sb, !(p.flag & 8), (p.flag & 3) !== 0, p.t]));
      const ours: Record<string, [boolean, (number | null)[]]>[] = f.parts.map(() => ({}));
      for (const t of f.tests) {
        // pystdf leaves the test without a name that only the summary at the end names.
        const key = `${t.number}/${t.number === 4000 ? "" : t.name}/${t.kind === "functional" ? "FTR" : t.pin ? "MPR" : "PTR"}`, w = want.tests[key]!;
        expect([t.executed, t.failed, t.low, t.high, t.unit], key).toEqual([w.n, w.f, w.lo, w.hi, w.u]);
        for (let i = 0; i < t.parts.length; i++) {
          const x = t.values.at(i);
          ((ours[t.parts.at(i)]![key] ??= [t.fails.at(i) === 1, []])[1]).push(Number.isNaN(x) ? null : x);
        }
      }
      expect(ours).toEqual(want.parts.map((p) => p.r));
    });
  }
  it("records that end early read the same as whole ones", () => {
    expect([...partTable(read(vector("short.stdf")))]).toEqual([...partTable(read(vector("little.stdf")))]);
  });
  it("names a test from the summary, pins from the pin map", () => {
    const f = read(vector("little.stdf"));
    expect(f.tests.find((t) => t.number === 4000)!.name).toBe("Named late");
    expect(f.tests.filter((t) => t.number === 3000).map(testTitle)).toEqual(["3000 Leak [PIN_1] (uA)", "3000 Leak [PIN_2] (uA)", "3000 Leak [PIN_4] (uA)"]);
    expect(f.texts).toEqual(["hello"]);
    expect(f.lot).toMatchObject({ lot: "LOT2", part: "ABC123", program: "prog", temperature: "25", package: "QFN32", process: "CMOS", flow: "FT1", started: 1_700_000_000 });
  });
});

describe("the sample lot", () => {
  const f = sample();
  it("yield, bins and wafers", () => {
    expect(f.parts.length).toBe(810);
    expect(f.parts.filter((p) => p.passed).length).toBe(757);
    expect(f.bins("hard").map((b) => [b.number, b.name, b.count, b.passed])).toEqual([[1, "Good", 757, true], [7, "Accuracy", 35, false], [5, "Contact", 12, false], [6, "Leakage", 6, false]]);
    expect(f.wafers.map((w) => [w.id, w.parts])).toEqual([["K4471-07", 405], ["K4471-08", 405]]);
    expect([f.flat, f.positiveX, f.positiveY]).toEqual(["D", "R", "U"]);
  });
  it("figures as by hand", () => {
    const t = f.tests.find((x) => x.number === 3001)!, v = Array.from({ length: t.values.length }, (_, i) => t.values.at(i));
    const mean = v.reduce((a, b) => a + b, 0) / v.length, s = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (v.length - 1)), x = figures(t);
    expect(x.mean).toBeCloseTo(mean, 9);
    expect(x.deviation).toBeCloseTo(s, 9);
    expect(x.cpk).toBeCloseTo(Math.min(t.high! - mean, mean - t.low!) / (3 * s), 6);
    expect(histogram(t, 3.2, 3.4, 20).reduce((a, b) => a + b, 0)).toBe(v.length);
  });
  it("tables", () => {
    const rows = [...partTable(f)];
    expect(rows.length).toBe(3 + 810);
    expect(rows[0]!.slice(-1)[0]).toBe("4002 EN threshold (V)");
    expect(rows[1]!.slice(12, 18)).toEqual([-0.9, -0.9, 0.00003, null, 3.267, null]);
    expect(rows[3]!.slice(0, 11)).toEqual([1, "1", "K4471-07", -2, -11, 1, 0, 7, 3001, "fail", ""]);
    expect(testTable(f)[1]!.slice(0, 8)).toEqual([1001, "Continuity VIN", "", "V", -0.9, -0.4, 810, 12]);
  });
});

describe("damage", () => {
  it("refuses other files", () => {
    for (const t of ["", "hello world", "MDF     "]) expect(() => read(new TextEncoder().encode(t))).toThrow(StdfError);
    expect(() => read(Uint8Array.of(2, 0, 0, 10, 2, 3))).toThrow(/version 3/);
    expect(() => read(Uint8Array.of(0, 2, 0, 10, 0, 4))).not.toThrow(/VAX/); // a big-endian file with an odd first byte
  });
  it("keeps what stands before a cut", () => {
    const b = vector("little.stdf"), f = read(b.subarray(0, 3000));
    expect(f.cut).toBe(true);
    expect(f.parts.length).toBeGreaterThan(3);
  });
  it("ends on damage", () => {
    let seed = 9;
    const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    for (const name of ["little.stdf", "big.stdf", "short.stdf"]) for (let k = 0; k < 400; k++) {
      const b = vector(name);
      for (let i = 0; i <= k % 6; i++) b[6 + random(b.length - 6)] = [0, 255, random(256)][k % 3]!;
      const f = read(b, 500);
      expect([...partTable(f)].length).toBe(f.parts.length + 3);
      testTable(f);
      f.bins("soft");
    }
  });
  it("writes 32-bit floats as short as they are", () => {
    expect(shortFloat(Math.fround(3.3))).toBe(3.3);
    expect(shortFloat(Math.fround(4.2e-5))).toBe(4.2e-5);
  });
});
