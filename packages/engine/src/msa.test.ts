import { describe, expect, it } from "vitest";
import vectors from "../vectors/msa.json";
import {
  attributeStudy, cohenKappa, gageRr, GRR_DEFAULTS, linearityStudy, rankTests, stabilityStudy, type1Study, type GrrOptions, type MsaTest,
} from "./msa";
import { findDecimal, findLayout, readChecks, readColumns, readDecisions, readLimits, readPairs, readTests, splitTable, toDecision, toNumber } from "./msainput";
import { betaI, chiSquareInverse, exactInterval, fTail, gammaP, rangeConstants, rangeDivisor, tInverseTwoSided, tTwoSided } from "./msastats";

/** Relative, or absolute where the right answer is next to nothing. */
function near(got: number | null | undefined, want: number | null | undefined, relative = 1e-7, absolute = 0) {
  if (want === null || want === undefined) return expect(got ?? null).toBeNull();
  expect(Math.abs(got! - want), `${got} instead of ${want}`).toBeLessThanOrEqual(Math.max(absolute, relative * Math.abs(want)));
}

const study = (rows: string, layout?: Partial<ReturnType<typeof findLayout>>) => {
  const table = splitTable(rows);
  return readTests(table, { ...findLayout(table), ...layout });
};
const first = (rows: string, options: Partial<GrrOptions> = {}) => gageRr(study(rows).tests[0]!, { ...GRR_DEFAULTS, ...options });

describe("distributions", () => {
  it("agree with values that can be written down exactly", () => {
    expect(betaI(0.3, 1, 1)).toBeCloseTo(0.3, 14);
    expect(betaI(0.25, 2, 1)).toBeCloseTo(0.0625, 14);
    expect(gammaP(1, 2)).toBeCloseTo(1 - Math.exp(-2), 14);
    expect(tTwoSided(1, 1)).toBeCloseTo(0.5, 13); // Cauchy
    expect(fTail(1, 7, 7)).toBeCloseTo(0.5, 13); // symmetry
    expect(chiSquareInverse(0.5, 2)).toBeCloseTo(2 * Math.LN2, 12);
    expect(tTwoSided(tInverseTwoSided(0.05, 9), 9)).toBeCloseTo(0.05, 13);
    expect(exactInterval(0, 10)[1]).toBeCloseTo(1 - 0.025 ** 0.1, 12);
  });
  it("range of two values: 2/sqrt(pi) and its spread", () => {
    const { d2, d3 } = rangeConstants(2);
    expect(d2).toBeCloseTo(2 / Math.sqrt(Math.PI), 8);
    expect(d3).toBeCloseTo(Math.sqrt(2 - 4 / Math.PI), 8);
    expect(rangeDivisor(2, 1)).toBeCloseTo(Math.SQRT2, 8);
  });
  it("range of three values: 3/sqrt(pi)", () => expect(rangeConstants(3).d2).toBeCloseTo(3 / Math.sqrt(Math.PI), 8));
});

describe("gage R&R against statsmodels", () => {
  vectors.grr.forEach((g, i) => it(`${g.P} parts, ${g.O} operators, ${g.T} trials (${i})`, () => {
    for (const t of g.tests) {
      const e = t.exp;
      const test: MsaTest = { name: "x", unit: "", lsl: t.lsl, usl: t.usl, part: g.part, operator: g.op, value: t.y, text: { count: 0, example: "", where: "" } };
      const s = gageRr(test, { ...GRR_DEFAULTS, alpha: g.alpha, width: g.width }).study!;
      const floor = 1e-7 * e.tv;
      expect(s.pooled).toBe(e.pooled);
      near(s.interactionP, e.pi, 1e-6, 1e-9);
      near(s.anova.grr.sd, e.grr, 1e-6, floor);
      near(s.anova.repeatability.sd, e.ev, 1e-6, floor);
      near(s.anova.reproducibility.sd, e.rep, 1e-6, floor);
      near(s.anova.part.sd, e.pv, 1e-6, floor);
      near(s.anova.grr.tolerance, e.ptol, 1e-6);
      near(s.anova.grr.study, e.psv, 1e-6);
      near(s.repeatabilityRange![0], e.ci[0], 1e-6);
      near(s.repeatabilityRange![1], e.ci[1], 1e-6);
      near(s.range.repeatability.sd, e.r.ev, 1e-5);
      near(s.range.reproducibility.sd, e.r.av, 1e-4, 1e-6 * e.tv);
      near(s.range.part.sd, e.r.pv, 1e-5, 1e-12 * Math.abs(e.mean));
      near(s.rangeLimit, e.ucl, 1e-5);
      near(s.withoutInteraction.rows[0]!.f, e.pool.Fp, 1e-6);
      near(s.withoutInteraction.rows[0]!.p, e.pool.pp, 1e-5, 1e-14);
      if (e.keep) {
        near(s.withInteraction!.components.interaction, e.keep.it, 1e-6, 1e-11 * e.tv * e.tv);
        near(s.withInteraction!.rows[0]!.f, e.keep.Fp, 1e-6);
      } else expect(s.withInteraction).toBeNull();
    }
  }));
});

describe("gage R&R by hand", () => {
  // Two parts, two operators, two trials. Cell means 1, 5 and 3, 7; every pair 0.5 apart.
  const rows = "Part,Operator,X\nA,1,0.75\nA,1,1.25\nB,1,4.75\nB,1,5.25\nA,2,2.75\nA,2,3.25\nB,2,6.75\nB,2,7.25";
  it("sums of squares and components", () => {
    const s = first(rows).study!;
    const [part, operator, interaction, repeat, total] = s.withInteraction!.rows;
    expect(part!.ss).toBeCloseTo(32, 12);
    expect(operator!.ss).toBeCloseTo(8, 12);
    expect(interaction!.ss).toBe(0);
    expect(repeat!.ss).toBeCloseTo(0.5, 12);
    expect(total!.ss).toBeCloseTo(40.5, 12);
    expect(s.pooled).toBe(true);
    expect(s.withoutInteraction.components.repeatability).toBeCloseTo(0.1, 12); // 0.5 / 5
    expect(s.withoutInteraction.components.operator).toBeCloseTo((8 - 0.1) / 4, 12);
    expect(s.withoutInteraction.components.part).toBeCloseTo((32 - 0.1) / 4, 12);
  });
  it("one limit: twice the distance from the mean", () => {
    const t = { ...study(rows).tests[0]!, lsl: null, usl: 10 };
    const r = gageRr(t);
    expect(r.study!.tolerance).toBeCloseTo(12, 12); // mean 4
    expect(r.study!.oneSided).toBe(true);
    expect(r.study!.guardedLsl).toBeNull();
    expect(r.study!.guardedUsl).toBeCloseTo(10 - 1.645 * Math.sqrt(0.1 + 7.9 / 4), 12);
  });
  it("one operator: repeatability only", () => {
    const r = first("Part,X\nA,1\nA,2\nB,5\nB,6");
    expect(r.study!.withInteraction).toBeNull();
    expect(r.study!.anova.reproducibility.sd).toBe(0);
    expect(r.study!.anova.repeatability.sd).toBeCloseTo(Math.sqrt(0.5), 12);
  });
  it("keeps or pools the interaction when told to", () => {
    expect(first(rows, { interaction: "keep" }).study!.pooled).toBe(false);
    expect(first(rows, { interaction: "pool" }).study!.pooled).toBe(true);
  });
  it("small differences on a large value do not drown", () => {
    const big = rows.replace(/,(\d+\.\d+)/g, (_, v: string) => `,${1e9 + Number(v)}`);
    expect(first(big).study!.anova.grr.sd).toBeCloseTo(first(rows).study!.anova.grr.sd, 6);
  });
});

describe("gage R&R refuses what it cannot calculate", () => {
  const rows = ["Part,Operator,X", ...["1", "2"].flatMap(() => ["Kim", "Lee"].flatMap((o) => ["A", "B", "C"].map((p, i) => `${p},${o},${i + 0.1 * Math.random()}`)))];
  const reason = (r: string[]) => { const x = first(r.join("\n")); expect(x.study).toBeNull(); expect(x.used).toBeNull(); return x.notes[0]!; };
  it("a missing reading, with the place", () => {
    const n = reason(rows.filter((_, i) => i !== 5));
    expect(n.template).toMatch(/^Not balanced/);
    expect(n.params).toMatchObject({ part: "B", operator: "Lee", n: 1, trials: 2 });
  });
  it("a misspelt name", () => expect(reason(rows.map((r, i) => (i === 1 ? r.replace("Kim", "Kym") : r))).template).toMatch(/^Not balanced/));
  it("a word among the numbers", () => expect(reason(rows.map((r, i) => (i === 3 ? "C,Kim,FAIL" : r))).params).toMatchObject({ n: 1, example: "FAIL", where: "X, 4" }));
  it("one trial, one part, no numbers", () => {
    expect(reason(rows.slice(0, 7)).template).toMatch(/only once/);
    expect(reason(rows.filter((r) => !/^[BC],/.test(r))).template).toMatch(/two parts/);
  });
  it("the same reading everywhere", () => expect(first(rows.map((r, i) => (i === 0 ? r : r.replace(/[^,]+$/, "3.3"))).join("\n")).verdict).toBe("flat"));
  it("swapped limits and a mean outside the only limit give no verdict", () => {
    const t = study(rows.join("\n")).tests[0]!;
    expect(gageRr({ ...t, lsl: 5, usl: 1 })).toMatchObject({ verdict: "check", used: null });
    expect(gageRr({ ...t, lsl: null, usl: -1 })).toMatchObject({ verdict: "check", used: null });
  });
  it("names in other letters or with spaces are the same", () => expect(first(rows.map((r, i) => (i === 2 ? r.replace("B,Kim", " b , KIM") : r)).join("\n")).study).not.toBeNull());
  it("ranks what needs a look first", () => {
    const t = study(rows.join("\n")).tests[0]!;
    const r = rankTests([gageRr({ ...t, name: "wide", lsl: -100, usl: 100 }), gageRr({ ...t, name: "narrow", lsl: 0.9, usl: 1.2 }), gageRr({ ...t, name: "wrong", lsl: 5, usl: 1 })]);
    expect(r.map((x) => x.test.name)).toEqual(["wrong", "narrow", "wide"]);
  });
});

describe("other studies against SciPy, statsmodels and scikit-learn", () => {
  it("type 1", () => vectors.type1.forEach((c) => {
    const r = type1Study(c.x, c.ref, c.lsl, c.usl);
    near(r.sd, c.exp.sd, 1e-9);
    near(r.biasP, c.exp.p, 1e-7);
    near(r.cg, c.exp.cg, 1e-9);
    near(r.cgk, c.exp.cgk, 1e-8, 1e-10);
  }));
  it("linearity", () => vectors.lin.forEach((c) => {
    const r = linearityStudy(c.pairs.map(([reference, value]) => ({ reference: reference!, value: value! })));
    if ("problem" in r) throw new Error(r.problem.template);
    near(r.slope, c.exp.slope, 1e-7, 1e-12);
    near(r.intercept, c.exp.icept, 1e-7, 1e-12);
    near(r.slopeP, c.exp.ps, 1e-6);
    near(r.interceptP, c.exp.pi, 1e-6);
    near(r.r2, c.exp.r2, 1e-7, 1e-10);
    r.levels.forEach((l, i) => { near(l.low, c.exp.lo[i], 1e-7, 1e-10); near(l.high, c.exp.hi[i], 1e-7, 1e-10); near(l.p, c.exp.p[i], 1e-6); });
  }));
  it("stability", () => vectors.stab.forEach((c) => {
    const r = stabilityStudy(c.x.map((values, i) => ({ label: String(i), values })));
    if ("problem" in r) throw new Error(r.problem.template);
    near(r.lower, c.exp.lo, 1e-7);
    near(r.upper, c.exp.hi, 1e-7);
    near(r.rangeUpper, c.exp.ur, 1e-5);
    expect(r.checks.map((x) => (["mean", "range", "run"] as const).map((s) => x.signals.includes(s)))).toEqual(c.exp.sg);
  }));
  it("pass/fail", () => vectors.attr.forEach((c) => {
    const r = attributeStudy({ parts: c.truth.map((_, i) => `P${i}`), truth: c.truth.map((t) => t === 1), appraisers: c.D.map((d, i) => ({ name: `A${i}`, decisions: d.map((x) => x.map((v) => v === 1)) })) });
    if ("problem" in r) throw new Error(r.problem.template);
    r.appraisers.forEach((a, i) => {
      near(a.kappa, c.exp.k[i], 1e-9, 1e-12);
      near(a.miss, c.exp.miss[i], 1e-9, 1e-10);
      near(a.falseAlarm, c.exp.fa[i], 1e-9, 1e-10);
      expect(a.right!.matched).toBe(c.exp.right[i]);
      near(a.right!.low, c.exp.rci[i]![0], 1e-7, 1e-9);
      near(a.right!.high, c.exp.rci[i]![1], 1e-7, 1e-9);
    });
    r.pairs.forEach((p, i) => near(p.kappa, c.exp.pairs[i], 1e-9, 1e-12));
    near(r.fleiss, c.exp.fleiss, 1e-9, 1e-12);
    expect(r.allRight!.matched).toBe(c.exp.all);
  }));
});

describe("other studies: missing and wrong input", () => {
  it("type 1", () => {
    expect(type1Study([1], 1, 0, 2).verdict).toBe("check");
    expect(type1Study([1, 1, 1], 1, 0, 2).verdict).toBe("flat");
    expect(type1Study([1, 2, 1], null, 0, 4)).toMatchObject({ verdict: "check", cg: null });
    expect(type1Study([1, 2, 1], 1, 4, 0)).toMatchObject({ verdict: "check", cg: null });
    const r = type1Study([9.9, 10.1, 10, 10.2, 9.8], 10.05, null, null);
    const again = type1Study([9.9, 10.1, 10, 10.2, 9.8], 10.05, 0, r.smallestTolerance);
    expect(Math.min(again.cg!, again.cgk!)).toBeCloseTo(1.33, 12);
  });
  it("linearity", () => {
    expect(linearityStudy([{ reference: 1, value: 1 }, { reference: 1, value: 2 }, { reference: 1, value: 3 }])).toHaveProperty("problem");
    expect(linearityStudy([1, 2, 3, 4].map((x) => ({ reference: x, value: x + 0.1 })))).toMatchObject({ verdict: "check", slopeP: null });
  });
  it("stability", () => {
    expect(stabilityStudy([{ label: "a", values: [1, 2] }, { label: "b", values: [1] }])).toMatchObject({ problem: { params: { label: "b", n: 1, size: 2 } } });
    expect(stabilityStudy([{ label: "a", values: [1, 1] }, { label: "b", values: [1, 1] }])).toMatchObject({ verdict: "flat" });
  });
  it("pass/fail", () => {
    expect(cohenKappa([true, true], [true, true])).toBeNull();
    const uneven = attributeStudy({ parts: ["1", "2"], truth: [true, false], appraisers: [{ name: "Kim", decisions: [[true, true], [false]] }] });
    expect(uneven).toMatchObject({ problem: { params: { name: "Kim", part: "2" } } });
    const oneSided = attributeStudy({ parts: ["1", "2"], truth: [true, true], appraisers: [{ name: "Kim", decisions: [[true], [true]] }] });
    expect(oneSided).toMatchObject({ appraisers: [{ kappa: null, verdict: "check" }] });
  });
});

describe("tables", () => {
  it("reads numbers with a point or a comma", () => {
    expect(toNumber("1,234.5", ".")).toBe(1234.5);
    expect(toNumber("1.234,5", ",")).toBe(1234.5);
    expect(toNumber("-3,5E-3", ",")).toBe(-0.0035);
    expect(toNumber("\u22120.5", ".")).toBe(-0.5);
    expect(toNumber("1\u00a0000,5", ",")).toBe(1000.5);
    expect(toNumber("", ".")).toBeNull();
    for (const s of ["5 V", "FAIL", "-", ".", "1.2.3", "0x10", "Infinity", "1e999"]) expect(toNumber(s, "."), s).toBeUndefined();
    expect(toNumber("1,5", ".")).toBeUndefined();
  });
  it("finds the decimal sign", () => {
    expect(findDecimal([["1,5", "2,25"]])).toEqual({ sign: ",", sure: true });
    expect(findDecimal([["1.5", "2"]])).toEqual({ sign: ".", sure: true });
    expect(findDecimal([["1,234"]])).toEqual({ sign: ",", sure: false });
    expect(findDecimal([["1,234.5", "1,234"]]).sign).toBe(".");
  });
  it("splits by tab, semicolon, comma or spaces, with quotes", () => {
    expect(splitTable('a,"b, ""c""\nd"\r\n1,2\n\n')).toEqual([["a", 'b, "c"\nd'], ["1", "2"]]);
    expect(splitTable("a;b\n1,5;2")).toEqual([["a", "b"], ["1,5", "2"]]);
    expect(splitTable("a b\n1  2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(splitTable("\ufeffsep=;\r\na,b;c\n1;2")).toEqual([["a,b", "c"], ["1", "2"]]);
    expect(splitTable("")).toEqual([]);
  });
  it("takes limits and units from rows above the names", () => {
    const { tests } = study("Unit,,,V,mA\nLSL,,,4.9,\nUSL,,,5.1,20\nPart,Operator,Trial,5 V rail,Current\n1,A,1,5.01,11\n1,A,2,5.02,12");
    expect(tests.map(({ name, unit, lsl, usl }) => ({ name, unit, lsl, usl }))).toEqual([{ name: "5 V rail", unit: "V", lsl: 4.9, usl: 5.1 }, { name: "Current", unit: "mA", lsl: null, usl: 20 }]);
  });
  it("limits with longer names, and rows above that make no sense", () => {
    expect(study("LSL (lower limit),4\nUSL (upper limit),6\nPart,X\n1,5\n1,5.5").tests[0]).toMatchObject({ lsl: 4, usl: 6 });
    expect(study("Batch,17\nPart,X\n1,5\n1,5.5").notes[0]).toMatchObject({ params: { n: 1, text: "Batch · 17" } });
  });
  it("a part called Low is a part, not a limit", () => expect(study("Part,Operator,X\nLow,A,1\nLow,A,2\nHigh,A,3\nHigh,A,4").tests[0]!.value).toEqual([1, 2, 3, 4]));
  it("reads a list with one reading per row", () => {
    const { tests } = study("Test,SN,Station,Value,LSL,USL,Unit\nRail,1,A,5.0,4.9,5.1,V\nRail,1,A,5.1,4.9,5.1,V\nLED,1,A,20,,30,mA\nLED,1,A,21,,30,mA");
    expect(tests).toMatchObject([{ name: "Rail", value: [5, 5.1], lsl: 4.9, usl: 5.1, unit: "V" }, { name: "LED", value: [20, 21], lsl: null, usl: 30 }]);
  });
  it("knows names in German, Korean, Japanese and Chinese", () => {
    for (const h of ["Teil;Prüfer;Wiederholung;X", "부품;측정자;반복;X", "部品;測定者;回数;X", "零件;操作员;次数;X"]) expect(findLayout(splitTable(`${h}\nA;B;1;5`)), h).toMatchObject({ header: 0, part: 0, operator: 1, trial: 2, test: -1 });
  });
  it("works without names", () => {
    const { tests } = study("1,A,5.1\n1,A,5.2\n2,A,5.3\n2,A,5.4");
    expect(tests).toMatchObject([{ name: "#3", part: ["1", "1", "2", "2"], operator: ["A", "A", "A", "A"], value: [5.1, 5.2, 5.3, 5.4] }]);
  });
  it("leaves out dates, results and rows without a part, and says so", () => {
    const r = study("Part,Operator,Date,X,Status\n1,A,2026,5,PASS\n1,A,2026,6,PASS\n,,,9,");
    expect(r.unused).toEqual(["Date", "Status"]);
    expect(r.tests).toHaveLength(1);
    expect(r.notes[0]!.params).toEqual({ n: 1 });
  });
  it("limits typed by hand", () => {
    expect(readLimits("Rail\t4,9\t5,1\tV\nLED\t\t30\nbad\tx\t1").bad).toHaveLength(1);
    const table = splitTable("Part,Rail,LED\n1,5,20\n1,5.1,21");
    const { tests, notes } = readTests(table, findLayout(table), readLimits("Rail;4.9;5.1;V\nOther;1;2").limits);
    expect(tests[0]).toMatchObject({ lsl: 4.9, usl: 5.1, unit: "V" });
    expect(tests[1]).toMatchObject({ lsl: null, usl: null });
    expect(notes[0]!.params).toEqual({ names: "Other" });
  });
  it("other studies", () => {
    expect(readColumns(splitTable("Reference\t5\nLSL\t4\nUSL\t6\nx\t5.1\n\t5.2"))).toMatchObject([{ reference: 5, lsl: 4, usl: 6, values: [5.1, 5.2] }]);
    expect(readColumns(splitTable("5.1\n5.2\nx"))).toMatchObject([{ name: "#1", values: [5.1, 5.2], text: 1 }]);
    expect(readPairs(splitTable("Reference,Reading\n2,2.1\n4,4.2")).pairs).toEqual([{ reference: 2, value: 2.1 }, { reference: 4, value: 4.2 }]);
    expect(readPairs(splitTable("Part,Reference,Reading\nA,2,2.1")).pairs).toEqual([{ reference: 2, value: 2.1 }]);
    expect(readPairs(splitTable("Reference\t2\t4\t6\n1\t2.1\t4.2\t6.1")).pairs).toHaveLength(3);
    expect(readChecks(splitTable("Day,x1,x2\n1,5,6\n2,7,8")).checks).toEqual([{ label: "1", values: [5, 6] }, { label: "2", values: [7, 8] }]);
  });
  it("pass/fail words and both layouts", () => {
    expect(["1", "PASS", "i.O.", "합격", "NOK", "0", "n.i.O.", "maybe", ""].map(toDecision)).toEqual([true, true, true, true, false, false, false, undefined, null]);
    const wide = readDecisions(splitTable("Part,Truth,Kim 1,Kim 2,Lee 1,Lee 2\n1,1,1,1,1,0\n2,0,0,0,0,0"));
    const long = readDecisions(splitTable("Part,Appraiser,Truth,Result\n1,Kim,1,1\n1,Kim,1,1\n1,Lee,1,1\n1,Lee,1,0\n2,Kim,0,0\n2,Kim,0,0\n2,Lee,0,0\n2,Lee,0,0"));
    expect(wide).toEqual(long);
    expect(wide).toMatchObject({ truth: [true, false], appraisers: [{ name: "Kim" }, { name: "Lee", decisions: [[true, false], [false, false]] }] });
    expect(readDecisions(splitTable("Part,Truth,Kim 1\n1,1,perhaps"))).toHaveProperty("problem");
    expect(readDecisions(splitTable("a,b\n1,2"))).toHaveProperty("problem");
  });
});
