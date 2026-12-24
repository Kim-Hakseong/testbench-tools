import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { columnLetters, ODF_TEMPLATES, OdfError, OdfPackage, sheetPage, TextDocument, Workbook, type CellValue, type RenderOptions } from "./odf";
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
const MARKED: RenderOptions = { layout: "page", changes: "marked" };
const render = (body: string, auto = "", styles = GERMAN, o: RenderOptions = { layout: "page", changes: "accepted" }, kind: "text" | "presentation" = "text") => {
  const pack = new OdfPackage(flat(kind, body, auto, styles));
  const r = new TextDocument(pack).render(o);
  return { ...r, notes: pack.notes, body: r.html.split("</head><body>")[1]! };
};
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
  it("prints a sheet, and only the beginning of an endless one", () => {
    const p = sheetPage(w, s);
    expect(p.rows).toBe(6);
    expect(p.html).toContain('<td class="s0" colspan="2">a &quot;b&quot;\nc;d</td>');
    const long = book(table(row(`<table:table-cell office:value-type="string" table:number-columns-repeated="16384"><text:p>${"long text ".repeat(1000)}</text:p></table:table-cell>`, ' table:number-rows-repeated="1000"')));
    const q = sheetPage(long, long.sheets[0]!);
    expect(q.html.length).toBeLessThan(25_000_000);
    expect(q.rows).toBeLessThan(1000);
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

describe("text documents", () => {
  it("keeps spaces, tabs and empty lines", () => {
    expect(render('<text:p>  Ein   <text:span>Wort</text:span> \n<text:s text:c="3"/>drei<text:tab/>Tab<text:line-break/>neu</text:p><text:p/><text:p>Ende</text:p>').text).toBe("Ein Wort    drei\tTab\nneu\n\nEnde\n");
  });
  it("numbers lists and headings", () => {
    const auto = '<text:list-style style:name="L"><text:list-level-style-number text:level="1" style:num-suffix="." style:num-format="1"/><text:list-level-style-number text:level="2" style:num-suffix=")" style:num-format="a" text:display-levels="2"/></text:list-style>';
    const outline = '<text:outline-style style:name="Outline"><text:outline-level-style text:level="1" style:num-format="I" style:num-suffix="."/></text:outline-style>';
    const r = render('<text:p><text:a xlink:href="#I.Kopf|outline">Kopf 1</text:a></text:p><text:h text:outline-level="1">Kopf</text:h><text:list xml:id="a" text:style-name="L"><text:list-item><text:p>eins</text:p><text:list><text:list-item><text:p>unter</text:p></text:list-item></text:list></text:list-item><text:list-item><text:p>zwei</text:p><text:p>weiter</text:p></text:list-item></text:list><text:p>Text</text:p><text:list text:continue-list="a" text:style-name="L"><text:list-item><text:p>drei</text:p></text:list-item></text:list><text:h text:outline-level="1">Zwei</text:h>', auto, GERMAN + outline);
    expect(r.text).toBe("Kopf 1\nI. Kopf\n1. eins\n1.a) unter\n2. zwei\nweiter\nText\n3. drei\nII. Zwei\n");
    expect(r.headings.map((h) => h.title)).toEqual(["I. Kopf", "II. Zwei"]);
    expect(r.body).toContain('href="#o-IKopf"');
    expect(r.body).toContain('id="o-IKopf"');
  });
  it("marks tracked changes, or shows the text as if they were accepted", () => {
    const body = '<text:tracked-changes><text:changed-region text:id="i"><text:insertion><office:change-info><dc:creator>Eva</dc:creator><dc:date>2026-01-02T03:04:05</dc:date></office:change-info></text:insertion></text:changed-region><text:changed-region text:id="d"><text:deletion><office:change-info><dc:creator>Eva</dc:creator></office:change-info><text:p>weg</text:p></text:deletion></text:changed-region></text:tracked-changes><text:p>Das <text:change text:change-id="d"/><text:change-start text:change-id="i"/>neue<text:change-end text:change-id="i"/> Wort</text:p>';
    const marked = render(body, "", GERMAN, MARKED);
    expect(marked.body).toContain('<ins title="Eva, 2026-01-02T03:04:05">neue</ins>');
    expect(marked.body).toContain("weg</del>");
    expect(marked.changes).toBe(2);
    const r = render(body);
    expect(r.text).toBe("Das neue Wort\n");
    expect(r.body).not.toMatch(/<ins|weg/);
  });
  it("says what it leaves out", () => {
    const r = render('<text:section text:display="none"><text:p>geheim</text:p></text:section><text:section text:display="none"><text:p/></text:section><text:p><draw:frame svg:width="2cm" svg:height="2cm"><draw:image xlink:href="https://example.com/a.png"/></draw:frame><draw:frame><draw:image xlink:href="Pictures/a.emf"/></draw:frame></text:p>');
    expect(r.notes.map((n) => [n.code, n.params.n])).toEqual([["pictures", 1], ["hidden", 1], ["linked", 1]]);
    expect(r.html).not.toMatch(/src="http|geheim/);
  });
  it("lets nothing of a file run", () => {
    const evil = "red}&lt;/style&gt;&lt;script&gt;";
    const r = render(`<text:p><text:a xlink:href="javascript:alert(1)">x</text:a><text:a xlink:href=" javascript:alert(1)">x</text:a><text:a xlink:href="https://a.b/&quot;&gt;&lt;script&gt;">y</text:a>&lt;script&gt;alert(1)&lt;/script&gt;</text:p><text:p text:style-name="P">z<text:bookmark text:name="&quot; onclick=&quot;alert(1)"/></text:p><text:p><draw:path draw:style-name="G" svg:width="1cm" svg:height="1cm" svg:viewBox="0 0 1 1&quot; onload=&quot;alert(1)" svg:d="M0 0&quot;&gt;&lt;script&gt;"/></text:p>`,
      `<style:style style:name="P" style:family="paragraph"><style:paragraph-properties fo:text-align="${evil}" fo:margin-left="1cm;${evil}" fo:border="1pt solid url(https://a.b/)" __proto__="x"/><style:text-properties fo:color="${evil}" fo:font-size="1pt;${evil}" fo:font-family="a'${evil}" fo:letter-spacing="${evil}" style:text-position="${evil} ${evil}"/></style:style><style:style style:name="G" style:family="graphic"><style:graphic-properties draw:fill="solid" draw:fill-color="${evil}" svg:stroke-color="${evil}"/></style:style>`);
    expect(r.html.toLowerCase()).not.toMatch(/<script|javascript:|url\(http|<[^>]* on[a-z]+=/);
    expect(r.html.split("</style>").length).toBe(2);
    expect(r.html).toContain("default-src 'none'");
    expect(({} as Record<string, unknown>)["fo:color"]).toBeUndefined();
  });
  it("shows notes, tables and very deep nesting", () => {
    const r = render(`<text:p>A<text:note><text:note-citation>1</text:note-citation><text:note-body><text:p>Fuß</text:p></text:note-body></text:note></text:p><table:table><table:table-column table:number-columns-repeated="2"/><table:table-row><table:table-cell table:number-columns-spanned="2"><text:p>breit</text:p></table:table-cell><table:covered-table-cell/></table:table-row></table:table>${"<text:section>".repeat(5000)}<text:p>tief</text:p>`);
    expect(r.body).toContain('colspan="2"');
    expect(r.body).toContain("Fuß");
  });
  it("stops tables that repeat themselves inside each other", () => {
    let t = "<text:p>x</text:p>";
    for (let i = 0; i < 8; i++) t = `<table:table><table:table-row table:number-rows-repeated="1000"><table:table-cell table:number-columns-repeated="200">${t}</table:table-cell></table:table-row></table:table>`;
    const r = render(t);
    expect(r.html.length).toBeLessThan(80_000_000);
    expect(r.notes.map((n) => n.code)).toEqual(["too-much"]);
  });
  it("does not define entities", () => {
    const s = new TextDecoder().decode(flat("text", "<text:p>&bomb; &amp; &#x41;</text:p>")).replace("<office:document ", '<!DOCTYPE x [<!ENTITY bomb SYSTEM "file:///etc/passwd">]><office:document ');
    expect(new TextDocument(new OdfPackage(bytes(s))).render(MARKED).text).toBe("&bomb; & A\n");
  });
});

describe("slides", () => {
  it("shows shapes, text and the notes of the speaker", () => {
    const r = render('<draw:page><draw:frame svg:x="1cm" svg:y="1cm" svg:width="5cm" svg:height="2cm"><draw:text-box><text:p>Titel</text:p></draw:text-box></draw:frame><draw:custom-shape svg:width="1cm" svg:height="1cm"><text:p>Kasten</text:p></draw:custom-shape><presentation:notes><draw:frame><draw:text-box><text:p>nicht vergessen</text:p></draw:text-box></draw:frame></presentation:notes></draw:page><draw:page/>', "", GERMAN, MARKED, "presentation");
    expect(r.slides).toBe(2);
    expect(r.text).toBe("Titel\nKasten\nnicht vergessen\n\n\n");
    expect(r.body).toContain('left:28.35pt;top:28.35pt;width:141.73pt;height:56.69pt;');
  });
});

it("has every text that needs a translation in one list", () => expect(new Set(ODF_TEMPLATES).size).toBe(ODF_TEMPLATES.length));
