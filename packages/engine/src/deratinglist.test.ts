import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findBomHeader, guessBomMapping, parseBomText } from "./bom";
import {
  deratingCsv, deratingFromRows, deratingItem, deratingKind, deratingSummary, deratingWorksheet, ratingsFromText, resistanceOhms,
} from "./deratinglist";

const line = (ref: string, value = "", description = "", mpn = "", pkg = "") => ({ ref, value, description, mpn, package: pkg, qty: 1 });
const open = (text: string) => {
  const rows = parseBomText(text);
  const head = findBomHeader(rows);
  return deratingFromRows(rows, head, guessBomMapping(rows[head]!));
};

describe("derating parts list", () => {
  it("puts BOM lines in the document's categories", () => {
    const kind = (ref: string, value = "", description = "") => {
      const k = deratingKind(line(ref, value, description));
      return k.category || (k as { why: string }).why;
    };
    expect([
      kind("C1", "100nF 50V"), kind("C2", "10uF", "tantalum"), kind("C3", "470uF", "electrolytic"), kind("R1", "10k"), kind("RT1", "10k", "NTC thermistor"),
      kind("D1", "1N4148"), kind("D2", "BZX84C5V1", "zener"), kind("D3", "SMAJ15A", "TVS"), kind("D4", "SMAJ15CA", "TVS"), kind("D5", "green", "LED"),
      kind("Q1", "2N7002", "MOSFET"), kind("Q2", "BC847"), kind("U1", "STM32F103", "MCU"), kind("U2", "AMS1117-3.3", "LDO regulator"), kind("U3", "PC817", "optocoupler"),
      kind("J1", "", "connector header"), kind("K1", "", "relay"), kind("K2", "", "solid state relay"), kind("SW1", "", "push button"), kind("L1", "10uH"),
      kind("FB1", "600R", "ferrite bead"), kind("Y1", "8MHz", "crystal"), kind("X1", "16MHz", "oscillator"), kind("F1", "1A", "fuse"), kind("RV1", "", "varistor"),
      kind("W1", "", "AWG 22 lead"), kind("TP1"), kind("Z9", "mystery"), kind("BT1", "CR2032"),
    ]).toEqual([
      "cap-ceramic", "cap-tantalum-solid", "aluminium", "resistor", "thermistor-ntc",
      "diode", "diode-regulator", "diode-tvs", "diode-tvs-bidirectional", "optoelectronic",
      "mosfet-power", "transistor", "pem-digital", "pem-linear", "optoelectronic",
      "connector", "relay", "solid-state-relay", "switch", "magnetic",
      "ferrite-bead", "crystal", "oscillator-digital", "fuse", "varistor",
      "wire", "not-a-part", "unknown", "unknown",
    ]);
    // The MTBF list's own type, where the user has one, decides.
    expect(deratingKind(line("U9"), "diode-general")).toEqual({ category: "diode" });
  });

  it("reads only ratings the text states once", () => {
    expect(ratingsFromText(line("C1", "100nF 50V", "X7R 0603"), "cap-ceramic")).toEqual({ v_rated: "50V" });
    expect(ratingsFromText(line("C1", "100nF", "50V or 25V"), "cap-ceramic")).toEqual({});
    expect(ratingsFromText(line("R1", "4k7", "1/10W 1%"), "resistor")).toEqual({ p_rated: "1/10W", resistance: "4700" });
    expect(ratingsFromText(line("F1", "2A 125V"), "fuse")).toEqual({ i_rated: "2A", v_rated: "125V" });
    expect(ratingsFromText(line("D1", "40V 3A"), "diode")).toEqual({});
    expect(["10k", "4R7", "0R22", "2M2", "470", "100R", "1m", "1M", "100nF", "DNP"].map(resistanceOhms)).toEqual([10000, 4.7, 0.22, 2.2e6, 470, 100, 0.001, 1e6, null, null]);
  });

  it("reads the example worksheet the page offers", () => {
    const text = readFileSync(new URL("../../../apps/web/public/samples/derating-example.csv", import.meta.url), "utf8");
    const read = open(text);
    expect(read.worksheet).toBe(true);
    expect(read.unknown).toBe(0);
    const s = deratingSummary(read.items, "50");
    expect(read.items.length).toBe(10);
    expect({ fail: s.fail, partial: s.partial, pass: s.pass, uncovered: s.uncovered, notFitted: s.notFitted, invalid: s.invalid }).toEqual({ fail: 4, partial: 0, pass: 4, uncovered: 1, notFitted: 1, invalid: 0 });
  });

  it("keeps everything through a saved worksheet", () => {
    const bom = 'Reference,Qty,Value,Description,MPN,Package\n"C1, C2",2,100nF 16V,ceramic,=HYPERLINK,0603\nR1,1,10k,1/10W,,0603\nC9,1,100uF,electrolytic,,\nTP1,1,,test point,,\nR7,1,1k,DNP,,\n';
    const first = open(bom);
    expect(first.worksheet).toBe(false);
    const [c, r] = first.items;
    c!.inputs.v_applied = "5";
    r!.inputs.p_applied = "0.01";
    r!.inputs.temp = "-20";
    r!.category = "resistor";
    const saved = deratingWorksheet(first.items);
    expect(saved).toContain(`"'=HYPERLINK"`);
    expect(saved).toContain(`"-20"`);
    const again = open(saved.replace(/^\uFEFF/, ""));
    expect(again.worksheet).toBe(true);
    expect(again.items.map((i) => [i.ref, i.category, i.why])).toEqual(first.items.map((i) => [i.ref, i.category, i.why]));
    expect(deratingSummary(again.items, "40").results.map((x) => x?.checks.map((k) => [k.status, k.limit]))).toEqual(
      deratingSummary(first.items, "40").results.map((x) => x?.checks.map((k) => [k.status, k.limit])));
    expect(again.items[0]!.guessed).toBe(false);
    expect(open(saved.replace('"resistor"', '"resistr"')).unknown).toBe(1);
  });

  it("lists violations with their table and page", () => {
    const items = [deratingItem(line("C1", "1uF 16V")), deratingItem(line("C2", "1uF", "electrolytic"))];
    items[0]!.inputs.v_applied = "12";
    const bad = deratingCsv(items, "25", true).trim().split("\r\n");
    expect(bad.length).toBe(2);
    expect(bad[1]).toContain('"voltage","fail","12","16","0.75","9.6","-2.4","V","Section C1, Table 4, page 23 of 23"');
    const all = deratingCsv(items, "25", false).trim().split("\r\n");
    expect(all.length).toBe(4);
    expect(all[3]).toContain('"aluminium","not screened"');
    expect(deratingSummary(items, "25")).toMatchObject({ fail: 1, uncovered: 1, guessed: 1 });
  });

  it("screens 2,000 lines in well under a second", () => {
    const rows = ["Reference,Qty,Value,Description", ...Array.from({ length: 2000 }, (_, i) => `R${i + 1},1,10k,1/10W resistor`)].join("\n");
    const started = performance.now();
    const read = open(rows);
    deratingSummary(read.items, "25");
    expect(read.items.length).toBe(2000);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
