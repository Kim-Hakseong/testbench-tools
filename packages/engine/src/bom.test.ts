import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bomLines, countDesignators, csvCell, decodeBomText, findBomHeader, guessBomMapping, parseBomText } from "./bom";
import { capacitanceUf, guessPartType } from "./bomguess";
import { linesFromBom, mtbfCsv, mtbfSummary } from "./mtbfproject";
import { mtbf217CountType } from "./mtbf217count";

const read = (name: string) => {
  const rows = parseBomText(decodeBomText(new Uint8Array(readFileSync(new URL(`../vectors/bom/${name}`, import.meta.url)))));
  const header = findBomHeader(rows);
  const map = guessBomMapping(rows[header]!);
  return { map, ...bomLines(rows, header, map) };
};
/** ref → generic type, or the reason why there is none. */
const types = (lines: ReturnType<typeof read>["lines"]) =>
  Object.fromEntries(linesFromBom(lines).map((l) => [l.ref, l.method === "count" ? l.type : `${l.method}:${l.why}`]));

describe("BOM import", () => {
  it("KiCad grouped CSV, with its lines above the header", () => {
    const { map, lines } = read("kicad.csv");
    expect(map).toEqual({ ref: 0, qty: 1, value: 2, package: 4, description: 5, dnp: 6 });
    expect(lines.length).toBe(15);
    expect(lines.reduce((s, l) => s + l.qty, 0)).toBe(28);
    expect(types(lines)).toEqual({
      "C1, C2": "cap-ce", "C3-C10": "cap-cdr", D1: "diode-tvs", D2: "diode-rectifier", "D3, D4": "diode-zener", D5: "opto-led",
      J1: "conn-rect", Q1: "fet", "R1, R2, R3, R4": "res-rm", R5: "excluded:dnp", "TP1, TP2": "unclassified:not-a-part",
      U1: "ic-mos-cpu-32", U2: "mem-mos-prom-64k", U3: "unclassified:no-match", Y1: "crystal",
    });
  });

  it("Altium CSV", () => {
    const { map, lines } = read("altium.csv");
    expect(map).toEqual({ ref: 2, qty: 5, value: 0, description: 1, package: 3 });
    expect(types(lines)).toEqual({
      "C1, C2, C3": "cap-cdr", L1: "coil-fixed", "FB1, FB2": "filter-ceramic", U1: "ic-bip-linear-300", "U2, U3": "opto-isolator",
      K1: "relay-general", F1: "fuse", "MH1, MH2": "unclassified:not-a-part",
    });
  });

  it("OrCAD report: tabs, a ruled line and a wrapped designator list", () => {
    const { map, lines } = read("orcad.bom");
    expect(map).toEqual({ qty: 1, ref: 2, value: 3 });
    expect(lines.length).toBe(7);
    expect(lines[1]).toMatchObject({ qty: 12, warnings: [] });
    expect(countDesignators(lines[1]!.ref)).toBe(12);
    expect(types(lines)).toMatchObject({
      "C1,C2": "cap-cdr", SW1: "switch-pushbutton", T1: "xfmr-flyback", "D1,D2": "diode-switching", U1: "ic-mos-logic-100", X1: "crystal",
    });
  });

  it("loses no line: every row is counted, left out with a reason, or an error", () => {
    for (const name of ["kicad.csv", "altium.csv", "orcad.bom"]) {
      const lines = linesFromBom(read(name).lines);
      const s = mtbfSummary(lines, "GF Ground Fixed");
      expect(s.counted.lines + s.unclassified.lines + s.excluded.lines + s.errors, name).toBe(lines.length);
      expect(s.errors, name).toBe(0);
    }
  });

  it("counts designators and ranges", () => {
    expect([countDesignators(""), countDesignators("R1"), countDesignators("R1, R2 R3"), countDesignators("R1-R10"), countDesignators("C3 - C10, C20"), countDesignators("U1-A"), countDesignators("LD1-18")]).toEqual([0, 1, 3, 10, 9, 1, 18]);
  });

  it("takes the quantity from the designators when the column is empty, and says when they disagree", () => {
    const rows = parseBomText("Designator;Quantity;Value\nR1-R4;;1k\nR5,R6;3;1k\nR7;two;1k\n");
    const { lines } = bomLines(rows, 0, guessBomMapping(rows[0]!));
    expect(lines.map((l) => [l.qty, l.warnings])).toEqual([[4, ["qty-from-ref"]], [3, ["qty-mismatch"]], [1, ["qty-bad"]]]);
  });

  it("takes DNP written as a value", () => {
    const rows = parseBomText("Reference,Value\nR1,DNP\nR2,dni 10k\nU1,DNP83848\n");
    expect(bomLines(rows, 0, guessBomMapping(rows[0]!)).lines.map((l) => l.dnp)).toEqual([true, true, false]);
  });

  it("reads UTF-16 and the Korean code page", () => {
    const utf16 = new Uint8Array([0xff, 0xfe, ...[..."Ref\tQty"].flatMap((c) => [c.charCodeAt(0), 0])]);
    expect(decodeBomText(utf16)).toBe("Ref\tQty");
    // "수량" in EUC-KR
    expect(decodeBomText(new Uint8Array([0xbc, 0xf6, 0xb7, 0xae]))).toBe("수량");
    // "10µF ±5%" in the western code page must not turn into Korean.
    expect(decodeBomText(new Uint8Array([0x31, 0x30, 0xb5, 0x46, 0x20, 0xb1, 0x35, 0x25]))).toBe("10µF ±5%");
  });

  it("escapes cells a spreadsheet would run as a formula", () => {
    for (const bad of ["=1+1", "+cmd", "-2", "@SUM(A1)", " =1", "\tx"]) expect(csvCell(bad).startsWith(`"'`), bad).toBe(true);
    expect(csvCell('a "b"')).toBe('"a ""b"""');
    const csv = mtbfCsv(linesFromBom(read("kicad.csv").lines), "GF Ground Fixed");
    expect(csv).toContain(`"'=HYPERLINK(""http://example.invalid"",""x"")"`);
    expect(csv).not.toMatch(/(^|,)"[=+\-@]/m);
  });

  it("reads a 2,000 line BOM in under 2 seconds", () => {
    const kinds = ["10k,Resistor,R_0603", "100nF,Unpolarized capacitor,C_0402", "1N4148,Diode,SOD-123", "STM32F103,MCU,LQFP-48", "MYSTERY,Module,SMD"];
    const prefix = ["R", "C", "D", "U", "U"];
    const text = "Reference,Value,Description,Footprint,Qty\n" + Array.from({ length: 2000 }, (_, i) => `${prefix[i % 5]}${i},${kinds[i % 5]},1`).join("\n");
    const start = performance.now();
    const rows = parseBomText(text);
    const { lines } = bomLines(rows, 0, guessBomMapping(rows[0]!));
    const s = mtbfSummary(linesFromBom(lines), "GF Ground Fixed");
    expect(performance.now() - start).toBeLessThan(2000);
    expect([lines.length, s.counted.lines, s.unclassified.lines]).toEqual([2000, 1600, 400]);
  });

  it("guesses name only types that exist, and only with a reason otherwise", () => {
    const g = (ref: string, value = "", description = "") => {
      const r = guessPartType({ ref, value, description, mpn: "", package: "" });
      if (r.type) expect(mtbf217CountType(r.type), r.type).toBeDefined();
      return r.type || (r as { why: string }).why;
    };
    expect([g("RN1"), g("RT1", "10k NTC"), g("RV1", "14D471 varistor"), g("VR1"), g("Q2", "IRFZ44N"), g("Q3", "BC847"), g("Q4", "IKW40 IGBT")]).toEqual(
      ["res-rz", "res-rth", "diode-tvs", "res-rj", "fet", "bjt", "no-model"]);
    expect([g("U5", "W25Q64", "64 Mbit flash"), g("U6", "XC7A35T", "FPGA"), g("U7", "ATmega328P"), g("U8", "8KB EEPROM"), g("U9", "8Kb EEPROM")]).toEqual(
      ["memory-too-large", "large-logic", "ic-mos-cpu-8", "mem-mos-prom-64k", "mem-mos-prom-16k"]);
    expect([g("", "", "thick film resistor"), g("저항1", "", "저항"), g("BT1", "CR2032"), g("", "")]).toEqual(["res-rm", "res-rm", "no-model", "no-match"]);
  });

  it("reads a capacitance", () => {
    expect([capacitanceUf("100nF"), capacitanceUf("4u7"), capacitanceUf("22 µF 25V"), capacitanceUf("15pF"), capacitanceUf("10k")]).toEqual([0.1, 4.7, 22, 0.000015, null]);
  });
});
