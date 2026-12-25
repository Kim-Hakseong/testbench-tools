import { describe, expect, it } from "vitest";
import { bcdValue, bnrValue, buildArinc429, decodeArinc429, decodeBcd, parseArinc429List } from "./arinc429";

const list = (s: string, o?: "label-first") => { const r = parseArinc429List(s, o); return r.ok ? r.words.map((w) => w.toString(16)) : `line ${r.line}`; };

describe("several ARINC 429 words", () => {
  it("reads one word on a line in the usual spellings", () => {
    expect(list("0xE00640A1\n\n E0 06 40 A1\ne00640a1\n0xE006_40A1\n11100000000001100100000010100001\n1110 0000 0000 0110 0100 0000 1010 0001")).toEqual(Array(6).fill("e00640a1"));
    expect(list("2D1")).toEqual(["2d1"]);
  });
  it("reads logs, lists and byte dumps", () => {
    expect(list("0.001200 CH1 E00640A1 OK\n0.002200 CH1 0x600641A1")).toEqual(["e00640a1", "600641a1"]);
    expect(list("E00640A1, 600641A1; 600642A1")).toEqual(["e00640a1", "600641a1", "600642a1"]);
    expect(list("E0 06 40 A1 60 06 41 A1")).toEqual(["e00640a1", "600641a1"]);
  });
  it("turns the bytes of tools that put the label first", () => {
    expect(list("A1 40 06 E0", "label-first")).toEqual(["e00640a1"]);
    expect(list("11100000000001100100000010100001", "label-first")).toEqual(["e00640a1"]);
  });
  it("names the line it cannot read", () => {
    expect(list("E00640A1\nhello")).toBe("line 2");
    expect(list("E00640A1F")).toBe("line 1");
    expect(list("12345678.5")).toBe("line 1");
    expect(list("")).toEqual([]);
  });
});

describe("values with the resolution of the ICD", () => {
  it("BNR: only the significant bits count, negative values too", () => {
    expect(bnrValue(400, 512)).toBe(0.78125);
    expect(bnrValue(400, 512, 18)).toBe((400 * 512) / 2 ** 18);
    expect(bnrValue(0x10300, 512, 10)).toBe(128 + 0x3 * 0.5);
    expect(bnrValue(-1, 180, 18)).toBe(-180 / 2 ** 18);
    expect(bnrValue(-256, 1024, 10)).toBe(-1);
    // The padding below 10 bits is not zero: the value stays.
    expect(bnrValue(-256 + 200, 1024, 10)).toBe(-1);
  });
  it("BCD: sign from the SSM, resolution applied", () => {
    const d = decodeBcd(0x25786);
    expect(bcdValue(d, 0, 0.1)).toBe(2578.6);
    expect(bcdValue(d, 3)).toBe(-25786);
    expect(bcdValue(decodeBcd(0x2578a), 0)).toBeNull();
    const w = buildArinc429({ labelOctal: "201", bcdDigits: [2, 5, 7, 8, 6], ssm: 0 });
    expect(w.ok && bcdValue(decodeArinc429(w.word.raw).bcd, 0, 0.01)).toBe(257.86);
  });
});
