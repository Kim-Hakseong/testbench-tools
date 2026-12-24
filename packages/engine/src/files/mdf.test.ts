import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import vectors from "../../vectors/mdf.json";
import { MdfError, MdfReader, mdfText, shortSingle, type MdfSource } from "./mdf";
import { compileFormula, convert } from "./mdfconvert";
import { mdfEnvelope, mdfSpan, mdfToCsv } from "./mdfexport";

const source = (b: Uint8Array): MdfSource => ({ size: b.length, read: (at, n) => b.subarray(at, at + n) });
const load = (name: string) => new Uint8Array(readFileSync(new URL(`../../vectors/mdf/${name}`, import.meta.url)));
const open = (name: string) => MdfReader.open(source(load(name)));
const sample = () => MdfReader.open(source(new Uint8Array(readFileSync(new URL("../../../../apps/web/public/samples/sample-drive.mf4", import.meta.url)))));

type Value = number | string | number[];
type Want = { version: string; groups: Record<string, { unit: string; values: Value[]; invalid?: number[] }>[] };

/** Differences between a column of ours and what asammdf reads. */
function differences(file: MdfReader, group: number, channel: number, want: Value[]): string[] {
  const c = file.read(group, channel, 0, 1e6);
  return want.flatMap((w, i) => {
    if (c.invalid?.[i]) return []; // looked at below
    const t = mdfText(c, i), n = c.numbers[i]!;
    let ok: boolean;
    if (Array.isArray(w)) {
      // Arrays are written [a, b], bytes as hexadecimal. asammdf fills short byte rows up with zeros.
      const ours = t.startsWith("[") ? t.slice(1, -1).split(", ").map(Number) : t === "" ? [] : t.split(" ").map((x) => parseInt(x, 16));
      ok = ours.every((x, k) => x === w[k] || Math.fround(x) === w[k]) && w.slice(ours.length).every((x) => x === 0);
    } else if (typeof w === "number") ok = n === w || Math.abs(n - w) <= 3e-7 * Math.abs(w);
    else if (w === "") ok = t === "" || t === String(n); // no text for this number: we show the number
    else ok = t === w || t === String(Number(w));
    return ok ? [] : [`#${i}: ${t} instead of ${JSON.stringify(w)}`];
  });
}

describe("reading, against asammdf", () => {
  for (const [name, want] of Object.entries(vectors as unknown as Record<string, Want>)) {
    it(name, () => {
      const f = open(name);
      expect(f.version).toBe(want.version);
      expect(f.groups.length).toBe(want.groups.length);
      want.groups.forEach((g, gi) => {
        for (const [channel, { unit, values }] of Object.entries(g)) {
          const ci = f.groups[gi]!.channels.findIndex((c) => c.name === channel);
          // asammdf looks up whole numbers in a range table as if the upper limit were the only match.
          if (channel === "conv_rangeval") continue;
          expect(ci, `${name} ${channel}`).toBeGreaterThanOrEqual(0);
          expect(f.groups[gi]!.samples).toBe(values.length);
          if (unit) expect(f.groups[gi]!.channels[ci]!.unit).toBe(unit);
          expect(differences(f, gi, ci, values), `${name} ${channel}`).toEqual([]);
        }
      });
    });
  }

  it("keeps the invalidation bits", () => {
    for (const name of ["v410.mf4", "v411-packed.mf4", "v420-columns.mf4"]) {
      const f = open(name), gi = f.groups.findIndex((g) => g.channels.some((c) => c.name === "valid"));
      const ci = f.groups[gi]!.channels.findIndex((c) => c.name === "valid");
      const want = (vectors as unknown as Record<string, Want>)[name]!.groups[gi]!.valid!.invalid!;
      const c = f.read(gi, ci, 0, 100);
      expect(Array.from(c.invalid!), name).toEqual(want);
      expect(mdfText(c, 3)).toBe("");
    }
  });
});

describe("the file as a whole", () => {
  it("reads the head", () => {
    const f = open("unsorted.mf4");
    expect(f.groups[0]!.name).toBe("CAN_DataFrame");
    // 1,700,000,000 s UTC, and a recorder one hour east of Greenwich that says so
    expect(new Date(f.start!.ms).toISOString()).toBe("2023-11-14T23:13:20.000Z");
    expect(open("v410.mf4").groups[0]!.comment).toBe("first <group>");
    expect(f.warnings).toEqual([]);
  });

  it("counts the samples of a file that was not closed", () => {
    const f = open("unfinished.mf4");
    expect(f.groups[0]!.samples).toBe(40);
    expect(f.warnings.map((w) => w.template)[0]).toMatch(/did not close/);
  });

  it("gives any stretch, not only the start", () => {
    for (const name of ["v411-packed.mf4", "unsorted.mf4", "v420-columns.mf4"]) {
      const f = open(name), n = f.groups[0]!.samples;
      f.groups[0]!.channels.forEach((_, ci) => {
        const all = f.read(0, ci, 0, n), part = f.read(0, ci, 7, 5);
        for (let i = 0; i < 5; i++) expect(mdfText(part, i)).toBe(mdfText(all, 7 + i));
      });
      expect(f.read(0, 0, n, 5).numbers.length).toBe(0);
    }
  });

  it("keeps the number behind a state, for the plot", () => {
    const f = sample(), c = f.groups[0]!.channels.findIndex((x) => x.name === "Gear");
    expect(f.groups[0]!.channels[c]).toMatchObject({ isState: true, isText: false });
    const v = f.read(0, c, 1500, 1); // half a minute into the drive
    expect(mdfText(v, 0)).toBe(String(v.numbers[0]));
    expect(mdfText(f.read(0, c, 0, 1), 0)).toBe("N");
    expect(f.read(0, c, 0, 1).numbers[0]).toBe(0);
  });

  it("refuses what is not MDF", () => {
    const code = (b: Uint8Array) => { try { MdfReader.open(source(b)); return "opened"; } catch (e) { return (e as MdfError).code; } };
    expect(code(new Uint8Array(0))).toBe("not-mdf");
    expect(code(new TextEncoder().encode("TDSm".padEnd(200)))).toBe("not-mdf");
    const v5 = load("v410.mf4").slice();
    v5.set(new TextEncoder().encode("5.00    "), 8);
    new DataView(v5.buffer).setUint16(28, 500, true);
    expect(code(v5)).toBe("unsupported");
    expect(code(load("v410.mf4").subarray(0, 100))).toBe("damaged");
  });

  it("survives damage: an MdfError or fewer values, nothing else, and it ends", () => {
    let seed = 1;
    const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    for (const name of Object.keys(vectors)) {
      const good = load(name);
      for (let k = 0; k < 150; k++) {
        let b = good.slice();
        if (k % 5 === 0) b = b.subarray(0, 64 + random(b.length - 64));
        else for (let i = 0; i <= k % 4; i++) b[64 + random(b.length - 64)] = [0, 255, random(256)][k % 3]!;
        try {
          const f = MdfReader.open(source(b));
          f.groups.slice(0, 5).forEach((g, gi) => g.channels.slice(0, 60).forEach((_, ci) => f.read(gi, ci, 0, 50)));
        } catch (e) {
          if (!(e instanceof MdfError)) throw new Error(`${name} ${k}: ${(e as Error).stack}`);
        }
      }
    }
  });
});

describe("conversions", () => {
  const ranges = { kind: "ranges" as const, low: [0, 10], high: [10, 20], out: [1, 2], other: -1 };
  it("includes the upper limit for whole numbers only", () => {
    expect(convert(ranges, 10, true)).toBe(1);
    expect(convert(ranges, 10, false)).toBe(2);
    expect(convert(ranges, 20, true)).toBe(2);
    expect(convert(ranges, 20, false)).toBe(-1);
  });
  it("reads tables with and without interpolation", () => {
    const t = { kind: "table" as const, interpolate: true, keys: [0, 10, 20], values: [0, 100, 0] };
    expect([-5, 0, 5, 10, 17.5, 99].map((x) => convert(t, x, false))).toEqual([0, 0, 50, 100, 25, 0]);
    expect([4, 5, 6].map((x) => convert({ ...t, interpolate: false }, x, false))).toEqual([0, 0, 100]);
  });
  it("understands formulas", () => {
    const f = (s: string, x: number) => compileFormula(s)?.(x);
    expect(f("2*X1+3", 4)).toBe(11);
    expect(f("-{X}^2 + pow(X, 3) / 2", 2)).toBe(0);
    expect(f("(X1 & 255) >> 4", 0x1a5)).toBe(10);
    expect(f("1.5e-3*X", 1000)).toBe(1.5);
    expect(f("exp(ln(X))", 7)).toBeCloseTo(7, 12);
    for (const bad of ["", "2*", "alert(1)", "X; X", "X1 X1", "constructor(X)", "(X"]) expect(compileFormula(bad), bad).toBeNull();
  });
  it("tests single bits", () => {
    const flag = { kind: "ranges" as const, low: [0, 4], high: [0, 4], out: ["", "open"], other: null };
    expect(convert({ kind: "bits", parts: [{ mask: 4n, to: flag, name: "valve" }] }, 6, true)).toBe("valve = open");
  });
  it("writes 32-bit floats as short as they are", () => {
    expect(shortSingle(Math.fround(0.1))).toBe("0.1");
    expect(shortSingle(Math.fround(16777.217))).toBe("16777.217");
    for (let i = 0; i < 2000; i++) { const x = Math.fround(Math.random() * 10 ** ((i % 60) - 30)); expect(Math.fround(Number(shortSingle(x)))).toBe(x); }
  });
});

describe("export", () => {
  const text = (parts: Uint8Array[]) => new TextDecoder().decode(Buffer.concat(parts)).split("\r\n");
  const keep = (b: Uint8Array) => b;
  const pick = (f: MdfReader, name: string) => {
    const group = f.groups.findIndex((g) => g.channels.some((c) => c.name === name));
    return { group, channel: f.groups[group]!.channels.findIndex((c) => c.name === name) };
  };

  it("one row for each time stamp of one group", () => {
    const f = sample(), { parts, rows } = mdfToCsv(f, [pick(f, "EngineSpeed"), pick(f, "Gear")], { step: null, decimal: "." }, { keep });
    const lines = text(parts);
    expect(lines[0]).toBe("time [s],EngineSpeed [rpm],Gear");
    expect(rows).toBe(30000);
    expect(lines[2]).toMatch(/^0\.02,\d+(\.\d+)?,N$/);
  });
  it("several groups: gaps where a channel has no sample", () => {
    const f = sample(), p = [pick(f, "EngineSpeed"), pick(f, "DriverDoor")];
    const { parts, rows } = mdfToCsv(f, p, { step: null, decimal: "." }, { keep });
    const lines = text(parts);
    expect(rows).toBe(30600);
    expect(lines[1]).toMatch(/^0,[\d.]+,$/);
    expect(lines[2]).toBe("0.011,,open");
  });
  it("a fixed step holds the last value", () => {
    const f = sample(), { parts, rows } = mdfToCsv(f, [pick(f, "EngineSpeed"), pick(f, "DriverDoor")], { step: 0.5, decimal: "," }, { keep });
    const lines = text(parts);
    expect(lines[0]).toBe("time [s];EngineSpeed [rpm];DriverDoor");
    expect(lines[1]).toMatch(/^0;[\d,]+;$/); // the door reports for the first time after 11 ms
    expect(lines[2]).toMatch(/^0,5;[\d,]+;open$/);
    expect(rows).toBe(1201);
  });
  it("gives the smallest and largest value per column of the plot", () => {
    const f = sample(), p = pick(f, "VehicleSpeed"), span = mdfSpan(f, p.group)!;
    const e = mdfEnvelope(f, p, span.from, span.to, 200);
    const all = f.read(p.group, p.channel, 0, 1e6).numbers;
    expect(e.count).toBe(30000);
    expect(e.high).toBe(Math.max(...all));
    expect(e.low).toBe(Math.min(...all));
    expect(Math.max(...e.max)).toBe(e.high);
    const part = mdfEnvelope(f, p, 100, 110, 50);
    expect(part.count).toBe(501);
  });
});
