import { describe, expect, it } from "vitest";
import { byteAt, compareFirmware, cropSegments, firmwareKind, mergeSegments, parseFirmwareText, parseIntelHex, parseSrec, repairChecksums, segmentsToBin, toCArray, toIntelHex, toSrec, type FirmwareImage, type MemSegment } from "./firmware";

const seq = (n: number, k = 1) => Uint8Array.from({ length: n }, (_, i) => (i * k) & 255);
const bytes = (s: string) => new TextEncoder().encode(s);
const image = (text: string): FirmwareImage => {
  const r = parseFirmwareText(text);
  if (!r.ok) throw new Error(`${r.line}: ${r.error}`);
  return r.image;
};
const flat = (s: MemSegment[]) => s.map((x) => `${x.address.toString(16)}:${[...x.data].join()}`);

describe("segments", () => {
  it("merges in any order, a later piece wins, and conflicts are counted", () => {
    const m = mergeSegments([{ address: 4, data: seq(2) }, { address: 0, data: Uint8Array.of(9, 9, 9, 9) }, { address: 2, data: Uint8Array.of(9, 7, 0) }, { address: 20, data: new Uint8Array(0) }]);
    expect(flat(m.segments)).toEqual(["0:9,9,9,7,0,1"]);
    expect(m.conflicts).toBe(1);
  });
  it("crops", () => {
    expect(flat(cropSegments([{ address: 0, data: seq(4) }, { address: 8, data: seq(4) }], 2, 9))).toEqual(["2:2,3", "8:0,1"]);
  });
  it("reads 4 MB of records in reasonable time", () => {
    const data = seq(4 << 20, 7), t = Date.now(), r = image(toIntelHex([{ address: 0x08000000, data }]));
    expect(r.segments.length).toBe(1);
    expect(r.segments[0]!.data.length).toBe(data.length);
    expect(Date.now() - t).toBeLessThan(8000); // before 2026-12-25, 2 MB took 49 s
  }, 20_000);
});

describe("Intel HEX", () => {
  it("ends a record at a 64 KB border", () => {
    const hex = toIntelHex([{ address: 0x0800fff8, data: seq(32) }]);
    expect(hex.split("\n").slice(0, 4)).toEqual([":020000040800F2", ":08FFF8000001020304050607E5", ":020000040801F1", expect.stringMatching(/^:1000000008090A/)]);
    expect(flat(image(hex).segments)).toEqual([`800fff8:${seq(32).join()}`]);
  });
  it("keeps the start address, also as CS:IP", () => {
    expect(image(toIntelHex([{ address: 0, data: seq(1) }], { startAddress: 0x080001c5 })).startAddress).toBe(0x080001c5);
    const old = image(":0400000300003800C1\n:0100000055AA\n:00000001FF");
    expect(old).toMatchObject({ startAddress: 0x3800, startIsSegmented: true });
    expect(toIntelHex(old.segments, old)).toContain(":0400000300003800C1");
    expect(toSrec([{ address: 0, data: seq(1) }], { startAddress: 0x12340005, startIsSegmented: true })).toContain("S804012345");
  });
  it("names the right checksum, and what was read when only the last line is missing", () => {
    expect(parseIntelHex(":0100000055AB")).toMatchObject({ ok: false, line: 1, params: { found: "AB", right: "AA" } });
    const r = parseIntelHex(":0100000055AA\n");
    expect(r).toMatchObject({ ok: false, partial: { format: "ihex" } });
    expect(r.ok || flat(r.partial!.segments)).toEqual(["0:85"]);
  });
  it("refuses damaged lines", () => {
    for (const bad of ["x", ":", ":0", ":01000000", ":0100000055AAFF", ":0100000G55AA", ":0100000601F8", ":0300000400000 F9"]) expect(parseIntelHex(`${bad}\n:00000001FF`).ok, bad).toBe(false);
  });
});

describe("S-Record", () => {
  it("reads S6, the header, the start address and a wrong count", () => {
    const s = "S00F000068656C6C6F202020202000003C\nS11F00007C0802A6900100049421FFF07C6C1B787C8C23783C6000003863000026\nS5030001FB\nS9030000FC";
    expect(image(s)).toMatchObject({ header: "hello", startAddress: 0 });
    expect(image(s).countMismatch).toBeUndefined();
    expect(image(s.replace("S5030001FB", "S604000002F9")).countMismatch).toEqual({ said: 2, found: 1 });
    expect(image(s.toLowerCase()).segments[0]!.data.length).toBe(28);
  });
  it("writes the address length asked for, never a shorter one than needed", () => {
    const one = [{ address: 0x10, data: seq(1) }];
    expect(toSrec(one).split("\n")[1]).toBe("S104001000EB");
    expect(toSrec(one, { addressBytes: 4 }).split("\n")[1]).toBe("S3060000001000E9");
    expect(toSrec([{ address: 0x1000000, data: seq(1) }], { addressBytes: 2 })).toMatch(/\nS3/);
    expect(image(toSrec(one, { startAddress: 0x08000101 })).startAddress).toBe(0x08000101);
    expect(toSrec([{ address: 0xffffffff, data: seq(1) }])).toMatch(/\nS306FFFFFFFF00/);
  });
});

describe("all formats", () => {
  it("tells them apart", () => {
    expect(firmwareKind(bytes("\r\n :10010000"))).toBe("ihex");
    expect(firmwareKind(bytes("﻿S1130000"))).toBe("srec");
    for (const s of ["", ":", ": note", "Sorry", "S", "\x7fELF"]) expect(firmwareKind(bytes(s)), s).toBe("bin");
    expect(image("﻿:0100000055AA\n:00000001FF").segments.length).toBe(1);
  });
  it("repairs checksums and nothing else", () => {
    const text = " :0100000055AB\r\n:00000001FF\r\nS104001000EC\r\n; note\r\n:0200000055AB";
    expect(repairChecksums(text)).toEqual({ text: " :0100000055AA\r\n:00000001FF\r\nS104001000EB\r\n; note\r\n:0200000055AB", repaired: 2 });
  });
  it("writes C arrays with valid names", () => {
    const c = toCArray([{ address: 0x100, data: seq(13) }, { address: 0x200, data: seq(1) }], "1 boot-loader");
    expect(c).toContain("const uint8_t _1_boot_loader_1[13] = {\n    0x00, 0x01,");
    expect(c).toContain("/* 0x00000200, 1 bytes */");
    expect(toCArray([{ address: 0, data: seq(1) }], "펌웨어")).toContain("uint8_t firmware[1]");
  });
});

describe("comparison by address", () => {
  const A: MemSegment[] = [{ address: 0, data: seq(16) }, { address: 0x100, data: seq(4) }];
  it("ignores how the records are cut and in which order they come", () => {
    const cut = toIntelHex(A, 3).split("\n"), text = [...cut.slice(1, -2).reverse(), ":00000001FF"].join("\n");
    expect(compareFirmware(A, image(text).segments)).toMatchObject({ equal: 20, differences: [] });
    expect(compareFirmware(A, image(toSrec(A, 5)).segments)).toMatchObject({ equal: 20, differences: [] });
  });
  it("finds changed, missing and added bytes", () => {
    const b = seq(18);
    b[3] = 99; b[5] = 99; b[15] = 99;
    const r = compareFirmware(A, [{ address: 0, data: b }]);
    expect(r).toMatchObject({ equal: 13, changed: 3, onlyA: 4, onlyB: 2, more: false });
    expect(r.differences.map((d) => `${d.kind} ${d.from}-${d.to}`)).toEqual(["changed 3-3", "changed 5-5", "changed 15-15", "onlyB 16-17", "onlyA 256-259"]);
    expect(compareFirmware(A, [{ address: 0, data: b }], { join: 1 }).differences[0]).toEqual({ kind: "changed", from: 3, to: 5, bytes: 2 });
  });
  it("takes a missing byte as erased flash if asked to", () => {
    const padded = segmentsToBin(A).data;
    expect(compareFirmware(A, [{ address: 0, data: padded }]).onlyB).toBe(0xf0);
    expect(compareFirmware(A, [{ address: 0, data: padded }], { missing: 0xff })).toMatchObject({ equal: 0x104, differences: [] });
  });
  it("agrees with a comparison byte by byte", () => {
    let x = 5;
    const rnd = (n: number) => (x = (Math.imul(x, 1103515245) + 12345) >>> 0) % n;
    for (let k = 0; k < 300; k++) {
      const make = () => Array.from({ length: rnd(5) }, () => ({ address: rnd(60), data: Uint8Array.from({ length: rnd(20) }, () => rnd(2)) }));
      const p = mergeSegments(make()).segments, q = mergeSegments(make()).segments, want = { equal: 0, changed: 0, onlyA: 0, onlyB: 0 };
      const kinds: string[] = [];
      for (let at = 0; at < 90; at++) {
        const u = byteAt(p, at), v = byteAt(q, at);
        if (u === null && v === null) { kinds.push("-"); continue; }
        const kind = u === null ? "onlyB" : v === null ? "onlyA" : u === v ? "equal" : "changed";
        want[kind]++;
        kinds.push(kind);
      }
      const r = compareFirmware(p, q);
      expect(r).toMatchObject(want);
      const seen = Array.from({ length: 90 }, (_, at) => r.differences.find((d) => at >= d.from && at <= d.to)?.kind ?? (kinds[at] === "-" ? "-" : "equal"));
      expect(seen).toEqual(kinds);
    }
  });
  it("counts beyond the limit of the list", () => {
    const b = seq(100).map((v, i) => (i % 2 ? v : v ^ 1));
    expect(compareFirmware([{ address: 0, data: seq(100) }], [{ address: 0, data: b }], { limit: 10 })).toMatchObject({ changed: 50, more: true, differences: { length: 10 } });
  });
});
