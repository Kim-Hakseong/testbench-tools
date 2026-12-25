import { describe, expect, it } from "vitest";
import { bytesToHex, float32ToRegisters, parseHex } from "./convert";
import { numberToBytes, readNumber, reverseInGroups, shortFloat32, toBigEndian } from "./endian";
import { swapBytesInWords, swapWords } from "./bits";

const hex = (s: string) => (parseHex(s) as { bytes: Uint8Array }).bytes;

describe("byte orders", () => {
  it("reverses inside groups and leaves a short rest alone", () => {
    expect(bytesToHex(reverseInGroups(hex("01 02 03 04 05 06 07 08 09"), 4))).toBe("04 03 02 01 08 07 06 05 09");
    expect(bytesToHex(reverseInGroups(hex("01 02 03 04"), 2))).toBe(bytesToHex(swapBytesInWords(hex("01 02 03 04"))));
  });
  it("wordSwap and byteSwap are the older functions for 32 bits, and turn the registers round for 64", () => {
    const b = hex("AB CD EF 01");
    expect(bytesToHex(toBigEndian(b, "wordSwap"))).toBe(bytesToHex(swapWords(b)));
    expect(bytesToHex(toBigEndian(b, "byteSwap"))).toBe(bytesToHex(swapBytesInWords(b)));
    expect(bytesToHex(toBigEndian(hex("01 02 03 04 05 06 07 08"), "wordSwap"))).toBe("07 08 05 06 03 04 01 02");
  });
  it("reads integers and floats", () => {
    const b = hex("12 34 56 78");
    expect(readNumber(b, "big", "unsigned")).toBe("305419896");
    expect(readNumber(b, "little", "unsigned")).toBe("2018915346");
    expect(readNumber(hex("FE FF"), "little", "signed")).toBe("-2");
    expect(readNumber(hex("FF FF FF FF FF FF FF FF"), "big", "unsigned")).toBe("18446744073709551615");
    expect(readNumber(hex("00 00 80 3F"), "little", "float")).toBe("1");
    expect(readNumber(hex("40 09 21 FB 54 44 2D 18"), "big", "float")).toBe("3.141592653589793");
    expect(readNumber(hex("40 48 F5 C3"), "big", "float")).toBe("3.14");
    expect(readNumber(hex("12 34"), "big", "float")).toBe("");
    for (const [order, name] of [["big", "ABCD"], ["little", "DCBA"], ["wordSwap", "CDAB"], ["byteSwap", "BADC"]] as const) {
      const [r0, r1] = float32ToRegisters(-273.15, name);
      expect(readNumber(Uint8Array.of(r0 >> 8, r0 & 255, r1 >> 8, r1 & 255), order, "float"), name).toBe("-273.15");
    }
  });
  it("the short form of a float32 always reads back as the same float32", () => {
    const view = new DataView(new ArrayBuffer(4));
    for (let i = 0, x = 1; i < 20000; i++) {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      view.setUint32(0, x);
      const v = view.getFloat32(0);
      if (Number.isNaN(v)) continue;
      expect(Math.fround(Number(shortFloat32(v)))).toBe(v);
    }
    expect(shortFloat32(-0)).toBe("-0");
  });
  it("turns numbers into bytes and says why it cannot", () => {
    const h = (r: ReturnType<typeof numberToBytes>) => (r.ok ? bytesToHex(r.bytes) : `${r.reason} ${r.min ?? ""} ${r.max ?? ""}`.trim());
    expect(h(numberToBytes("-2", 2, "signed"))).toBe("FF FE");
    expect(h(numberToBytes("0x1234", 4, "unsigned"))).toBe("00 00 12 34");
    expect(h(numberToBytes("18446744073709551615", 8, "unsigned"))).toBe("FF FF FF FF FF FF FF FF");
    expect(h(numberToBytes("3.14", 4, "float"))).toBe("40 48 F5 C3");
    expect(h(numberToBytes("-inf", 8, "float"))).toBe("FF F0 00 00 00 00 00 00");
    expect(h(numberToBytes("32768", 2, "signed"))).toBe("range -32768 32767");
    expect(h(numberToBytes("-1", 4, "unsigned"))).toBe("range 0 4294967295");
    expect(h(numberToBytes("1e39", 4, "float"))).toBe("range -3.4028235e+38 3.4028235e+38");
    for (const bad of ["", "1.5", "12a", "0x"]) expect(h(numberToBytes(bad, 4, "signed")), bad).toBe("syntax");
    for (const bad of ["", "1,5", "e5", "0x10", "."]) expect(h(numberToBytes(bad, 4, "float")), bad).toBe("syntax");
  });
});
