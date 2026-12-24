import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { columnLetters, OdfError, OdfPackage, Workbook, type CellValue } from "./odf";
import { civilDate, civilDays, durationOf, fixed, general, isoWeek, serialOf } from "./odfnumber";
import { crc32 } from "./odfzip";

const SPACES = ["office", "style", "text", "table", "meta", "script", "chart", "form", "manifest", "presentation"].map((n) => `xmlns:${n}="urn:oasis:names:tc:opendocument:xmlns:${n}:1.0"`).join(" ")
  + ' xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:dc="http://purl.org/dc/elements/1.1/"';
const GERMAN = ["table-cell", "paragraph"].map((f) => `<style:default-style style:family="${f}"><style:text-properties fo:language="de" fo:country="DE"/></style:default-style>`).join("");
const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);

function flat(kind: "text" | "spreadsheet" | "presentation", body: string, auto = "", styles = GERMAN): Uint8Array {
  return bytes(`<?xml version="1.0"?><office:document ${SPACES} office:mimetype="application/vnd.oasis.opendocument.${kind}"><office:styles>${styles}</office:styles><office:automatic-styles>${auto}</office:automatic-styles><office:body><office:${kind}>${body}</office:${kind}></office:body></office:document>`);
}
const book = (body: string, auto = "", styles = GERMAN) => new Workbook(new OdfPackage(flat("spreadsheet", body, auto, styles)));
const table = (rows: string) => `<table:table table:name="a">${rows}</table:table>`;
const row = (cells: string, attributes = "") => `<table:table-row${attributes}>${cells}</table:table-row>`;
const code = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    return e instanceof OdfError ? e.code : String(e);
  }
  return "opened";
};

function zip(files: [string, string | Uint8Array][], packed = false): Uint8Array {
  const out: number[] = [], directory: number[] = [];
  const put = (to: number[], ...fields: [number, number][]) => { for (const [v, n] of fields) for (let k = 0; k < n; k++) to.push(Math.floor(v / 256 ** k) & 255); };
  for (const [name, s] of files) {
    const d = typeof s === "string" ? bytes(s) : s, z = packed ? new Uint8Array(deflateRawSync(d)) : d, n = bytes(name), at = out.length;
    const common = (to: number[]) => put(to, [20, 2], [0, 2], [packed ? 8 : 0, 2], [0, 2], [0x21, 2], [crc32(d), 4], [z.length, 4], [d.length, 4], [n.length, 2], [0, 2]);
    put(out, [0x04034b50, 4]);
    common(out);
    out.push(...n, ...z);
    put(directory, [0x02014b50, 4], [20, 2]);
    common(directory);
    put(directory, [0, 10], [at, 4]);
    directory.push(...n);
  }
  const at = out.length;
  put(directory, [0x06054b50, 4], [0, 4], [files.length, 2], [files.length, 2], [directory.length, 4], [at, 4], [0, 2]);
  return Uint8Array.from([...out, ...directory]);
}

const MONEY = '<number:currency-style style:name="N"><number:number number:decimal-places="2" number:min-integer-digits="1" number:grouping="true"/><number:text> </number:text><number:currency-symbol>€</number:currency-symbol></number:currency-style><number:date-style style:name="D"><number:day number:style="long"/><number:text>.</number:text><number:month number:style="long"/><number:text>.</number:text><number:year number:style="long"/></number:date-style><style:style style:name="m" style:family="table-cell" style:data-style-name="N"/><style:style style:name="d" style:family="table-cell" style:data-style-name="D"/>';
const number = (v: number, t: string) => `<table:table-cell office:value-type="float" office:value="${v}"><text:p>${t}</text:p></table:table-cell>`;

describe("numbers and dates", () => {
  it("rounds as a spreadsheet does", () => {
    expect([fixed(1.005, 2), fixed(-0.004, 2), fixed(999.995, 2), fixed(0.5, 0), fixed(1e22, 0), fixed(0.05, 0), fixed(0.0004, 2)]).toEqual(["1.01", "0.00", "1000.00", "1", "1" + "0".repeat(22), "0", "0.00"]);
    expect([general(0.1 + 0.2), general(1e20), general(-1234.5), general(100)]).toEqual(["0.3", "1E+20", "-1234.5", "100"]);
  });
  it("knows the calendar", () => {
    for (let d = -800_000; d < 800_000; d += 377) expect(civilDays(...civilDate(d))).toBe(d);
    expect([serialOf("1899-12-30"), serialOf("2026-12-24"), serialOf("2026-02-31T24"), durationOf("PT13H30M"), durationOf("-PT1H")]).toEqual([0, 46380, 46085, 0.5625, -1 / 24]);
    expect([isoWeek(civilDays(2026, 12, 31)), isoWeek(civilDays(2027, 1, 4))]).toEqual([53, 1]);
  });
  it("writes values without a stored text in the format of the cell", () => {
    const w = book(table(row('<table:table-cell table:style-name="m" office:value-type="currency" office:value="-1234.5"/><table:table-cell table:style-name="d" office:value-type="date" office:date-value="2026-02-03"/><table:table-cell office:value-type="boolean" office:boolean-value="true"/>')), MONEY);
    expect([0, 1, 2].map((c) => w.value(w.sheets[0]!, 0, c).text)).toEqual(["-1.234,50 €", "03.02.2026", "WAHR"]);
  });
});

describe("sheets", () => {
  const w = book(table(
    row(`${number(1, "1")}<table:table-cell table:number-columns-repeated="3"/>${number(5, "5")}`)
    + row('<table:table-cell table:style-name="m" table:number-columns-repeated="5"/>', ' table:number-rows-repeated="4"')
    + row('<table:table-cell table:style-name="m" office:value-type="currency" office:value="1234.567"><text:p>1.234,57 €</text:p></table:table-cell><table:table-cell table:number-columns-spanned="2" office:value-type="string"><text:p>a "b"</text:p><text:p>c;d</text:p></table:table-cell><table:covered-table-cell/><table:table-cell table:style-name="d" office:value-type="date" office:date-value="2026-02-03"><text:p>03.02.2026</text:p></table:table-cell>'),
  ), MONEY);
  const s = w.sheets[0]!;
  it("finds cells behind repeated ones", () => {
    expect([s.rowCount, s.columnCount, w.value(s, 0, 4).number, w.value(s, 3, 2).kind, w.value(s, 5, 1).text, w.value(s, 99, 99).kind]).toEqual([6, 5, 5, "empty", 'a "b"\nc;d', "empty"]);
    expect(s.merges).toEqual([{ row: 5, column: 1, rows: 1, columns: 2 }]);
  });
  it("writes CSV as shown and as stored", () => {
    const csv = (separator: string, exact: boolean) => w.csv(s, { separator, exact }, (x) => x).parts.join("");
    expect(csv(";", false)).toBe('1;;;;5\r\n\r\n\r\n\r\n\r\n1.234,57 €;"a ""b""\nc;d";;03.02.2026\r\n');
    expect(csv(",", true)).toBe('1,,,,5\r\n\r\n\r\n\r\n\r\n1234.567,"a ""b""\nc;d",,2026-02-03\r\n');
  });
  it("copies a part, and shows a merged cell that begins outside the window", () => {
    expect(w.copy(s, 5, 7, 0, 5).text).toBe('1.234,57 €\t"a ""b""\nc;d"\t\t03.02.2026\t');
    expect(w.window(s, 5, 6, 2, 3).map((c) => [c.column, c.value.columnSpan])).toEqual([[1, 2]]);
  });
  it("never shows 0 for a result that the file does not hold", () => {
    const t = book(table(row('<table:table-cell table:formula="of:=SUM([.A1:.B2];[$\'My sheet\'.C3])" office:value-type="float"/><table:table-cell office:value-type="float" office:string-value="OK" table:formula="of:=1"/>')));
    expect([0, 1].map((c) => t.value(t.sheets[0]!, 0, c).text)).toEqual(["=SUM(A1:B2;'My sheet'.C3)", "OK"]);
  });
  it("keeps comments and links apart from the text", () => {
    const t = book(table(row('<table:table-cell office:value-type="string"><office:annotation><dc:creator>Eva</dc:creator><text:p>bitte prüfen</text:p></office:annotation><text:p>x <text:a xlink:href="https://example.com/">y</text:a></text:p></table:table-cell>')));
    const v: CellValue = t.value(t.sheets[0]!, 0, 0);
    expect([v.text, v.comment, v.link]).toEqual(["x y", "bitte prüfen", "https://example.com/"]);
  });
  it("is not impressed by billions of rows", () => {
    const t = book(table(row('<table:table-cell table:number-columns-repeated="16384"/>', ' table:number-rows-repeated="1048576"') + row('<table:table-cell table:number-columns-repeated="99999999999" table:style-name="m"/>', ' table:number-rows-repeated="99999999999"')));
    expect([t.sheets[0]!.rowCount, t.csv(t.sheets[0]!, { separator: ",", exact: false }, (x) => x).parts.join("")]).toEqual([0, "\r\n"]);
    const full = book(table(row('<table:table-cell office:value-type="string" table:number-columns-repeated="16384"><text:p>x</text:p></table:table-cell>', ' table:number-rows-repeated="16777216"')));
    expect(full.csv(full.sheets[0]!, { separator: ",", exact: false }, (x) => x.length).complete).toBe(false);
  });
  it("names columns", () => expect([0, 25, 26, 701, 702].map(columnLetters)).toEqual(["A", "Z", "AA", "ZZ", "AAA"]));
});

describe("packages", () => {
  const content = `<?xml version="1.0"?><office:document-content ${SPACES}><office:body><office:spreadsheet>${table(row(number(7, "7")))}</office:spreadsheet></office:body></office:document-content>`;
  const parts: [string, string][] = [["mimetype", "application/vnd.oasis.opendocument.spreadsheet"], ["content.xml", content], ["Pictures/a.bin", "x".repeat(50)]];
  const seven = (b: Uint8Array) => { const p = new OdfPackage(b), t = new Workbook(p); return [t.value(t.sheets[0]!, 0, 0).text, p.notes.map((n) => n.code).join()]; };
  it("reads stored and packed parts", () => expect([seven(zip(parts)), seven(zip(parts, true))]).toEqual([["7", ""], ["7", ""]]));
  it("reads an archive without its directory and says so", () => {
    const z = zip(parts);
    expect(seven(z.subarray(0, z.length - 170))).toEqual(["7", "cut-short"]);
  });
  it("says when a part fails its checksum", () => {
    const z = zip(parts), at = Buffer.from(z).indexOf("<text:p>7");
    z[at + 8] = 56;
    expect(seven(z)).toEqual(["8", "part-damaged"]);
  });
  it("tells other files apart", () => {
    for (const s of ["", "PK", "%PDF-1.7 long enough to be something else", "<html>no</html>"]) expect(code(() => new OdfPackage(bytes(s)))).toBe("not-odf");
    expect(code(() => new OdfPackage(zip([["word/document.xml", "<w/>"]])))).toBe("new-office");
    expect(code(() => new OdfPackage(Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)))).toBe("old-office");
  });
  it("reads other prefixes and UTF-16", () => {
    const x = `<?xml version="1.0"?><o:document xmlns:o="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:t="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:text:1.0" o:mimetype="application/vnd.oasis.opendocument.spreadsheet"><o:body><o:spreadsheet><t:table t:name="ä"><t:table-row><t:table-cell o:value-type="string"><p>eins</p></t:table-cell></t:table-row></t:table></o:spreadsheet></o:body></o:document>`;
    for (const b of [bytes(x), Uint8Array.from([0xff, 0xfe, ...new Uint8Array(Uint16Array.from(x, (c) => c.charCodeAt(0)).buffer)])]) {
      const t = new Workbook(new OdfPackage(b));
      expect([t.sheets[0]!.name, t.value(t.sheets[0]!, 0, 0).text]).toEqual(["ä", "eins"]);
    }
  });
});
