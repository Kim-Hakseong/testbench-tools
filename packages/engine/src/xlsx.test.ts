import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gageRr } from "./msa";
import { findLayout, readTests } from "./msainput";
import { crc32 } from "./odfzip";
import { cellPosition, readXlsx } from "./xlsx";

const text = new TextEncoder();

/** An archive without compression. */
function pack(files: Record<string, string>): Uint8Array {
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let at = 0;
  for (const [name, content] of Object.entries(files)) {
    const n = text.encode(name);
    const b = text.encode(content);
    const common = (v: DataView, o: number) => { v.setUint32(o, crc32(b), true); v.setUint32(o + 4, b.length, true); v.setUint32(o + 8, b.length, true); v.setUint16(o + 12, n.length, true); };
    const head = new Uint8Array(30 + n.length);
    const h = new DataView(head.buffer);
    h.setUint32(0, 0x04034b50, true);
    common(h, 14);
    head.set(n, 30);
    const entry = new Uint8Array(46 + n.length);
    const e = new DataView(entry.buffer);
    e.setUint32(0, 0x02014b50, true);
    common(e, 16);
    e.setUint32(42, at, true);
    entry.set(n, 46);
    directory.push(entry);
    parts.push(head, b);
    at += head.length + b.length;
  }
  const size = directory.reduce((s, d) => s + d.length, 0);
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, directory.length, true);
  v.setUint16(10, directory.length, true);
  v.setUint32(12, size, true);
  v.setUint32(16, at, true);
  const all = [...parts, ...directory, end];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}

const book = (sheet: string, extra: Record<string, string> = {}): Uint8Array => pack({
  "xl/workbook.xml": '<workbook xmlns:r="r"><sheets><sheet name="A &amp; B" sheetId="1" r:id="rId7"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId7" Target="worksheets/odd name.xml"/></Relationships>',
  "xl/worksheets/odd name.xml": sheet, ...extra,
});

describe("xlsx", () => {
  it("texts, numbers, gaps, booleans and errors", () => {
    const [s] = readXlsx(book('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>in</t><r><t>line</t></r></is></c></row><row r="3"><c r="B3"><v>1.5E-3</v></c><c r="C3" t="b"><v>1</v></c><c r="D3" t="e"><v>#N/A</v></c><c r="E3" t="str"><f>A1</f><v>x</v></c><c r="F3"/></row></sheetData></worksheet>',
      { "xl/sharedStrings.xml": "<sst><si><r><t>Pa</t></r><r><t>rt &lt;1&gt;</t></r><rPh><t>no</t></rPh></si></sst>" }));
    expect(s).toEqual({ name: "A & B", hidden: false, cut: false, rows: [["Part <1>", null, "inline"], [], [null, 0.0015, "TRUE", "#N/A", "x"]] });
  });
  it("prefixed elements and cells without an address", () => {
    const [s] = readXlsx(book("<x:worksheet><x:sheetData><x:row><x:c><x:v>1</x:v></x:c><x:c><x:v>2</x:v></x:c></x:row><x:row><x:c><x:v>3</x:v></x:c></x:row></x:sheetData></x:worksheet>"));
    expect(s!.rows).toEqual([[1, 2], [3]]);
  });
  it("addresses", () => {
    expect(cellPosition("AB12")).toEqual([27, 11]);
    expect(cellPosition("12")).toBeNull();
  });
  it("says what the file is when it is no workbook", () => {
    const code = (b: Uint8Array) => { try { readXlsx(b); return "read"; } catch (e) { return (e as { code: string }).code; } };
    expect(code(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]))).toBe("encrypted-or-xls");
    expect(code(text.encode("a,b,c"))).toBe("not-xlsx");
    expect(code(pack({ mimetype: "application/vnd.oasis.opendocument.spreadsheet" }))).toBe("ods");
    expect(code(pack({ "word/document.xml": "<w/>" }))).toBe("not-xlsx");
    expect(code(new Uint8Array(0))).toBe("not-xlsx");
  });
  it("never throws anything else on damaged files", () => {
    const good = new Uint8Array(readFileSync(new URL("../../../apps/web/public/samples/gage-rr-workbook-example.xlsx", import.meta.url)));
    let seed = 1;
    const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    for (let i = 0; i < 12; i++) {
      const b = i % 3 === 0 ? good.slice(0, random(good.length)) : good.slice();
      for (let k = 0; k < 40; k++) if (b.length > 0) b[random(b.length)] = random(256);
      try { readXlsx(b); } catch (e) { expect((e as Error).name === "Error" && "code" in (e as object), String(e)).toBe(true); }
    }
  }, 60_000);
  it("a sheet with a damaged part is refused, not read in part", () => {
    const b = book("<worksheet><sheetData><row><c><v>1</v></c><c><v>2</v></c></row></sheetData></worksheet>");
    const at = new TextDecoder("latin1").decode(b).indexOf("<v>2</v>");
    b[at + 3] = 57;
    expect(() => readXlsx(b)).toThrow("damaged");
  });
  it("our own example workbook gives the same verdicts as its Summary sheet", () => {
    const sheets = readXlsx(new Uint8Array(readFileSync(new URL("../../../apps/web/public/samples/gage-rr-workbook-example.xlsx", import.meta.url))));
    const data = sheets.find((s) => s.name === "Data")!.rows;
    const summary = sheets.find((s) => s.name === "Summary")!.rows;
    const { tests } = readTests(data, findLayout(data));
    const results = tests.filter((t) => t.value.length > 0).map((t) => gageRr(t));
    expect(results).toHaveLength(24);
    expect(["ok", "marginal", "bad"].map((v) => results.filter((r) => r.verdict === v).length)).toEqual(summary[8]!.slice(2, 5));
    const worst = [...results].sort((a, b) => b.used! - a.used!).slice(0, 10);
    worst.forEach((r, i) => {
      expect(r.test.name).toBe(summary[13 + i]![2]);
      expect(r.used!).toBeCloseTo(summary[13 + i]![4] as number, 9);
    });
  });
});
