import { describe, expect, it } from "vitest";
import { writeXlsx } from "./files/xlsx";
import {
  emptyFmecaRow, fmecaMatrix, fmecaRow, fmecaSheet, fmecaView, formatCriticality, isBlankRow, normalLevel, normalSeverity,
  FMECA_BETA, FMECA_FIELDS, FMECA_LEVELS, FMECA_SEVERITY, type FmecaRow,
} from "./fmeca";
import { fmecaCsv, fmecaFromCsv, fmecaFromSheet, fmecaWorkbookRows, FMECA_HEADERS } from "./fmecaio";
import { FmecaMtbfError, fmecaFromMtbfProject } from "./fmecamtbf";
import { asCount, emptyLine, saveMtbfProject } from "./mtbfproject";
import { readXlsx } from "./xlsx";

const row = (over: Partial<FmecaRow>) => emptyFmecaRow(over);
const bytes = (s: string) => new TextEncoder().encode(s);

// The calculation example of MIL-STD-1629A, Appendix A, 50.6, pp. A-4 to A-6:
// lambda_p = 0.10 x (1.5 x 40 x 1.2) = 7.2 per 10^6 h, beta = 0.5, t = 1 h.
const lambda = String(0.1 * 1.5 * 40 * 1.2);
const appendixA = [
  row({ id: "1", item: "Part", mode: "first", severity: "II", beta: "0.5", alpha: "0.3", lambda, time: "1" }),
  row({ id: "2", item: "Part", mode: "second", severity: "II", beta: "0.5", alpha: "0.2", lambda, time: "1" }),
  row({ id: "3", item: "Part", mode: "third", severity: "IV", beta: "0.5", alpha: "0.5", lambda, time: "1" }),
];

describe("criticality numbers", () => {
  it("reproduces the standard's example", () => {
    const sheet = fmecaSheet(appendixA);
    expect(sheet.rows[0]!.cm! * 1e6).toBeCloseTo(1.08, 12);
    expect(sheet.rows[1]!.cm! * 1e6).toBeCloseTo(0.72, 12);
    expect(sheet.cr.map((g) => [g.severity, g.modes, g.missing])).toEqual([["II", 2, 0], ["IV", 1, 0]]);
    expect(sheet.cr[0]!.cr! * 1e6).toBeCloseTo(1.8, 12);
    expect(sheet.group).toEqual([0, 0, 1]);
    expect(sheet.notes).toEqual([]);
  });

  it("is beta x alpha x lambda_p x t with lambda_p per million hours", () => {
    const r = fmecaRow(row({ item: "U1", mode: "open", severity: "I", beta: "1", alpha: "0.25", lambda: "2", time: "1000" }));
    expect(r.cm).toBeCloseTo(0.0005, 15);
    expect(r.problems).toEqual([]);
  });

  it("keeps one Cr for each item, category and mission phase", () => {
    const sheet = fmecaSheet([
      ...appendixA,
      row({ ...appendixA[0]!, id: "4", phase: "Cruise" }),
      row({ ...appendixA[0]!, id: "5", item: "Other" }),
    ]);
    expect(sheet.cr.map((g) => `${g.item}/${g.severity}/${g.phase}`)).toEqual(["Other/II/", "Part/II/", "Part/II/Cruise", "Part/IV/"]);
  });

  it("gives no Cm while something is missing or wrong, and says what", () => {
    const base = { item: "R1", mode: "open", severity: "III", beta: "1", alpha: "1", lambda: "1", time: "1" };
    const bad = (over: Partial<FmecaRow>) => fmecaRow(row({ ...base, ...over }));
    for (const [over, code] of [
      [{ beta: "" }, "beta-missing"], [{ beta: "1.5" }, "beta-range"], [{ beta: "x" }, "beta-range"],
      [{ alpha: "" }, "alpha-missing"], [{ alpha: "-0.1" }, "alpha-range"],
      [{ lambda: "" }, "lambda-missing"], [{ lambda: "-1" }, "lambda-bad"], [{ lambda: "1,5" }, "lambda-bad"],
      [{ time: "" }, "time-missing"], [{ time: "Infinity" }, "time-bad"], [{ time: "1e999" }, "time-bad"],
    ] as const) {
      expect(bad(over)).toMatchObject({ cm: null, problems: [code] });
    }
    expect(bad({ severity: "" })).toMatchObject({ problems: ["severity-missing"] });
    expect(bad({ severity: "V" }).problems).toEqual(["severity-unknown"]);
  });

  it("does not ask for numbers on a qualitative or an empty row", () => {
    expect(fmecaRow(row({ item: "R1", mode: "open", severity: "II", level: "C" }))).toEqual({ cm: null, rpn: null, problems: [] });
    expect(fmecaRow(row({}))).toEqual({ cm: null, rpn: null, problems: [] });
    expect(fmecaRow(row({ id: "1" }))).toEqual({ cm: null, rpn: null, problems: [] });
  });

  it("marks a Cr that leaves modes out", () => {
    const sheet = fmecaSheet([appendixA[0]!, row({ ...appendixA[1]!, alpha: "" })]);
    expect(sheet.cr[0]).toMatchObject({ modes: 2, missing: 1 });
    expect(sheet.cr[0]!.cr! * 1e6).toBeCloseTo(1.08, 12);
    expect(fmecaSheet([row({ item: "R1", mode: "open", severity: "II" })]).cr[0]).toMatchObject({ cr: null, missing: 1 });
  });

  it("checks that the failure mode ratios of an item add to one and that lambda_p is one figure", () => {
    const over = fmecaSheet([row({ item: "C1", mode: "a", alpha: "0.7", lambda: "1" }), row({ item: "C1", mode: "b", alpha: "0.4", lambda: "2" })]);
    expect(over.notes.map((n) => n.kind)).toEqual(["alpha-over", "lambda-differs"]);
    expect(fmecaSheet([row({ item: "C1", alpha: "0.5" })]).notes[0]).toMatchObject({ kind: "alpha-under", sum: 0.5 });
    const whole = [0.1, 0.2, 0.7].map((a) => row({ item: "C1", alpha: String(a) }));
    expect(fmecaSheet(whole).notes).toEqual([]);
  });

  it("writes numbers with four figures", () => {
    expect([0, 1.0799999999999998, 1.08e-6, 8760.123, 2.5e7].map(formatCriticality)).toEqual(["0", "1.08", "1.08e-6", "8760", "2.5e+7"]);
  });
});

describe("the worksheet of Ram.Core", () => {
  it("RPN 7 x 3 x 4 = 84", () => {
    expect(fmecaRow(row({ item: "x", mode: "y", s: "7", o: "3", d: "4" })).rpn).toBe(84);
  });

  it("gives no RPN for an unranked or wrong rank", () => {
    expect(fmecaRow(row({ item: "x", mode: "y", s: "7", o: "3" }))).toMatchObject({ rpn: null, problems: [] });
    for (const s of ["-1", "0", "2.5", "a"]) expect(fmecaRow(row({ item: "x", mode: "y", s, o: "1", d: "1" })).problems).toEqual(["rpn-bad"]);
  });

  it("orders by RPN, then severity rank, then id", () => {
    const rows = [["low", "2", "2", "2"], ["tie-small", "3", "4", "2"], ["tie-big", "6", "2", "2"], ["high", "9", "3", "4"], ["none", "", "", ""]]
      .map(([id, s, o, d]) => row({ id: id!, item: "x", mode: "y", s: s!, o: o!, d: d! }));
    expect(fmecaView(rows, fmecaSheet(rows), "rpn").map((i) => rows[i]!.id)).toEqual(["high", "tie-big", "tie-small", "low", "none"]);
  });

  it("reports a missing item or failure mode and a repeated id", () => {
    const sheet = fmecaSheet([row({ id: "1", mode: "open" }), row({ id: "1", item: "R1" })]);
    expect(sheet.rows.map((r) => r.problems)).toEqual([["item-missing", "duplicate-id"], ["mode-missing", "duplicate-id"]]);
  });
});

describe("definitions, with the page each was read on", () => {
  it("has the four severity categories of 4.4.3, pp. 9-10", () => {
    expect(FMECA_SEVERITY.map((c) => `${c.id} ${c.name}`)).toEqual(["I Catastrophic", "II Critical", "III Marginal", "IV Minor"]);
  });
  it("has the five occurrence levels of Task 102, 3.1, pp. 102-1 and 102-2", () => {
    expect(FMECA_LEVELS.map((l) => `${l.id} ${l.share}`)).toEqual(["A > 0.20", "B > 0.10, < 0.20", "C > 0.01, < 0.10", "D > 0.001, < 0.01", "E < 0.001"]);
  });
  it("has the beta values of Task 102, 3.2.1.2, p. 102-3", () => {
    expect(FMECA_BETA.map((b) => b.value)).toEqual(["1.00", "> 0.10 to < 1.00", "> 0 to 0.10", "0"]);
  });
});

describe("sorting and filtering", () => {
  const rows = [
    row({ id: "1", item: "R10", mode: "open", severity: "III" }),
    row({ id: "2", item: "R2", mode: "short", severity: "I" }),
    row({ id: "3", item: "C1", mode: "short" }),
  ];
  const sheet = fmecaSheet(rows);
  it("sorts items by number and puts category I first", () => {
    expect(fmecaView(rows, sheet, "item")).toEqual([2, 1, 0]);
    expect(fmecaView(rows, sheet, "severity")).toEqual([1, 0, 2]);
    expect(fmecaView(appendixA, fmecaSheet(appendixA), "cm")).toEqual([2, 0, 1]);
    expect(fmecaView(appendixA, fmecaSheet(appendixA), "cr")).toEqual([0, 1, 2]);
  });
  it("filters by text and category", () => {
    expect(fmecaView(rows, sheet, "sheet", "SHORT")).toEqual([1, 2]);
    expect(fmecaView(rows, sheet, "sheet", "", "III")).toEqual([0]);
    expect(fmecaView(rows, sheet, "sheet", "short", "-")).toEqual([2]);
  });
});

describe("criticality matrix", () => {
  it("places item criticality numbers by power of ten, category I on the right", () => {
    const sheet = fmecaSheet(appendixA);
    const m = fmecaMatrix(appendixA, sheet, "cr", 1e6);
    // Cr: II = 1.8, IV = 1.8.
    expect(m.lines).toEqual([{ key: 0, cells: [["Part"], [], ["Part"], []] }]);
    expect(m.left).toBe(0);
    expect(fmecaMatrix(appendixA, sheet, "cr").lines.map((l) => l.key)).toEqual([-6]);
  });
  it("keeps zero apart, folds small values into the lowest line and counts what has no place", () => {
    const at = (item: string, l: string, beta = "1") => row({ id: item, item, mode: "m", severity: "I", beta, alpha: "1", lambda: l, time: "1" });
    const rows = [at("big", "1e6"), at("tiny", "1e-20"), at("none", "1", "0"), row({ item: "x", mode: "m" })];
    const m = fmecaMatrix(rows, fmecaSheet(rows), "cr");
    expect(m.lines.map((l) => l.key)).toEqual([0, -1, -2, -3, -4, -5, -6, -7, -8, -9, -10, -11, null]);
    expect(m.lines[0]!.cells[3]).toEqual(["big"]);
    expect(m.lines[11]!.cells[3]).toEqual(["tiny"]);
    expect(m.lines[12]!.cells[3]).toEqual(["none"]);
    expect(m.left).toBe(1);
  });
  it("places failure modes by level", () => {
    const rows = [row({ id: "7", item: "a", mode: "m", severity: "IV", level: "A" }), row({ item: "b", mode: "m", severity: "I" })];
    const m = fmecaMatrix(rows, fmecaSheet(rows), "level");
    expect(m.lines.map((l) => l.key)).toEqual(["A", "B", "C", "D", "E"]);
    expect(m.lines[0]!.cells[0]).toEqual(["7"]);
    expect(m.left).toBe(1);
  });
});

/** 500 rows with every column filled and the characters that tables get wrong. */
function many(): FmecaRow[] {
  const odd = ['=HYPERLINK("x")', "+5", "-3 V", "@cmd", "'=quoted", "''+two", "'plain", 'say "open", then; stop|now', "two\nlines", "  spaced  ", "tab\there", "_x0041_ stays", "한글 µF β", "<a&b>", "007", "1.50", "1e-7", "", "\u000b"];
  return Array.from({ length: 500 }, (_, i) => {
    const r = emptyFmecaRow();
    FMECA_FIELDS.forEach((f, n) => { r[f] = odd[(i + n) % odd.length]!; });
    r.id = String(i + 1);
    r.severity = ["I", "II", "III", "IV", ""][i % 5]!;
    r.level = ["A", "E", ""][i % 3]!;
    r.beta = "0.5";
    r.lambda = i % 7 ? "7.2" : "-1";
    return r;
  });
}

describe("files", () => {
  it("returns 500 rows from CSV exactly", () => {
    const rows = many();
    for (const million of [false, true]) {
      const read = fmecaFromCsv(bytes(fmecaCsv(rows, million)));
      expect(read).toEqual({ ok: true, rows, ignored: [] });
    }
  });

  it("writes no cell a spreadsheet would run", () => {
    const csv = fmecaCsv([row({ item: "=1+1", mode: "@x", lambda: "-1" })], false);
    expect(csv).toContain(`"'=1+1"`);
    expect(csv).toContain(`"'@x"`);
    expect(csv).toContain(`"'-1"`);
  });

  it("returns 500 rows from XLSX exactly", async () => {
    const rows = many();
    const blob = await writeXlsx([{ name: "FMECA", rows: fmecaWorkbookRows(rows, true) }]);
    const book = readXlsx(new Uint8Array(await blob.arrayBuffer()));
    expect(fmecaFromSheet(book[0]!.rows)).toEqual({ ok: true, rows, ignored: [] });
  });

  it("writes Cm and Cr, and leaves an incomplete Cr out", () => {
    const [head, first] = fmecaWorkbookRows(appendixA, true);
    const at = (name: string) => first![head!.indexOf(name)];
    expect(at("Cm x 10^6 (computed)")).toBeCloseTo(1.08, 12);
    expect(at("Cr x 10^6 (computed)")).toBeCloseTo(1.8, 12);
    const partial = fmecaWorkbookRows([appendixA[0]!, row({ ...appendixA[1]!, alpha: "" })], true);
    expect(partial[1]![partial[0]!.indexOf("Cr x 10^6 (computed)")]).toBe("");
  });

  it("reads a sheet of the standard's column names, semicolons and a title above", () => {
    const text = "CRITICALITY ANALYSIS;;;\r\nSystem: pump;;;\r\nItem/Functional Identification (Nomenclature);Failure Modes and Causes;Severity Class.;Cost\r\nPump;seized;Category II;5\r\n;;;\r\n";
    expect(fmecaFromCsv(bytes(text))).toEqual({ ok: true, rows: [row({ item: "Pump", mode: "seized", severity: "II" })], ignored: ["Cost"] });
  });

  it("says why a file gives nothing", () => {
    expect(fmecaFromCsv(bytes("a,b\n1,2"))).toEqual({ ok: false, problem: "no-header" });
    expect(fmecaFromCsv(bytes(`${FMECA_HEADERS.item},${FMECA_HEADERS.mode}\n,\n`))).toEqual({ ok: false, problem: "no-rows" });
    expect(isBlankRow(row({ remarks: " " }))).toBe(true);
    expect([normalSeverity(" cat. iii "), normalSeverity("V"), normalLevel("Level c"), normalLevel("Z")]).toEqual(["III", "V", "C", "Z"]);
  });
});

describe("failure rates from an MTBF project", () => {
  const counted = asCount(emptyLine({ ref: "R1, R2", qty: "2", value: "10k" }), "res-rm");
  const project = (lines = [counted, emptyLine({ ref: "X1" }), emptyLine({ ref: "J9", method: "excluded" })]) =>
    saveMtbfProject({ title: " Board ", environment: "GB Ground Benign", lines });

  it("makes a row for each counted or unclassified line", () => {
    const one = fmecaFromMtbfProject(project(), "part");
    const all = fmecaFromMtbfProject(project(), "line");
    expect(one).toMatchObject({ title: "Board", environment: "GB Ground Benign", unclassified: 1, excluded: 1, several: 1 });
    expect(one.rows.map((r) => r.item)).toEqual(["R1, R2", "X1"]);
    expect(Number(all.rows[0]!.lambda)).toBeCloseTo(2 * Number(one.rows[0]!.lambda), 12);
    expect(one.rows[0]!.source).toMatch(/MIL-HDBK-217F Notice 2, Appendix A, p\. .+; environment GB Ground Benign/);
    expect(one.rows[0]!.mode).toBe("");
    expect(one.rows[1]).toMatchObject({ lambda: "", beta: "", alpha: "" });
  });

  it("takes a given rate in FIT as failures per million hours", () => {
    const line = emptyLine({ ref: "U1", method: "given", fit: "7200", source: "vendor" });
    expect(fmecaFromMtbfProject(project([line]), "part").rows[0]).toMatchObject({ lambda: "7.2", source: "vendor" });
  });

  it("refuses what has no rates", () => {
    const problem = (text: string) => {
      try {
        fmecaFromMtbfProject(text, "part");
      } catch (e) {
        return (e as FmecaMtbfError).problem;
      }
    };
    expect(problem("{}")).toBe("not-project");
    expect(problem(project([emptyLine({ ref: "X" })]))).toBe("nothing-counted");
    expect(problem(project([{ ...counted, qty: "0.5" }]))).toBe("has-errors");
  });
});
