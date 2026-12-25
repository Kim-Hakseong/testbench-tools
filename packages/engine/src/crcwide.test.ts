import { describe, expect, it } from "vitest";
import { crc } from "./checksum";
import { crcAsC, CrcStream, crcWide, crcWideBytes, reflectBig, unreversedPoly, WIDE_CRC_PRESETS, wideCrcName } from "./crcwide";
import reveng from "../vectors/crc-reveng.json";
import wideCatalogue from "../vectors/crc-wide.json";

const DATA = new TextEncoder().encode("123456789");

describe("CRCs of 1 to 64 bits", () => {
  it("the models of 40 and 64 bits are those of the RevEng catalogue, with its check values", () => {
    expect(wideCatalogue.length).toBe(8);
    for (const a of wideCatalogue) {
      const p = WIDE_CRC_PRESETS.find((q) => q.name === a.name)!;
      expect({ ...p }, a.name).toEqual({ name: a.name, width: a.width, poly: BigInt(a.poly), init: BigInt(a.init), refin: a.refin, refout: a.refout, xorout: BigInt(a.xorout) });
      expect(crcWide(DATA, p), a.name).toBe(BigInt(a.check));
    }
  });
  it(`${reveng.length} algorithms of up to 32 bits agree with the catalogue too`, () => {
    for (const a of reveng) expect(crcWide(DATA, { ...a, poly: BigInt(a.poly), init: BigInt(a.init), xorout: BigInt(a.xorout) }), a.name).toBe(BigInt(a.check));
  });
  it("agrees with the 32-bit engine for every width, reflection and length", () => {
    let seed = 7;
    const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
    for (let width = 1; width <= 32; width++) for (let k = 0; k < 8; k++) {
      const m = 2 ** width, pick = () => Math.floor(rnd() * m);
      const p = { width, poly: pick(), init: pick(), xorout: pick(), refin: !!(k & 1), refout: !!(k & 2) };
      const data = Uint8Array.from({ length: Math.floor(rnd() * 40) }, () => Math.floor(rnd() * 256));
      expect(crcWide(data, { ...p, poly: BigInt(p.poly), init: BigInt(p.init), xorout: BigInt(p.xorout) }), JSON.stringify(p)).toBe(BigInt(crc(data, p)));
    }
  });
  it("gives the same for data in pieces", () => {
    for (const p of WIDE_CRC_PRESETS) {
      const s = new CrcStream(p);
      for (const b of DATA) s.update(Uint8Array.of(b));
      expect(s.value(), p.name).toBe(crcWide(DATA, p));
    }
  });
  it("splits into bytes, names a model and recognises a reversed polynomial", () => {
    expect(crcWideBytes(0x995dc9bbdf1939fan, 64)).toEqual({ le: [0xfa, 0x39, 0x19, 0xdf, 0xbb, 0xc9, 0x5d, 0x99], be: [0x99, 0x5d, 0xc9, 0xbb, 0xdf, 0x19, 0x39, 0xfa] });
    expect(crcWideBytes(0xabcn, 12).be).toEqual([0x0a, 0xbc]);
    for (const p of WIDE_CRC_PRESETS) expect(wideCrcName(p)).toBe(p.name);
    expect(wideCrcName({ width: 16, poly: 0x1021n, init: 1n, refin: false, refout: false, xorout: 0n })).toBeNull();
    for (const [turned, w, poly] of [[0xa001n, 16, 0x8005n], [0x8408n, 16, 0x1021n], [0xedb88320n, 32, 0x04c11db7n], [0x82f63b78n, 32, 0x1edc6f41n], [0x8cn, 8, 0x31n], [0xc96c5795d7870f42n, 64, 0x42f0e1eba9ea3693n]] as const) {
      expect(unreversedPoly(turned, w)).toBe(poly);
      expect(unreversedPoly(poly, w)).toBeNull();
      expect(reflectBig(turned, w)).toBe(poly);
    }
    expect(unreversedPoly(0x1234n, 16)).toBeNull();
  });
  it("writes C with the model's name and check value", () => {
    const c = crcAsC(WIDE_CRC_PRESETS.find((p) => p.name === "CRC-16/MODBUS")!, false);
    expect(c).toContain("uint16_t crc_16_modbus(const uint8_t *data, size_t len)");
    expect(c).toContain("0xA001U");
    expect(c).toContain('give 0x4B37');
  });
});
