import { deflateRawSync, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { inflateRaw, inflateZlib } from "./inflate";

describe("inflate, against zlib", () => {
  it("unpacks every block type", () => {
    const random = Uint8Array.from({ length: 70000 }, (_, i) => (i * i * 31 + (i >> 5)) & 255);
    const text = new TextEncoder().encode("the same words again, ".repeat(4000));
    for (const data of [new Uint8Array(0), Uint8Array.of(7), random, text, new Uint8Array(300000)]) {
      for (const level of [0, 1, 6, 9]) for (const strategy of [0, 2, 4]) {
        expect(Buffer.compare(inflateRaw(deflateRawSync(data, { level, strategy }), data.length), data)).toBe(0);
      }
      expect(Buffer.compare(inflateZlib(deflateSync(data), data.length), data)).toBe(0);
    }
  });
  it("stops at the announced length and at damage", () => {
    const packed = deflateSync(new Uint8Array(1e6));
    expect(() => inflateZlib(packed, 1000)).toThrow(/more data/);
    expect(() => inflateZlib(packed.subarray(0, 20), 1e6)).toThrow();
    expect(() => inflateZlib(new TextEncoder().encode("hello world"), 100)).toThrow(/zlib/);
  });
});
