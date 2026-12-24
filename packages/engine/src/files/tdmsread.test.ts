import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import vectors from "../../vectors/tdmsread.json";
import { tdmsPath, tdmsPropertyRows, TdmsReadError, TdmsReader, tdmsTable, tdmsText, type TdmsColumn } from "./tdmsread";

const bytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
const load = (path: string) => new Uint8Array(readFileSync(new URL(path, import.meta.url)));
const open = (b: Uint8Array) => TdmsReader.open({ size: b.length, read: (at, n) => b.subarray(at, at + n) });
const sample = () => open(load("../../../../apps/web/public/samples/sample-motor.tdms"));

type Value = number | string | { t: string } | { c: [number, number] };
type Groups = { name: string; channels: { name: string; n: number; v: Value[] }[] }[];

function wrong(c: TdmsColumn, want: Value[], close = 1e-9): string[] {
  return want.flatMap((w, i) => {
    const t = tdmsText(c, i), x = c.numbers[i]!;
    let ok: boolean;
    if (typeof w === "number") ok = x === w || Math.abs(x - w) <= close * Math.max(Math.abs(w), 1e-6);
    else if (typeof w === "string") ok = t === w || (w === "nan" && Number.isNaN(x));
    else if ("t" in w) ok = t === w.t.replace("T", " ").replace(/\.000000$/, "");
    else {
      const m = /^(.*?[^e])([+-].*)i$/.exec(t)!;
      ok = [Number(m[1]) - w.c[0], Number(m[2]) - w.c[1]].every((d, k) => Math.abs(d) <= 1e-6 * Math.abs(w.c[k]!));
    }
    return ok ? [] : [`#${i} ${t} instead of ${JSON.stringify(w)}`];
  });
}
function compare(f: TdmsReader, groups: Groups, label: string) {
  for (const g of groups) {
    const gi = f.groups.findIndex((x) => x.name === g.name);
    for (const c of g.channels) {
      const ci = f.groups[gi]!.channels.findIndex((x) => x.name === c.name), where = `${label} ${g.name}/${c.name}`;
      expect(f.groups[gi]!.channels[ci]!.length, where).toBe(c.n);
      // NIST's inverse functions for the types R and S overlap: there the two readers may take different ones.
      const close = /^tc100(82|85)$/.test(c.name) ? 1e-5 : 1e-9;
      expect(wrong(f.read(gi, ci, 0, 1e6), c.v, close), where).toEqual([]);
      for (let at = 0; at < c.n; at += 7) expect(wrong(f.read(gi, ci, at, 3), c.v.slice(at, at + 3), close), `${where} from ${at}`).toEqual([]);
    }
  }
}

describe("reading, against npTDMS", () => {
  const { files, built } = vectors as unknown as { files: Record<string, Groups>; built: { hex: string; groups: Groups }[] };
  for (const [name, groups] of Object.entries(files)) it(name, () => compare(open(load(`../../vectors/tdms/${name}`)), groups, name));
  it(`${built.length} random files: both byte orders, interleaved, DAQmx, texts, cut short`, () => {
    built.forEach((b, i) => compare(open(bytes(b.hex)), b.groups, `#${i}`));
  });
});

describe("the file as a whole", () => {
  it("properties, units, time axis", () => {
    const f = sample();
    expect(f.properties["Title"]).toBe("Motor run-up (made up)");
    expect(f.warnings).toEqual([]);
    expect(f.groups.map((g) => [g.name, g.channels.map((c) => [c.name, c.unit, c.type, c.length, c.scaled])])).toEqual([
      ["Motor", [["Current", "A", "int16", 20000, true], ["Voltage", "V", "int16", 20000, true], ["Vibration", "g", "int16", 20000, true]]],
      ["Slow", [["Winding temperature", "degC", "float32", 40, false], ["Phase", "", "text", 40, false]]],
    ]);
    const w = f.groups[0]!.channels[0]!.waveform!;
    expect([w.step, w.offset, w.start!.text]).toEqual([0.001, 0, "2026-05-12 09:30:00.250000"]);
    expect(tdmsPropertyRows(f)[2]).toEqual(["", "", "Operator", "Bench 3"]);
  });
  it("applies the scaling", () => {
    const f = sample(), v = f.read(0, 1, 9000, 200).numbers; // 50 Hz at full speed
    expect(Math.max(...v)).toBeGreaterThan(320);
    expect(Math.max(...v)).toBeLessThan(330);
  });
  it("splits paths", () => {
    expect(tdmsPath("/'a'/'it''s /'")).toEqual(["a", "it's /"]);
    expect(tdmsPath("/")).toEqual([]);
  });
  it("refuses what is not TDMS", () => {
    for (const t of ["", "TDSm", "hello, this is a text of some length", "TDSh".padEnd(40, "\0")]) expect(() => open(new TextEncoder().encode(t))).toThrow(TdmsReadError);
  });
  it("survives damage: fewer samples or a TdmsReadError, and it ends", () => {
    let seed = 7;
    const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const files = [...Object.keys(vectors.files).map((n) => load(`../../vectors/tdms/${n}`)), ...vectors.built.slice(0, 20).map((b) => bytes(b.hex))];
    for (let k = 0; k < 2500; k++) {
      let b = files[k % files.length]!.slice();
      if (k % 5 === 0) b = b.subarray(0, 28 + random(b.length - 28));
      else for (let i = 0; i <= k % 6; i++) b[4 + random(Math.min(b.length - 4, 3000))] = [0, 255, random(256)][k % 3]!;
      try {
        const f = open(b);
        f.groups.slice(0, 5).forEach((g, gi) => g.channels.slice(0, 20).forEach((c, ci) => { f.read(gi, ci, 0, 50); f.read(gi, ci, Math.max(0, c.length - 5), 5); }));
      } catch (e) {
        if (!(e instanceof TdmsReadError)) throw new Error(`${k}: ${(e as Error).stack}`);
      }
    }
  });
});

describe("tables", () => {
  const all = (t: ReturnType<typeof tdmsTable>) => [...t.cells()];
  it("puts a time column in front, and another where the sampling changes", () => {
    const f = sample(), t = tdmsTable(f, [{ group: 0, channel: 0 }, { group: 0, channel: 1 }, { group: 1, channel: 0 }, { group: 1, channel: 1 }], "seconds", true), rows = all(t);
    expect(t.heads).toEqual(["Time [s]", "Motor/Current [A]", "Motor/Voltage [V]", "Time [s]", "Slow/Winding temperature [degC]", "Slow/Phase"]);
    expect([t.rows, rows.length]).toEqual([20000, 20000]);
    expect(rows[3]![0]).toBe(0.003);
    expect(rows[3]![3]).toBe(1.5);
    expect(rows[3]![5]).toBe("ramp up");
    expect(rows[40]!.slice(3)).toEqual([null, null, null]); // the slow group has ended
  });
  it("writes clock times and stretches", () => {
    const f = sample(), t = tdmsTable(f, [{ group: 0, channel: 0 }], "clock", false, 1500, 1503), rows = all(t);
    expect(t.heads).toEqual(["Time (UTC)", "Current [A]"]);
    expect(rows.map((r) => (r[0] as { text: string }).text)).toEqual(["2026-05-12 09:30:01.750000", "2026-05-12 09:30:01.751000", "2026-05-12 09:30:01.752000"]);
  });
  it("without a time column", () => {
    expect(tdmsTable(sample(), [{ group: 1, channel: 0 }], "none", false).heads).toEqual(["Winding temperature [degC]"]);
  });
});
