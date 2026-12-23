import { describe, expect, it } from "vitest";
import { GS, GS1_RULES, buildGs1, completeGs1, gs1Brackets, gs1CheckDigit, gs1Data, gs1Text, gs1Year, parseGs1 } from "./gs1";
import { gs1Code128, gs1DataMatrix, gs1Svg } from "./gs1symbol";
import vectors from "../vectors/gs1.json";

const at = { year: 2026 };
const read = (s: string) => parseGs1(s, at);
const back = (s: string) => { const r = read(s); return r.elements && gs1Brackets(r.elements); };
const problems = (s: string) => read(s).elements!.map((e) => e.problem && gs1Text(e.problem)).filter(Boolean);

describe("identifier table", () => {
  it("knows every identifier once and none that starts another", () => {
    expect(GS1_RULES.size).toBeGreaterThan(500);
    for (const ai of GS1_RULES.keys()) for (let n = 2; n < ai.length; n++) expect(GS1_RULES.has(ai.slice(0, n))).toBe(false);
  });
  it("has a unit for every measure", () => {
    const unit = (ai: string) => { const m = read(`(01)09506000134352(${ai})001250`).elements![1]!.meaning; return m?.type === "number" && `${m.text} ${m.unit}`; };
    expect([unit("3103"), unit("3372"), unit("3560"), unit("3621"), unit("3920")]).toEqual(["1.250 kg", "12.50 kg/m²", "1250 tr oz", "125.0 qt (US)", "1250 "]);
  });
});

describe("the same answers as the Swift core of Barhatch", () => {
  for (const c of vectors.cases) {
    it(c.text, () => {
      const r = read(c.text);
      if ("error" in c && c.error) {
        expect(r.valid).toBe(false);
        expect(gs1Text(r.elements?.find((e) => e.problem)?.problem ?? r.stop!)).toBe(c.error);
        return;
      }
      const data = gs1Data(r.elements!), m = gs1DataMatrix(data)!;
      expect(r.valid).toBe(true);
      expect(data).toBe(c.data);
      expect(r.advice.length).toBe(c.advice!.length);
      const rows = Array.from({ length: m.height }, (_, y) => [...m.dark.slice(y * m.width, (y + 1) * m.width)].join("").replace(/.{1,4}/g, (x) => parseInt(x.padEnd(4, "0"), 2).toString(16)));
      expect(rows).toEqual(c.matrix);
      expect(gs1Code128(data)?.join("") ?? "").toBe(c.runs);
      expect(read(`]d2${data}`).elements).toEqual(r.elements);
    });
  }
});

describe("input", () => {
  const want = "(01)09506000134352(17)271231(10)LOT42(21)A7";
  it.each([
    `]d201095060001343521727123110LOT42${GS}21A7`, `]C101095060001343521727123110LOT42${GS}21A7\r\n`, `${GS}01095060001343521727123110LOT42${GS}21A7`,
    `0109506000134352${GS}1727123110LOT42${GS}21A7`, ...["<GS>", "{GS}", "[GS]", "<FNC1>", "\\x1D", "\\u001d", "␝", "^]", "^", "|", "~", "]"].map((g) => `01095060001343521727123110LOT42${g}21A7`),
    want, "(01) 09506000134352 (17) 271231 (10) LOT42 (21) A7", "30 31 30 39 35 30 36 30 30 30 31 33 34 33 35 32 31 37 32 37 31 32 33 31 31 30 4C 4F 54 34 32 1D 32 31 41 37 0D 0A",
  ])("%j", (s) => { expect(back(s)).toBe(want); expect(read(s).valid).toBe(true); });

  it("takes a bare number for what it is", () => {
    expect(back("9506000134352")).toBe("(01)09506000134352");
    expect(back("]E09506000134352")).toBe("(01)09506000134352");
    expect(back("395011010000004185")).toBe("(00)395011010000004185");
  });
  it("says so when it is something else", () => {
    for (const s of ["https://id.gs1.org/01/09506000134352", "[)>\x1e06\x1d1P123", "+A99912345/$$52001510X3", "  "]) { expect(read(s).elements).toBeNull(); expect(read(s).stop).not.toBeNull(); }
  });
  it("reports a symbol without the FNC1 at the start", () => {
    expect(read("]C00109506000134352").notes[0]!.args).toEqual(["]C0", "Code 128"]);
    expect(read("]C10109506000134352").notes).toEqual([]);
  });
  it("stops at an unknown identifier and keeps the rest", () => {
    const r = read("0109506000134352" + "05123");
    expect([r.valid, r.rest, r.stop!.args]).toEqual([false, "05123", ["0512"]]);
  });
  it("reads one code at a time", () => {
    const r = read("(01)09506000134352(10)A\r\n(01)09506000134369(10)B\r\n");
    expect([gs1Brackets(r.elements!), r.notes.length]).toEqual(["(01)09506000134352(10)A", 1]);
  });
  it("never throws", () => {
    let s = 5; const next = (n: number) => (s = (Math.imul(s, 48271) >>> 0) % 2147483647) % n;
    const bits = ["01", "10", "17", "21", "(", ")", "(10)", GS, "<GS>", "\\", "]d2", "^", " ", "09506000134352", "271231", "A", "ä", "8005", "9", "é", "\n"];
    for (let i = 0; i < 5000; i++) { const t = Array.from({ length: next(12) }, () => bits[next(bits.length)]).join(""); expect(() => read(t)).not.toThrow(); }
  });
});

describe("checks", () => {
  it("says what is wrong", () => {
    expect(problems("]d2010950600013435317251341")).toEqual([
      "The check digit in (01) should be 2, not 3.",
      "“251341” in (17) is not a date. Dates are written year, month, day: 271231 is 31 December 2027.",
    ]);
    expect(problems("(8010)ABC")).toEqual(["(8010) has to begin with a GS1 company prefix, which has at least 4 digits."]);
  });
  it("knows leap years", () => {
    expect(problems("(01)09506000134352(17)280229")).toEqual([]);
    expect(problems("(01)09506000134352(17)270229")).toHaveLength(1);
  });
  it("gives GS1's own check digit examples", () => {
    expect([gs1CheckDigit("629104150021"), gs1CheckDigit("0950600013435"), gs1CheckDigit("37610425002123456")]).toEqual([3, 2, 9]);
  });
  it("completes numbers", () => {
    const rule = GS1_RULES.get("01")!;
    expect(completeGs1(rule, "9506000134352")).toBe("09506000134352");
    expect(completeGs1(rule, "0950600013435")).toBe("09506000134352");
    expect(completeGs1(rule, "09506000134352")).toBeNull();
    expect(completeGs1(GS1_RULES.get("10")!, "123")).toBeNull();
  });
  it("tells which identifiers belong together", () => {
    expect(read("(10)LOT42").advice).toHaveLength(1);
    expect(read("(01)09506000134352(10)LOT42").advice).toEqual([]);
    expect(read("(01)09506000134352(02)09506000134352(37)5").advice.length).toBeGreaterThan(0);
  });
});

describe("meaning", () => {
  it("reads dates", () => {
    const date = (s: string) => read(s).elements!.at(-1)!.meaning;
    expect(date("(01)09506000134352(17)280200")).toEqual({ type: "date", iso: "2028-02-29", wholeMonth: true });
    expect(date("(01)09506000134352(7003)2712312359")).toEqual({ type: "date", iso: "2027-12-31", wholeMonth: false, time: "23:59" });
    expect([gs1Year(76, 2026), gs1Year(77, 2026), gs1Year(26, 2076), gs1Year(25, 2076)]).toEqual([2076, 1977, 2126, 2125]);
  });
  it("shortens article numbers", () => {
    const form = (s: string) => { const m = read(`(01)${s}`).elements![0]!.meaning; return m?.type === "gtin" && `${m.form} ${m.value}`; };
    expect([form("09506000134352"), form("00614141000012"), form("00000096385074"), form("19501101020914")]).toEqual(["GTIN-13 9506000134352", "GTIN-12 614141000012", "GTIN-8 96385074", "GTIN-14 19501101020914"]);
  });
});

describe("lost separators", () => {
  const other = (s: string) => read(s).alternatives.map(gs1Brackets);
  it("offers the split with a date, and keeps the reading by the rules", () => {
    const s = "]d2010950600013435210ABC12317271231";
    expect(back(s)).toBe("(01)09506000134352(10)ABC12317271231");
    expect(other(s)).toEqual(["(01)09506000134352(10)ABC123(17)271231"]);
  });
  it("offers a serial behind a lot only when no separator came through", () => {
    expect(other("01095060001343521727123110LOT4221A7")).toEqual(["(01)09506000134352(17)271231(10)LOT42(21)A7"]);
    expect(other(`010950600013435210LOT4221A7${GS}2405`)).toEqual([]);
  });
  it("helps when the text does not fit as it is", () => {
    const s = "010950600013435210ABCDEFGHJK123172712312112345";
    expect(read(s).valid).toBe(false);
    expect(other(s)[0]).toBe("(01)09506000134352(10)ABCDEFGHJK123(17)271231(21)12345");
  });
  it("stays quiet on ordinary codes", () => {
    for (const s of [`]d201095060001343521727123110LOT42${GS}21A7`, "010950600013435210LOT42", "00395011010000004185"]) expect(other(s)).toEqual([]);
  });
  it("is quick on a long run of digits", () => {
    const start = performance.now();
    read("0109506000134352" + "9912345678901021112131".repeat(8));
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe("building", () => {
  it("puts separators only where they are needed", () => {
    const r = buildGs1([{ ai: "10", value: "LOT42" }, { ai: "01", value: "09506000134352" }, { ai: "21", value: "A7" }], at);
    expect(gs1Data(r.elements!, "<GS>")).toBe("10LOT42<GS>010950600013435221A7");
    expect(buildGs1([{ ai: "05", value: "1" }]).stop!.args).toEqual(["05"]);
  });
  it("refuses what does not fit", () => {
    expect(gs1Code128("9".repeat(48))).not.toBeNull();
    expect(gs1Code128("9".repeat(49))).toBeNull();
    expect(gs1DataMatrix("a".repeat(3000))).toBeNull();
  });
  it("draws at the size it says", () => {
    expect(gs1Svg(gs1DataMatrix("0109506000134352")!)).toMatch(/width="10mm" height="10mm" viewBox="0 0 20 20"/);
  });
});
