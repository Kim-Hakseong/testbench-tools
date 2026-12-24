import { readFileSync } from "node:fs";
import { deflateRawSync, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { openPub, PUB_TEMPLATES, PubError, renderPub, type PubDocument, type PubItem, type PubMeasurer, type PubRendering } from "./pub";
import { chooseFont, safeName, symbolOf } from "./pubfonts";
import { listNumber } from "./publayout";
import { drawMetafile } from "./pubmeta";
import { inflate } from "./pubstream";
import { tiffToBmp } from "./pubtiff";
import { flag, long, wmf, writePub, type WritePara, type WritePub, type WriteShape } from "./testutil/pub-writer";
import { samplePub } from "./testutil/pub-sample";

/** Files of Apache POI, see vectors/pub/NOTICE.txt. */
const load = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../vectors/pub/${name}`, import.meta.url)));
/** Every letter is half as wide as it is high. */
const plain: PubMeasurer = {
  width: (t) => t.length * 0.5,
  height: () => ({ ascent: 0.9, descent: 0.21 }),
  ink: (t) => ({ left: 0, right: t.length * 0.5, ascent: 0.7, descent: 0.2 }),
  has: (f) => f === "Arial" || f === "Times New Roman",
};
const draw = (d: Uint8Array): PubRendering => renderPub(openPub(d), plain);
const of = <K extends PubItem["kind"]>(d: PubDocument, kind: K, page = 0) => d.pages[page]!.items.filter((x): x is Extract<PubItem, { kind: K }> => x.kind === kind);
const para = (text: string, more: Partial<WritePara> = {}, run = {}): WritePara => ({ runs: [{ text, ...run }], ...more });
const file = (shapes: WriteShape[], texts: WritePub["texts"] = [], more: Partial<WritePub> = {}): Uint8Array =>
  writePub({ width: 8.5, height: 11, pages: [shapes], fonts: ["Arial"], colors: [0, 0x0000ff], pictures: [], texts: texts.length ? texts : [{ id: 1, paragraphs: [para("x")] }], ...more });

interface Placed { x: number; y: number; text: string; size: number; page: number }
/** Texts of the pages with their places in inches. */
function placed(r: PubRendering): Placed[] {
  const out: Placed[] = [];
  r.pages.forEach((p, page) => {
    for (const g of p.svg.matchAll(/<g transform="translate\(([-\d.]+) ([-\d.]+)\) scale\(\.01\)">(.*?)<\/g>/g)) {
      for (const t of g[3]!.matchAll(/<text (?:x="([-\d.]+)" y="([-\d.]+)"|transform="translate\(([-\d.]+) ([-\d.]+)\)[^"]*")[^>]*?font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/g)) {
        out.push({ x: Number(g[1]) + Number(t[1] ?? t[3]) / 100, y: Number(g[2]) + Number(t[2] ?? t[4]) / 100, size: (Number(t[5]) * 72) / 100, text: t[6]!, page });
      }
    }
  });
  return out;
}
const code = (d: Uint8Array): string => { try { openPub(d); return "opened"; } catch (e) { if (e instanceof PubError) return e.code; throw e; } };

describe("files of Publisher", () => {
  it("reads one made by Publisher 2007", () => {
    const d = openPub(load("Sample.pub"));
    expect([d.format, d.pages.length, +d.width.toFixed(2), +d.height.toFixed(2)]).toEqual(["2002", 2, 8.27, 11.69]);
    const r = renderPub(d, plain);
    expect(r.pages[0]!.text).toBe("This is some text on the first page\nIt’s in times new roman, font size 10, all normal\n\nThis is in bold and italic\nIt’s Arial, 20 point font\nIt’s in the second textbox on the first page");
    expect(r.pages[1]!.text).toContain("Table on page 2\tTop right\nP2 table left\tP2 table right\nBottom Left\tBottom Right");
    const bold = d.stories.get(of(d, "text")[1]!.story)![0]!.runs[0]!;
    expect(bold).toMatchObject({ bold: true, italic: true, size: 20, font: "Arial" });
  });
  it("reads Publisher 98 and 2000", () => {
    for (const name of ["Sample98.pub", "Sample2000.pub"]) {
      const d = openPub(load(name));
      expect([d.format, d.pages.length]).toEqual(["2000", 2]);
      expect(renderPub(d, plain).pages[0]!.text).toContain("This is some text on the first page");
      expect(d.notes.map((n) => n.code)).toContain("old-format");
    }
  });
  it("gives links as plain, coloured text", () => {
    const d = openPub(load("LinkAt10And20And30And40.pub"));
    expect(d.stories.get(of(d, "text")[0]!.story)![0]!.runs.filter((r) => r.underline === "single").length).toBeGreaterThan(1);
  });
});

describe("the sample", () => {
  const published = new Uint8Array(readFileSync(new URL("../../../apps/web/public/samples/sample-flyer.pub", import.meta.url)));
  const d = openPub(published);
  const r = renderPub(d, plain);
  it("is what its source makes", () => expect(Buffer.compare(published, samplePub())).toBe(0));
  it("has two pages and nothing to complain about", () => {
    expect([d.pages.length, d.width, d.height, r.notes.map((n) => n.code), r.missingFonts]).toEqual([2, 8.5, 11, [], []]);
    expect(r.pictures.map((p) => [p.name, p.mime])).toEqual([["picture-1.svg", "image/svg+xml"]]);
  });
  it("leads one story through two frames, once", () => {
    const words = placed(r).filter((p) => p.page === 0 && p.y > 2.7 && p.y < 5.2);
    const left = words.filter((p) => p.x < 4.3), right = words.filter((p) => p.x > 4.3);
    expect(left.length).toBeGreaterThan(5);
    expect(right.length).toBeGreaterThan(2);
    expect(words.filter((p) => p.text.startsWith("The Maple"))).toHaveLength(1);
    expect(r.text.match(/Maple Street Spring Fair/g)).toHaveLength(1);
  });
  it("keeps text beside the picture", () => {
    for (const p of placed(r)) if (p.page === 0 && p.y > 3.6 && p.y < 4.8 && p.x < 4) expect(p.x).toBeGreaterThan(2.25);
  });
  it("reads tables, bullets and the page number", () => {
    expect(r.pages[0]!.text).toContain("Stall\tOpens\tPrice\nFace painting\t10 am\t$3");
    expect(placed(r).filter((p) => p.text === "•")).toHaveLength(4);
    expect(placed(r).filter((p) => p.page === 1).at(-1)!.text).toBe("2");
  });
});

describe("text", () => {
  const frame: WriteShape = { x: 1, y: 1, w: 4, h: 3, text: 1 };
  const lines = (paragraphs: WritePara[], shape: Partial<WriteShape> = {}, more: Partial<WritePub> = {}) => placed(draw(file([{ ...frame, ...shape }], [{ id: 1, paragraphs }], more)));
  it("spaces its lines as Publisher does: factor times the height of the named font", () => {
    const y = lines([para("a\vb", { spacing: 1.19 }, { size: 20 })]).map((p) => p.y);
    expect(y[1]! - y[0]!).toBeCloseTo((20 / 72) * 1.149 * 1.19, 3);
    expect(y[0]!).toBeCloseTo(1.04 + (20 / 72) * 0.905, 3); // the extra space is below the letters
  });
  it("gives paragraphs without a style the first one", () => {
    const y = (normal: Uint8Array[]) => lines([para("a"), para("b")], {}, { normal }).map((p) => p.y);
    const [a, b] = [y([]), y([long(0x13, 91440)])];
    expect(b[1]! - b[0]! - (a[1]! - a[0]!)).toBeCloseTo(0.1, 3);
  });
  it("switches bold on and off", () => {
    expect(openPub(file([frame], [{ id: 1, paragraphs: [{ runs: [{ text: "a", bold: true }, { text: "b" }] }] }])).stories.get(1)![0]!.runs.map((r) => r.bold)).toEqual([true, false]);
    expect(flag(2, false)).toEqual(Uint8Array.of(2, 8));
  });
  it("aligns", () => {
    const [l, c, r] = [0, 2, 1].map((align) => lines([para("1234", { align }, { size: 36 })])[0]!.x);
    expect([l, c, r].map((v) => +v!.toFixed(2))).toEqual([1.04, 2.5, 3.96]);
  });
  it("stops at tabs", () => expect(lines([para("a\tb\tc", { tabs: [1.25] })]).map((p) => +p.x.toFixed(2))).toEqual([1.04, 2.29, 2.54]));
  it("keeps runs of blanks", () => expect(draw(file([frame], [{ id: 1, paragraphs: [para("a     b")] }])).pages[0]!.svg).toMatch(/white-space:pre[^>]*>a {5}b</));
  it("cuts a word only when it is far too long", () => {
    expect(lines([para("x".repeat(66), {}, { size: 10 })], { w: 4.6 }).map((p) => p.text)).toHaveLength(1);
    expect(lines([para("x".repeat(200), {}, { size: 10 })]).map((p) => p.text).join("")).toBe("x".repeat(200));
  });
  it("centres in the height of the frame", () => expect(lines([para("a", {}, { size: 10 })], { valign: 1 })[0]!.y).toBeCloseTo(2.5 + (10 / 72) * (0.905 - 1.149 / 2), 2));
  it("runs down the page", () => expect(draw(file([{ ...frame, properties: [[0x88, 1]] }], [{ id: 1, paragraphs: [para("down")] }])).pages[0]!.svg).toMatch(/translate\(4\.96 1\.04\) rotate\(90\)/));
  it("makes a long text a little smaller, and says when even that is not enough", () => {
    const size = (n: number) => { const r = draw(file([frame], [{ id: 1, paragraphs: [para("word ".repeat(n), {}, { size: 12 })] }])); return [+placed(r)[0]!.size.toFixed(3), r.notes.map((x) => x.code)]; };
    expect(size(100)).toEqual([12, []]);
    const [smaller, notes] = size(172);
    expect(smaller).toBeLessThan(12);
    expect(notes).toEqual([]);
    expect(size(600)).toEqual([12, ["text-over"]]);
  });
  it("does not let a picture push a title out of its frame", () => {
    const r = placed(draw(file([{ x: 1, y: 1, w: 5, h: 0.4, text: 1, wrap: [1] }, { x: 1.5, y: 0.5, w: 4, h: 3, fill: 0 }], [{ id: 1, paragraphs: [para("28th November", {}, { size: 18 })] }])));
    expect(r.map((p) => [p.text, +p.y.toFixed(2)])).toEqual([["28th November", 1.27]]);
  });
  it("counts", () => expect([listNumber(4, 0), listNumber(14, 1), listNumber(28, 4), listNumber(3, 0x16)]).toEqual(["4.", "XIV.", "ab.", "03."]));
  it("shows signs of Wingdings as signs", () => expect([symbolOf(0xf0fc, "Wingdings"), symbolOf(0x6c, "Wingdings"), symbolOf(0x61, "Arial"), symbolOf(0xf0b7, "Symbol")]).toEqual(["✓", "●", null, "•"]));
});

describe("drawing", () => {
  it("starts a gradient at the bottom", () => expect(draw(file([{ x: 1, y: 1, w: 2, h: 2, fill: 0x0000ff, fillTo: 0xff0000 }])).pages[0]!.svg).toMatch(/x1="0.5" y1="1" x2="0.5" y2="0"><stop offset="0" stop-color="#ff0000"/));
  it("turns shapes", () => {
    const s = of(openPub(file([{ x: 1, y: 1, w: 2, h: 1, fill: 0, rotation: 90 }])), "shape")[0]!;
    expect(s.box.map((v) => +v.toFixed(3))).toEqual([1, 1, 3, 2]); // the file gives the box as it stands on the page
  });
  it("draws the pointer of a speech bubble", () => {
    const b = of(openPub(file([{ x: 1, y: 1, w: 2, h: 1, type: 61, fill: 0xffffff, line: 0, properties: [[0x147, 1350], [0x148, 43200]] }])), "shape");
    expect(Math.max(...b.map((s) => s.box[3]))).toBeCloseTo(3, 2);
  });
  it("stretches WordArt to its box", () => {
    const m = /matrix\(([-\d. ]+)\)/.exec(draw(file([{ x: 1, y: 1, w: 3, h: 0.9, type: 136, fill: 0, wordart: { text: "ABC", font: "Arial" } }])).pages[0]!.svg)![1]!.split(" ").map(Number);
    expect(m).toEqual([2, 0, 0, 1, 1, 1.7]); // three letters of 0.5 on 3 inches; 0.7 above and 0.2 below the line on 0.9
  });
  it("draws WMF", () => {
    const r = drawMetafile(wmf(100, 50, [[0x0000ff, 0, 0, 100, 0, 100, 50]]), "x", () => "")!;
    expect(r).toEqual({ viewBox: [0, 0, 100, 50], body: '<path d="M0 0L100 0 100 50Z" fill="#ff0000" fill-rule="evenodd"/>', partial: false });
  });
  it("turns TIFF into BMP", () => {
    const e = (tag: number, type: number, v: number): number[] => [tag & 255, tag >> 8, type, 0, 1, 0, 0, 0, v & 255, v >> 8, 0, 0];
    const t = Uint8Array.from([0x49, 0x49, 42, 0, 10, 0, 0, 0, 0b10100000, 0b01000000, 7, 0, ...e(256, 3, 3), ...e(257, 3, 2), ...e(258, 3, 1), ...e(259, 3, 1), ...e(262, 3, 1), ...e(273, 4, 8), ...e(279, 4, 2), 0, 0, 0, 0]);
    const b = tiffToBmp(t)!;
    expect([b[0], b[18], b[22], b[28], [...b.subarray(54, 62)], b[62], b[66]]).toEqual([0x42, 3, 2, 1, [0, 0, 0, 0, 255, 255, 255, 0], 0b01000000, 0b10100000]);
  });
  it("unpacks what zlib packs", () => {
    for (const text of ["", "a", "abcabcabc".repeat(9000)]) for (const level of [0, 1, 9]) for (const pack of [deflateSync, deflateRawSync]) expect(Buffer.from(inflate(new Uint8Array(pack(text, { level })))).toString()).toBe(text);
    expect(inflate(new Uint8Array(deflateSync("x".repeat(1e6))), 5000).length).toBeLessThanOrEqual(5000);
  });
});

describe("fonts", () => {
  it("names what is missing, but not where a font of the same widths is there", () => {
    const have = (...names: string[]) => (f: string) => names.includes(f);
    expect(chooseFont("Franklin Gothic Book", have("Arial"))).toMatchObject({ missing: true, stretch: 0.963 });
    expect(chooseFont("Calibri", have("Carlito"))).toMatchObject({ missing: false, stretch: 1 });
    expect(chooseFont("Monotype Corsiva", have()).css).toContain("cursive");
  });
  it("lets no name break out", () => expect(safeName('x";}<script>@')).toBe("xscript"));
});

describe("files that are damaged or made to harm", () => {
  const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
  it("says what it is not", () => {
    expect(code(bytes("ssh-rsa AAAAB3NzaC1yc2E user@host"))).toBe("ssh-key");
    expect(code(bytes("---- BEGIN SSH2 PUBLIC KEY ----"))).toBe("ssh-key");
    expect(code(bytes("%PDF-1.7"))).toBe("not-pub");
    expect(code(new Uint8Array(0))).toBe("not-pub");
    expect(code(load("Sample.pub").subarray(0, 700))).toBe("damaged");
  });
  it("escapes everything that comes from the file", () => {
    const evil = `</text><script>alert(1)</script><a href="javascript:x">"'&`;
    const svg = draw(file([{ x: 1, y: 1, w: 6, h: 2, text: 1 }, { x: 1, y: 4, w: 6, h: 1, type: 136, fill: 0, wordart: { text: evil, font: `"><img onerror=x>` } }], [{ id: 1, paragraphs: [para(evil)] }], { fonts: [`Arial";}</style><script>`] })).pages[0]!.svg;
    expect(svg).not.toMatch(/<script|<img|<a |<\/style/);
    expect(svg.replace(/>[^<]*</g, "><").replace(/="[^"]*"/g, "")).not.toMatch(/javascript|onerror/); // nothing outside of a quoted value
  });
  it("ends on every damaged copy", () => {
    let seed = 5;
    const random = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 4294967296) * n); };
    const files = [load("Sample.pub"), load("Sample98.pub"), samplePub()];
    let slowest = 0, opened = 0;
    for (let i = 0; i < 1500; i++) {
      let x = files[i % 3]!.slice();
      if (i % 5 === 0) x = x.subarray(0, random(x.length));
      else for (let k = random(60) + 1; k > 0; k--) x[512 + random(x.length - 512)] = [0, 0xff, 0x88, random(256)][random(4)]!;
      const t = performance.now();
      try {
        const svg = renderPub(openPub(x), plain).pages.map((p) => p.svg).join("").replace(/>[^<]*</g, "><");
        expect(svg).not.toMatch(/NaN|Infinity|undefined/);
        opened++;
      } catch (e) {
        if (!(e instanceof PubError)) throw e;
      }
      slowest = Math.max(slowest, performance.now() - t);
    }
    expect(opened).toBeGreaterThan(500);
    expect(slowest).toBeLessThan(3000);
  });
  it("stops at objects without end", () => {
    const d = openPub(file(Array.from({ length: 3000 }, (_, i) => ({ x: i / 1000, y: 1, w: 1, h: 1, fill: i }))));
    expect(d.pages[0]!.items).toHaveLength(3000);
    const many = draw(file([{ x: 1, y: 1, w: 0.1, h: 0.1, text: 1, columns: 60000 }], [{ id: 1, paragraphs: [para("ab ".repeat(20000))] }]));
    expect(many.pages).toHaveLength(1);
    const t = performance.now();
    draw(file([{ x: 1, y: 1, w: 3, h: 1, text: 1 }], [{ id: 1, paragraphs: [para("x".repeat(400_000)), para("ab ".repeat(400_000))] }]));
    expect(performance.now() - t).toBeLessThan(5000);
  });
});

it("has every message in the dictionaries of the site", () => {
  expect(new Set(PUB_TEMPLATES).size).toBe(PUB_TEMPLATES.length);
  const dictionary = ["batch-r", "batch-p"].map((f) => readFileSync(new URL(`../../../apps/web/content/tool-i18n/${f}.ts`, import.meta.url), "utf8")).join("");
  for (const t of PUB_TEMPLATES) expect(dictionary.split(JSON.stringify(t)).length, t).toBe(5);
});
