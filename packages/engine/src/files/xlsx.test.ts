import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { sheetNames, writeXlsx, type XlsxCell } from "./xlsx";

async function unzip(blob: Blob): Promise<Record<string, string>> {
  const b = Buffer.from(await blob.arrayBuffer()), out: Record<string, string> = {};
  const count = b.readUInt16LE(b.length - 12);
  let at = b.readUInt32LE(b.length - 6);
  for (let i = 0; i < count; i++) {
    const n = b.readUInt16LE(at + 28), local = b.readUInt32LE(at + 42), name = b.toString("utf8", at + 46, at + 46 + n);
    const from = local + 30 + b.readUInt16LE(local + 26);
    out[name] = inflateRawSync(b.subarray(from, from + b.readUInt32LE(at + 20))).toString("utf8");
    expect(Buffer.byteLength(out[name]!)).toBe(b.readUInt32LE(at + 24));
    at += 46 + n;
  }
  return out;
}

describe("workbooks", () => {
  it("writes numbers, texts and dates", async () => {
    const files = await unzip(await writeXlsx([{ name: "a/b", rows: [["Name", "x"], ["<&>\u0001_x0041_", -1.5e-7], [null, { date: Date.UTC(2026, 11, 24, 12) }], [NaN, ""]] }]));
    const xml = files["xl/worksheets/sheet1.xml"]!;
    expect(files["xl/workbook.xml"]).toContain('name="a_b"');
    expect(xml).toContain("&lt;&amp;&gt;_x0001__x005F_x0041_");
    expect(xml).toContain('<c r="B2"><v>-1.5e-7</v></c>');
    expect(xml).toContain('<c r="B3" s="2"><v>46380.5</v></c>');
    expect(xml).toContain('<row r="4"><c r="A4" t="inlineStr"><is><t>NaN</t></is></c></row>');
  });
  it("streams long tables", async () => {
    function* rows(): Generator<XlsxCell[]> { for (let i = 0; i < 100_000; i++) yield [i, i / 7]; }
    const xml = (await unzip(await writeXlsx([{ name: "long", rows: rows() }])))["xl/worksheets/sheet1.xml"]!;
    expect(xml.match(/<row /g)!.length).toBe(100_000);
    expect(xml).toContain('<c r="A100000"><v>99999</v></c>');
  });
  it("fails on a table that does not fit", async () => {
    await expect(writeXlsx([{ name: "x", rows: [new Array(16_385).fill(1)] }])).rejects.toThrow(RangeError);
  });
  it("gives each sheet a name Excel takes", () => {
    expect(sheetNames(["", "a", "A", "x".repeat(40), "x".repeat(40), "b:c?"])).toEqual(["Sheet1", "a", "A 2", "x".repeat(31), `${"x".repeat(29)} 2`, "b_c_"]);
  });
});
