import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MTBF217_COUNT_TYPES } from "./mtbf217count";
import { asCount, asStress, emptyLine, formatHours, loadMtbfProject, mtbfLine, mtbfSummary, saveMtbfProject, type MtbfLine } from "./mtbfproject";
import { mtbfReport } from "./mtbfreport";
import board from "../vectors/mtbf-sample-board.ramproj.json";

interface RamPart {
  reference: string; description: string; quantity: number; familyId: string | null; directFailureRatePerHour: number;
  dataSource: string; factorLevels: Record<string, string>; factorValues: Record<string, number>;
}

/** The desktop toolkit's sample board as lines of the calculator. */
const lines: MtbfLine[] = (board.parts as unknown as RamPart[]).map((p) => {
  const base = { ref: p.reference, qty: String(p.quantity), description: p.description };
  if (!p.familyId) return emptyLine({ ...base, method: "given", fit: String(p.directFailureRatePerHour * 1e9), source: p.dataSource });
  const { piE: _, ...levels } = p.factorLevels;
  return emptyLine({ ...base, method: "stress", family: p.familyId, levels, values: Object.fromEntries(Object.entries(p.factorValues).map(([k, v]) => [k, String(v)])) });
});
const GF = "GF Ground Fixed";
const project = { title: board.title, environment: GF, lines };

/** The capacitor of handbook page 10-6 and the board of pages 16-3 and 16-4. */
const examples = {
  title: "Handbook examples",
  environment: GF,
  lines: [
    emptyLine({ ref: "C1", method: "stress", family: "capacitor-CQ", levels: { piQ: "Non-established reliability" }, values: { piT: "50", piC: "0.015", piV: "0.67678" } }),
    emptyLine({ ref: "PCB", method: "stress", family: "board-smt", levels: { piLC: "Leadless", alphaS: "Epoxy/glass laminate", alphaCC: "Plastic", CR: "Military ground" }, values: { d: "740", h: "5", Trise: "10", years: "20" } }),
  ],
};

describe("MTBF project and report", () => {
  it("the desktop sample board gives 20,119 h, as in the desktop toolkit", () => {
    const s = mtbfSummary(lines, GF);
    expect(s.errors).toBe(0);
    expect(s.mtbf).toBeCloseTo(20119.39, 2);
    const html = mtbfReport(project, "2026-01-15");
    expect(html).toContain("MTBF 20,119 h");
    for (const l of lines) expect(html, l.ref).toContain(`>${l.ref}<`);
    expect(html).toContain("given rate");
  });

  it("the sample project the page offers for download gives the same figure", () => {
    const p = loadMtbfProject(readFileSync(new URL("../../../apps/web/public/samples/mtbf-sample-board.json", import.meta.url), "utf8"));
    expect(formatHours(mtbfSummary(p.lines, p.environment).mtbf!)).toBe("20,119");
  });

  it("reproduces the handbook examples of pages 10-6 and 16-4 in the report", () => {
    const s = mtbfSummary(examples.lines, GF);
    const [capacitor, smt] = s.results as { each: number }[];
    expect(capacitor!.each.toPrecision(3)).toBe("0.0466");
    // .23 failures in 629,767 hours
    expect(Math.abs(smt!.each / ((0.23 / 629767) * 1e6) - 1)).toBeLessThan(1e-3);
    const html = mtbfReport(examples, "2026-01-15");
    expect(html).toContain(">0.04656<"); // the unrounded .0466
    expect(html).toContain(">0.3652<");
    // The pages of the two models the examples follow.
    expect(html).toContain("p. 10-1 to 10-5");
    expect(html).toContain("p. 16-2 to 16-4");
  });

  it("says what is not in the total", () => {
    const some = [...lines, emptyLine({ ref: "U99", qty: "3", why: "no-match" }), emptyLine({ ref: "R99", method: "excluded", why: "dnp" })];
    const s = mtbfSummary(some, GF);
    expect(s.unclassified).toEqual({ lines: 1, parts: 3 });
    expect(s.excluded).toEqual({ lines: 1, parts: 1 });
    expect(s.mtbf).toBeCloseTo(20119.39, 2);
    const html = mtbfReport({ ...project, lines: some }, "2026-01-15");
    expect(html).toContain("1 unclassified line (3 parts) is NOT included");
    expect(html).toContain(">U99<");
    expect(mtbfReport({ ...project, lines: some }, "2026-01-15", "ko")).toContain("미분류 1줄(3개)");
  });

  it("marks each line's method and the ten largest contributors", () => {
    const mixed = [asCount(emptyLine({ ref: "R1", estimated: true }), "res-rm"), ...lines];
    const s = mtbfSummary(mixed, GF);
    expect(s.methods).toEqual({ count: 1, stress: 24, given: 1 });
    expect(s.top.length).toBe(10);
    expect(mtbfReport({ ...project, lines: mixed }, "2026-01-15")).toMatch(/parts count[\s\S]*A-7/);
  });

  it("gives no total while a line needs fixing", () => {
    const bad = [...lines, emptyLine({ ref: "X1", method: "given", fit: "" })];
    expect(mtbfSummary(bad, GF).mtbf).toBeNull();
    expect(() => mtbfReport({ ...project, lines: bad }, "d")).toThrow();
  });

  it("escapes what came from the file", () => {
    const html = mtbfReport({ title: "<script>x</script>", environment: GF, lines: [asCount(emptyLine({ ref: "<img src=x onerror=1>" }), "res-rm")] }, "d");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
  });

  it("raising a capacitor to part stress takes its size from the BOM", () => {
    expect(asStress(emptyLine({ value: "100nF" }), "capacitor-CDR").values.piC).toBe("0.1");
  });

  it("save and load give the same results", () => {
    const all = { ...project, lines: [...lines, asCount(emptyLine({ ref: "R9", estimated: true }), "res-rm"), emptyLine({ ref: "U9", why: "no-match" })] };
    const back = loadMtbfProject(saveMtbfProject(all));
    expect(back).toEqual(all);
    expect(mtbfSummary(back.lines, back.environment)).toEqual(mtbfSummary(all.lines, all.environment));
  });

  it("refuses a file that is not a project", () => {
    for (const bad of ["x", "{}", "null", '{"format":"testbench-mtbf-project","version":1,"environment":"nowhere","lines":[]}',
      `{"format":"testbench-mtbf-project","version":1,"environment":"${GF}","lines":[{"method":"count","type":"nope"}]}`]) {
      expect(() => loadMtbfProject(bad), bad).toThrow();
    }
  });
});

describe("moving a line between methods", () => {
  it("every generic part type, and the part stress family it moves to, starts with a result", () => {
    for (const type of MTBF217_COUNT_TYPES) {
      const count = asCount(emptyLine(), type.id);
      expect(mtbfLine(count, GF).state, type.id).toBe("counted");
      if (type.stress) expect(mtbfLine(asStress(count, type.stress), GF), type.id).toMatchObject({ state: "counted" });
    }
  });
});
