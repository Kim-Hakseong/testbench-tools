import { describe, expect, it } from "vitest";
import vectors from "../vectors/e2e.json";
import { E2E_PROFILES, e2eCheck, e2eCrcInput, e2eFields, e2eHints, e2eProtect, maxCounter, type E2eConfig, type E2eProfile } from "./e2e";

const bytes = (hex: string) => Uint8Array.from(hex.replace(/\s/g, "").match(/../g) ?? [], (h) => parseInt(h, 16));
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const list = Array.from({ length: 16 }, (_, i) => i + 1);
const config = (profile: E2eProfile, dataId: number, more: Partial<E2eConfig> = {}): E2eConfig => ({ profile, dataId, dataIdList: list, idMode: "both", offset: 0, ...more });

describe("the protocol examples of the AUTOSAR specification (R22-11)", () => {
  // Profile, configuration, length of the message, counter, result. All data bytes are zero.
  const examples: [string, E2eConfig, number, number, string][] = [
    ["table 6.20", config("1", 0x123), 8, 0, "cc 00 00 00 00 00 00 00"],
    ["table 6.21", config("1", 0x123), 8, 1, "91 01 00 00 00 00 00 00"],
    ["table 6.22", config("1", 0x123, { idMode: "alternating" }), 8, 0, "ce 00 00 00 00 00 00 00"],
    ["table 6.23", config("1", 0x123, { idMode: "alternating" }), 8, 1, "02 01 00 00 00 00 00 00"],
    ["table 6.24", config("1", 0x123, { idMode: "low" }), 8, 0, "ce 00 00 00 00 00 00 00"],
    ["table 6.25", config("1", 0x123, { idMode: "low" }), 8, 1, "93 01 00 00 00 00 00 00"],
    ["table 6.26", config("1", 0x123, { idMode: "nibble" }), 8, 0, "2a 10 00 00 00 00 00 00"],
    ["table 6.27", config("1", 0x123, { idMode: "nibble" }), 8, 1, "77 11 00 00 00 00 00 00"],
    ...["0e00", "1b01", "9802", "3103", "0d04", "1805", "9b06", "6507", "0808", "1d09", "9e0a", "370b", "0b0c", "1e0d", "9d0e", "cd0f"].flatMap((h, i): [string, E2eConfig, number, number, string][] => [
      [`table 6.36, counter ${i}`, config("2", 0), 8, i, `${h} 00 00 00 00 00 00`], [`table 6.101, counter ${i}`, config("22", 0), 8, i, `${h} 00 00 00 00 00 00`],
    ]),
    ["table 6.42", config("4", 0x0a0b0c0d), 16, 0, "00 10 00 00 0a 0b 0c 0d 86 2b 05 56 00 00 00 00"],
    ["table 6.43", config("4", 0x0a0b0c0d, { offset: 8 }), 24, 0, "00 00 00 00 00 00 00 00 00 18 00 00 0a 0b 0c 0d 69 d7 50 2e 00 00 00 00"],
    ["table 6.53", config("5", 0x1234), 8, 0, "1c ca 00 00 00 00 00 00"],
    ["table 6.54", config("5", 0x1234, { offset: 8 }), 16, 0, "00 00 00 00 00 00 00 00 28 91 00 00 00 00 00 00"],
    ["table 6.64", config("6", 0x1234), 8, 0, "b1 55 00 08 00 00 00 00"],
    ["table 6.65", config("6", 0x1234, { offset: 8 }), 16, 0, "00 00 00 00 00 00 00 00 4e b7 00 10 00 00 00 00"],
    ["table 6.71", config("7", 0x0a0b0c0d), 24, 0, "1f b2 e7 37 fc ed bc d9 00 00 00 18 00 00 00 00 0a 0b 0c 0d 00 00 00 00"],
    ["table 6.72", config("7", 0x0a0b0c0d, { offset: 8 }), 32, 0, "00 00 00 00 00 00 00 00 17 f7 c8 17 32 38 65 a8 00 00 00 20 00 00 00 00 0a 0b 0c 0d 00 00 00 00"],
    ["table 6.78", config("8", 0x0a0b0c0d), 20, 0, "41 49 4e 52 00 00 00 14 00 00 00 00 0a 0b 0c 0d 00 00 00 00"],
    ["table 6.79", config("8", 0x0a0b0c0d, { offset: 8 }), 28, 0, "00 00 00 00 00 00 00 00 e8 91 e5 a8 00 00 00 1c 00 00 00 00 0a 0b 0c 0d 00 00 00 00"],
    ["table 6.88", config("11", 0x123), 8, 0, "cc 00 00 00 00 00 00 00"],
    ["table 6.89", config("11", 0x123), 8, 1, "91 01 00 00 00 00 00 00"],
    ["table 6.90", config("11", 0x123, { idMode: "nibble" }), 8, 0, "2a 10 00 00 00 00 00 00"],
    ["table 6.91", config("11", 0x123, { idMode: "nibble" }), 8, 1, "77 11 00 00 00 00 00 00"],
    ["table 6.92", config("11", 0x123, { idMode: "nibble", offset: 8 }), 16, 0, "00 00 00 00 00 00 00 00 7d 10 00 00 00 00 00 00"],
    ["table 6.108", config("44", 0x0a0b0c0d), 16, 0, "00 10 00 00 0a 0b 0c 0d 86 2b 05 56 00 00 00 00"],
    ["table 6.109", config("44", 0x0a0b0c0d, { offset: 8 }), 24, 0, "00 00 00 00 00 00 00 00 00 18 00 00 0a 0b 0c 0d 69 d7 50 2e 00 00 00 00"],
  ];
  for (const [name, c, length, counter, want] of examples) {
    it(`${name}: profile ${c.profile}`, () => {
      expect(hex(e2eProtect(c, new Uint8Array(length), counter))).toBe(want.replace(/\s/g, ""));
      expect(e2eCheck(c, bytes(want))).toMatchObject({ ok: true, counter });
    });
  }
});

describe("against the library autosar-e2e", () => {
  it(`${vectors.length} random messages`, () => {
    for (const v of vectors) {
      const c: E2eConfig = { profile: v.profile as E2eProfile, dataId: v.dataId, dataIdList: v.dataIdList, idMode: v.idMode as E2eConfig["idMode"], offset: v.offset };
      const counter = e2eCheck(c, bytes(v.before)).counter;
      expect(hex(e2eProtect(c, bytes(v.before), counter)), `${v.profile} ${v.idMode} ${v.offset} ${v.before.length / 2}`).toBe(v.after);
      expect(e2eCheck(c, bytes(v.after)).ok).toBe(true);
    }
  });
});

describe("checking", () => {
  it("notices every changed bit", () => {
    for (const p of E2E_PROFILES) {
      const c = config(p.id, 0x1234), m = e2eProtect(c, bytes("00".repeat(24) + "a5c3"), 3);
      for (let bit = 0; bit < m.length * 8; bit++) {
        const x = m.slice();
        x[bit >> 3]! ^= 1 << (bit & 7);
        expect(e2eCheck(c, x).ok, `${p.id} bit ${bit}`).toBe(false);
      }
    }
  });
  it("names the usual mistakes", () => {
    const m = new Uint8Array(16).fill(0x5a);
    const p5 = config("5", 0x1234), good = e2eProtect(p5, m, 7);
    expect(e2eHints({ ...p5, dataId: 0x3412 }, good)).toEqual([{ kind: "id-swapped", dataId: 0x1234 }]);
    expect(e2eHints({ ...p5, dataId: 0x7777 }, good)).toEqual([{ kind: "id-fits", dataId: 0x1234 }]);
    expect(e2eHints(p5, Uint8Array.from([good[1]!, good[0]!, ...good.subarray(2)]))[0]).toEqual({ kind: "crc-swapped" });
    expect(e2eHints(config("1", 0x123), e2eProtect(config("1", 0x123, { idMode: "nibble" }), m, 2))).toContainEqual({ kind: "id-mode", idMode: "nibble" });
    expect(e2eHints(config("6", 0x1234), e2eProtect(config("5", 0x1234), m, 7))).toContainEqual({ kind: "profile", profile: "5" });
  });
  it("shows what the CRC runs over", () => {
    const i = e2eCrcInput(config("5", 0x1234), bytes("0000070102"));
    expect([[...i.before], hex(i.message), i.after]).toEqual([[], "070102", [0x34, 0x12]]);
    expect(e2eFields(config("7", 1, { offset: 8 })).map((f) => [f.name, f.at])).toEqual([["CRC", 8], ["Length", 16], ["Counter", 20], ["Data ID", 24]]);
    expect([maxCounter("1"), maxCounter("2"), maxCounter("5"), maxCounter("7")]).toEqual([14, 15, 255, 4294967295]);
  });
  it("refuses a message without room for the header", () => {
    expect(() => e2eProtect(config("7", 1), new Uint8Array(19), 0)).toThrow(RangeError);
    expect(() => e2eCheck(config("1", 1, { offset: 7 }), new Uint8Array(8))).toThrow(RangeError);
  });
});
