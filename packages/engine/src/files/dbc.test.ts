import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import vectors from "../../vectors/dbc.json";
import { dbcTable, dbcText, DbcError, decodeFrame, messageFinder, parseDbc, parseFrameText, pgnOf, signalBits, type Dbc } from "./dbc";

const load = (path: string) => dbcText(new Uint8Array(readFileSync(new URL(path, import.meta.url))));
const corners = parseDbc(load("../../vectors/dbc/corners.dbc"));
const sample = parseDbc(load("../../../../apps/web/public/samples/sample-vehicle.dbc"));
const bytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
const message = (d: Dbc, name: string) => d.messages.find((m) => m.name === name)!;

type Frame = { id: number; extended: boolean; data: string; signals: Record<string, number | string> };

describe("decoding, against cantools", () => {
  for (const [name, d] of [["corners.dbc", corners], ["sample-vehicle.dbc", sample]] as const) {
    it(name, () => {
      const find = messageFinder(d);
      for (const f of (vectors as unknown as Record<string, Frame[]>)[name]!) {
        const got = decodeFrame(find(f.id, f.extended)!, bytes(f.data));
        expect(got.map((g) => g.signal.name).sort(), f.data).toEqual(Object.keys(f.signals).sort());
        for (const g of got) {
          const want = f.signals[g.signal.name]!;
          if (typeof want === "string") expect(g.text, g.signal.name).toBe({ nan: "NaN", inf: "Infinity", "-inf": "-Infinity" }[want] ?? want);
          else expect(Math.abs(Number(g.text) - want), `${g.signal.name} ${g.text} ${want}`).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(want)));
        }
      }
    });
  }
});

describe("reading", () => {
  it("takes the whole of a sound file", () => {
    expect(corners.skipped).toEqual([]);
    expect(sample.skipped).toEqual([]);
    expect(sample.nodes).toEqual(["Engine", "Gearbox", "Brakes", "Battery", "Dashboard"]);
    expect(sample.messages.map((m) => [m.name, m.length, m.cycle, m.extended, m.j1939])).toEqual([
      ["EngineData", 8, 10, false, false], ["WheelSpeeds", 8, 20, false, false], ["GearboxStatus", 4, 100, false, false],
      ["BatteryCells", 8, 200, false, false], ["AmbientConditions", 8, 1000, true, true],
    ]);
    expect(message(sample, "GearboxStatus").signals[0]!.values!.get(8)).toBe("park");
  });
  it("keeps texts with line ends, quotation marks and keywords in them", () => {
    expect(message(corners, "Bits").comment).toBe('Two lines,\na "quoted" word; and a semicolon');
    expect(message(corners, "Bits").signals.find((s) => s.name === "Neg")!.comment).toBe("BO_ 5 is not a message here");
    expect(corners.messages.length).toBe(3); // independent signals are no message
  });
  it("puts long names in place of short ones", () => {
    expect(corners.nodes[1]).toBe("B_with_a_name_of_more_than_32_characters");
    expect(message(corners, "Bits").signals.some((s) => s.name === "Tiny_with_a_name_of_more_than_32_characters")).toBe(true);
    const d = parseDbc('BO_ 1 A: 8 X\n SG_ s M : 0|8@1+ (1,0) [0|0] "" X\n SG_ v m2 : 8|8@1+ (1,0) [0|0] "" X\nBA_ "SystemSignalLongSymbol" SG_ 1 s "a_longer_name";');
    expect(d.messages[0]!.signals[1]!.only).toEqual({ by: "a_longer_name", ranges: [[2, 2]] });
    expect(decodeFrame(d.messages[0]!, bytes("0207")).map((x) => x.text)).toEqual(["2", "7"]);
  });
  it("reads switches that depend on switches", () => {
    expect(message(corners, "Mux").signals.map((s) => s.only)).toEqual([
      null, { by: "Sel", ranges: [[0, 0]] }, { by: "Sel", ranges: [[1, 1]] }, { by: "Sub", ranges: [[2, 2]] }, { by: "Sel", ranges: [[3, 7], [9, 9]] },
    ]);
  });
  it("lists what it does not understand and goes on", () => {
    const d = parseDbc('BO_ 1 A: 8 X\n SG_ ok : 0|8@1+ (1,0) [0|0] "" X\n SG_ bad : 0|8 (1,0)\n SG_ 0_odd : 8|8@1+ (1,0) [0|0] "" X\nnonsense\nBO_ 2 B: 1 X\n');
    expect(d.messages.map((m) => m.signals.map((s) => s.name))).toEqual([["ok", "0_odd"], []]);
    expect(d.skipped.map((s) => s.line)).toEqual([3, 5]);
  });
  it("refuses other files", () => {
    for (const t of ["", "WDBC\u0001\u0002", "BO_", "hello"]) expect(() => parseDbc(t)).toThrow(DbcError);
  });
  it("ends on damage", () => {
    const text = load("../../../../apps/web/public/samples/sample-vehicle.dbc");
    let seed = 5;
    const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    for (let k = 0; k < 400; k++) {
      let t = text;
      for (let i = 0; i <= k % 5; i++) { const at = random(t.length); t = t.slice(0, at) + ["", '"', "\n", ";", "-", "9".repeat(20)][random(6)] + t.slice(at + random(12)); }
      try { const d = parseDbc(t); for (const m of d.messages) decodeFrame(m, bytes("0123456789abcdef")); dbcTable(d); } catch (e) { expect(e).toBeInstanceOf(DbcError); }
    }
  });
  it("reads the Windows code page of the reader's language", () => {
    const korean = Uint8Array.of(0xbf, 0xa3, 0xc1, 0xf8, 0x20, 0x31); // 엔진 1
    expect(dbcText(korean, "ko-KR")).toBe("엔진 1");
    expect(dbcText(korean)).toBe("¿£Áø 1");
    expect(dbcText(Uint8Array.of(0xb0, 0x43), "ko")).toBe("°C");
    expect(dbcText(Uint8Array.of(0xb0, 0x43), "ja")).toBe("°C");
    expect(dbcText(Uint8Array.of(0x83, 0x47, 0x83, 0x93, 0x83, 0x57, 0x83, 0x93), "ja")).toBe("エンジン");
    expect(dbcText(Uint8Array.of(0xb0, 0x43))).toBe("°C");
    expect(dbcText(new TextEncoder().encode("°C"))).toBe("°C");
  });
});

describe("frames as text", () => {
  const f = (s: string) => { const r = parseFrameText(s); return r && [r.id, r.extended, Buffer.from(r.data).toString("hex")]; };
  it("reads the usual ways of writing one", () => {
    expect(f("123#11223344")).toEqual([0x123, false, "11223344"]);
    expect(f("0x123 11 22 33")).toEqual([0x123, false, "112233"]);
    expect(f("0x7E8, 0x11, 0x22")).toEqual([0x7e8, false, "1122"]);
    expect(f("  can0  18FEF100   [3]  11 22 33")).toEqual([0x18fef100, true, "112233"]);
    expect(f("(1700000000.123456) vcan0 123#DEADBEEF")).toEqual([0x123, false, "deadbeef"]);
    expect(f("12x 01")).toEqual([0x12, true, "01"]);
    expect(f("123##1AABB")).toEqual([0x123, false, "aabb"]);
    expect(f("100")).toEqual([0x100, false, ""]);
    for (const bad of ["", "xyz", "123#1", "123 zz", "FFFFFFFF#00"]) expect(f(bad), bad).toBeNull();
  });
  it("finds a J1939 message whatever its priority and sender", () => {
    expect(pgnOf(0x18fef5fe)).toBe(65269);
    expect(pgnOf(0x0c00a0b1)).toBe(0); // PDU1: the destination is not part of the group
    expect(messageFinder(sample)(0x0cfef521, true)?.name).toBe("AmbientConditions");
    expect(messageFinder(sample)(0x0cfef621, true)).toBeUndefined();
  });
  it("lists the bits a signal takes", () => {
    const s = message(sample, "GearboxStatus").signals.find((x) => x.name === "GearboxOilTemperature")!;
    expect(signalBits(s)).toEqual([15, 14, 13, 12, 11, 10, 9, 8, 23, 22]);
  });
});
