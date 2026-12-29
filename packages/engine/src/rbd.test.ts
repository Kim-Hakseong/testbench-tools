// The tests of Ram.Core (RbdGoldenVectorTests, RbdEvaluatorTests,
// ReliabilityMathTests, RbdModelTests, CalcTraceTests) carried over, at 1e-12,
// with values that can be checked by hand and an exhaustive state enumeration.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  RbdModelError, availabilityOf, availabilityTrace, describeTrace, equivalentMtbf, evaluateRbdAvailability,
  evaluateRbdReliability, failureRateFromMtbf, fixedBlock, flattenTrace, formatG6, formatProbability, kOutOfNGroup,
  kOutOfNIdentical, kOutOfNReliability, kOutOfNTrace, leafTrace, mtbfFromFailureRate, parallelGroup,
  parallelReliability, parallelTrace, rateBlock, rateTrace, rbdDescendants, rbdParent, rbdPath, reliabilityAtRate,
  seriesGroup, seriesReliability, seriesTrace, validateRbd, type RbdNode,
} from "./rbd";
import { analyseRbd, rbdNumber, type RbdDraftBlock, type RbdDraftGroup, type RbdDraftNode } from "./rbddraft";
import { RbdBoardError, boardFromMtbfProject } from "./rbdmtbf";

/** Within 1e-12 of the expected value. */
const near = (actual: number, expected: number) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1e-12);
const R = (node: RbdNode, t = 1000) => evaluateRbdReliability(node, t).value;
const fixed = fixedBlock;

describe("golden vector of Ram.Core", () => {
  it("series of 0.99 and a parallel pair of 0.90 is 0.9801", () => {
    near(R(seriesGroup("System", fixed("A", 0.99), parallelGroup("Redundant pair", fixed("B", 0.9), fixed("C", 0.9)))), 0.9801);
  });
});

describe("hand values", () => {
  it("2 of 3 at R = 0.9 is 0.972", () => {
    near(R(kOutOfNGroup("Voter", 2, fixed("U1", 0.9), fixed("U2", 0.9), fixed("U3", 0.9))), 0.972);
  });
  it("two blocks of A = 0.99 in parallel give 0.9999", () => {
    const pair = parallelGroup("Pair", rateBlock("A", 1 / 99, 1), rateBlock("B", 1 / 99, 1));
    const a = evaluateRbdAvailability(pair);
    near(a.value, 0.9999);
    near(a.complement, 0.0001);
  });
  it("2 of {0.9, 0.8, 0.7} is 0.398 + 0.504", () => {
    near(kOutOfNReliability(2, [0.9, 0.8, 0.7]), 0.902);
  });
  it("the example of the page", () => {
    const unit = (name: string, mtbf: number, mttr: number) => rateBlock(name, 1 / mtbf, mttr);
    const system = seriesGroup("System",
      parallelGroup("Power supplies", unit("PSU A", 100000, 8), unit("PSU B", 100000, 8)),
      kOutOfNGroup("Controllers", 2, unit("CPU 1", 50000, 4), unit("CPU 2", 50000, 4), unit("CPU 3", 50000, 4)),
      unit("Backplane", 1000000, 24));
    // Worked separately in Python with the closed forms.
    const r = evaluateRbdReliability(system, 8760);
    near(r.value, 0.916208528603609);
    expect(equivalentMtbf(r, 8760).value).toBeCloseTo(100101.37103276719, 6);
    const a = evaluateRbdAvailability(system);
    near(a.value, 0.9999759749817198);
    expect(a.complement * 8760 * 60).toBeCloseTo(12.62754960809902, 6);
  });
});

describe("evaluator, carried over", () => {
  it("a failure rate block is exponential and keeps its name", () => {
    const t = evaluateRbdReliability(rateBlock("Pump", 1e-4), 1000);
    near(t.value, Math.exp(-0.1));
    expect(t.label).toBe("Pump");
  });
  it("a fixed block reports its value", () => {
    const t = evaluateRbdReliability(fixed("Seal", 0.87), 1000);
    near(t.value, 0.87);
    expect(t.formula).toBe("R = fixed");
  });
  it("series, parallel and k of n", () => {
    near(R(seriesGroup("Chain", fixed("A", 0.9), fixed("B", 0.95))), 0.855);
    near(R(parallelGroup("Pair", fixed("A", 0.9), fixed("B", 0.95))), 0.995);
  });
  it("the trace mirrors the model", () => {
    const t = evaluateRbdReliability(seriesGroup("System", fixed("A", 0.99), parallelGroup("Pair", fixed("B", 0.9), fixed("C", 0.9))), 1000);
    expect(flattenTrace(t).map((x) => x.label)).toEqual(["System", "A", "Pair", "B", "C"]);
  });
  it("the mission time reaches every rate block", () => {
    near(R(seriesGroup("System", rateBlock("A", 1e-5), rateBlock("B", 2e-5)), 500), reliabilityAtRate(3e-5, 500));
  });
  it("refuses a negative mission time, an empty group and k above n", () => {
    expect(() => R(fixed("A", 0.9), -1)).toThrow(RangeError);
    expect(() => R(seriesGroup("Empty"))).toThrow(/Empty/);
    expect(() => R(kOutOfNGroup("Voter", 4, fixed("U1", 0.9), fixed("U2", 0.9)))).toThrow(RbdModelError);
  });
  it("series availability multiplies the blocks", () => {
    const single = availabilityOf(1000, 10);
    near(evaluateRbdAvailability(seriesGroup("System", rateBlock("A", 1e-3, 10), rateBlock("B", 1e-3, 10))).value, single * single);
  });
  it("a block that never fails is always available", () => {
    near(evaluateRbdAvailability(rateBlock("Ideal", 0)).value, 1);
  });
  it("availability refuses a fixed reliability", () => {
    expect(() => evaluateRbdAvailability(fixed("Seal", 0.9))).toThrow(/Seal/);
  });
  it("equivalent MTBF inverts the exponential model", () => {
    const m = equivalentMtbf(evaluateRbdReliability(rateBlock("A", 1e-4), 1000), 1000);
    expect(Math.abs(m.value - 10000)).toBeLessThanOrEqual(1e-9);
    expect(m.formula).toBe("MTBF_eq = -t / ln(Rs(t))");
  });
  it("equivalent MTBF of a perfect system is infinite", () => {
    expect(equivalentMtbf(evaluateRbdReliability(fixed("A", 1), 1000), 1000).value).toBe(Infinity);
  });
});

describe("mathematics, carried over", () => {
  it("exponential model", () => {
    near(reliabilityAtRate(1e-4, 0), 1);
    near(reliabilityAtRate(0, 1e6), 1);
    near(reliabilityAtRate(1e-3, 1000), Math.exp(-1));
    for (const [l, t] of [[-1e-6, 100], [1e-6, -1], [NaN, 100], [1e-6, NaN]]) expect(() => reliabilityAtRate(l!, t!)).toThrow(RangeError);
  });
  it("conversions refuse 0 and below", () => {
    for (const v of [0, -1, NaN]) {
      expect(() => mtbfFromFailureRate(v)).toThrow(RangeError);
      expect(() => failureRateFromMtbf(v)).toThrow(RangeError);
    }
  });
  it("series and parallel", () => {
    near(seriesReliability([0.87]), 0.87);
    expect(() => seriesReliability([])).toThrow(RangeError);
    expect(() => parallelReliability([])).toThrow(RangeError);
    for (const r of [-0.01, 1.01, NaN]) {
      expect(() => seriesReliability([0.9, r])).toThrow(RangeError);
      expect(() => parallelReliability([0.9, r])).toThrow(RangeError);
    }
    expect(parallelReliability([0.5, 0.6, 0.7])).toBeGreaterThanOrEqual(0.7);
  });
  it("k of n", () => {
    near(kOutOfNIdentical(3, 3, 0.9), seriesReliability([0.9, 0.9, 0.9]));
    near(kOutOfNIdentical(1, 3, 0.9), parallelReliability([0.9, 0.9, 0.9]));
    near(kOutOfNIdentical(2, 3, 0.9), kOutOfNReliability(2, [0.9, 0.9, 0.9]));
    for (const [k, n] of [[0, 3], [4, 3], [-1, 3], [1, 0]]) expect(() => kOutOfNIdentical(k!, n!, 0.9)).toThrow(RangeError);
    expect(() => kOutOfNReliability(4, [0.9, 0.8, 0.7])).toThrow(RangeError);
  });
  it("availability", () => {
    near(availabilityOf(1000, 0), 1);
    for (const [m, r] of [[0, 10], [-1, 10], [1000, -1], [NaN, 10], [1000, NaN]]) expect(() => availabilityOf(m!, r!)).toThrow(RangeError);
  });
});

describe("model, carried over", () => {
  const tree = () => seriesGroup("System", rateBlock("A", 1e-5, 4),
    kOutOfNGroup("Voter", 2, rateBlock("U1", 2e-5, 4), rateBlock("U2", 2e-5, 4), rateBlock("U3", 2e-5, 4)));

  it("refuses blank names and values out of range", () => {
    expect(() => fixed("  ", 0.9)).toThrow(RangeError);
    expect(() => fixed("A", 1.5)).toThrow(RangeError);
    expect(() => rateBlock("A", -1e-5)).toThrow(RangeError);
    expect(() => rateBlock("A", 1e-5, -1)).toThrow(RangeError);
  });
  it("finds nothing wrong with a good tree", () => expect(validateRbd(tree())).toEqual([]));
  it("reports an empty group with its path", () => {
    const [issue] = validateRbd(seriesGroup("System", parallelGroup("Pair")));
    expect(issue!.path).toBe("System / Pair");
    expect(issue!.message).toMatch(/at least one/);
  });
  it("reports k out of range", () => {
    const issues = validateRbd(seriesGroup("System", kOutOfNGroup("Voter", 5, fixed("U1", 0.9), fixed("U2", 0.9))));
    expect(issues).toHaveLength(1);
    expect(issues[0]!.code).toBe("k-range");
  });
  it("reports fixed blocks only for availability", () => {
    const root = seriesGroup("System", rateBlock("A", 1e-5), fixed("B", 0.9));
    expect(validateRbd(root)).toEqual([]);
    expect(validateRbd(root, true).map((i) => i.path)).toEqual(["System / B"]);
  });
  it("parents, order and paths", () => {
    const leaf = fixed("Leaf", 0.9);
    const inner = parallelGroup("Inner", leaf);
    const root = seriesGroup("Root", inner);
    expect(rbdParent(root, leaf)).toBe(inner);
    expect(rbdParent(root, inner)).toBe(root);
    expect(rbdParent(root, root)).toBeNull();
    expect(rbdPath(root, leaf)).toBe("Root / Inner / Leaf");
    expect(rbdDescendants(tree()).map((n) => n.name)).toEqual(["System", "A", "Voter", "U1", "U2", "U3"]);
    expect(rbdDescendants(tree()).filter((n) => n.kind === "block")).toHaveLength(4);
  });
});

describe("calculation steps, carried over", () => {
  const units = (r: number, ...names: string[]) => names.map((n) => leafTrace(n, "R", String(r), r));

  it("rate, series, parallel, k of n and availability", () => {
    const rate = rateTrace(1e-4, 1000, "Pump");
    expect([rate.label, rate.formula, rate.substitution, rate.inputs.length]).toEqual(["Pump", "R(t) = e^(-lambda*t)", "e^(-0.0001*1000)", 0]);

    const two = [leafTrace("A", "R", "0.9", 0.9), leafTrace("B", "R", "0.95", 0.95)];
    const s = seriesTrace(two, "Chain");
    near(s.value, 0.855);
    expect(s.inputs).toEqual(two);
    expect([s.formula, s.substitution]).toEqual(["Rs = prod(Ri)", "0.9 * 0.95"]);
    const p = parallelTrace(two, "Redundant pair");
    near(p.value, 0.995);
    expect([p.formula, p.substitution]).toEqual(["Rp = 1 - prod(1 - Ri)", "1 - (1 - 0.9) * (1 - 0.95)"]);

    const k = kOutOfNTrace(2, units(0.9, "U1", "U2", "U3"), "Voter");
    near(k.value, 0.972);
    expect(k.formula).toBe("Rk = P(at least 2 of 3 survive)");
    expect(k.inputs).toHaveLength(3);

    const a = availabilityTrace(1000, 10, "System");
    near(a.value, 1000 / 1010);
    expect([a.formula, a.substitution]).toEqual(["A = MTBF / (MTBF + MTTR)", "1000 / (1000 + 10)"]);
  });
  it("describes a nested trace as indented text", () => {
    const [a] = units(0.9, "A");
    const lines = describeTrace(seriesTrace([a!, parallelTrace(units(0.8, "B", "C"), "BC")], "Root")).split("\n");
    ["Root = ", "  A = ", "  BC = ", "    B = ", "    C = "].forEach((start, i) => expect(lines[i]!.startsWith(start)).toBe(true));
    expect(() => leafTrace(" ", "R", "0.9", 0.9)).toThrow(RangeError);
  });
  it("writes numbers as G6 and does not round a probability to 1", () => {
    expect([formatG6(0.0001), formatG6(1e-5), formatG6(1234567), formatG6(1000), formatG6(0.99009900990099)])
      .toEqual(["0.0001", "1E-05", "1.23457E+06", "1000", "0.990099"]);
    expect([formatProbability(1, 0), formatProbability(0.9999, 0.0001), formatProbability(1, 1e-27)])
      .toEqual(["1", "0.9999", "1 - 1E-27"]);
    expect(formatProbability(0.999999936, 6.4e-8)).toBe("0.999999936");
  });
});

describe("very reliable systems", () => {
  it("keeps the unreliability that 1 − R would lose", () => {
    const three = parallelGroup("P", rateBlock("A", 1e-9), rateBlock("B", 1e-9), rateBlock("C", 1e-9));
    const r = evaluateRbdReliability(three, 1);
    expect(r.value).toBe(1);
    const q = Math.pow(-Math.expm1(-1e-9), 3);
    expect(r.complement / q).toBeCloseTo(1, 12);
    expect(equivalentMtbf(r, 1).value * q).toBeCloseTo(1, 9);
  });
  it("gives no MTBF when R(t) has underflowed to 0", () => {
    expect(equivalentMtbf(evaluateRbdReliability(rateBlock("A", 1), 1000), 1000).value).toBeNaN();
  });
});

describe("against enumeration of every state", () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

  const works = (node: RbdNode, up: Map<RbdNode, boolean>): boolean => {
    if (node.kind === "block") return up.get(node)!;
    const n = node.items.filter((c) => works(c, up)).length;
    return n >= (node.kind === "series" ? node.items.length : node.kind === "parallel" ? 1 : node.k);
  };

  it("agrees on 200 random nested diagrams of up to 12 blocks", () => {
    for (let trial = 0; trial < 200; trial++) {
      let left = 2 + Math.floor(random() * 11);
      const grow = (depth: number): RbdNode => {
        if (left <= 1 || depth > 3 || (depth > 0 && random() < 0.35)) {
          left--;
          return fixed("b", Math.round(random() * 1000) / 1000);
        }
        const items = Array.from({ length: 1 + Math.floor(random() * 3) }, () => grow(depth + 1));
        const kind = Math.floor(random() * 3);
        return kind === 0 ? seriesGroup("s", ...items) : kind === 1 ? parallelGroup("p", ...items)
          : kOutOfNGroup("k", 1 + Math.floor(random() * items.length), ...items);
      };
      const root = grow(0);
      const blocks = rbdDescendants(root).filter((n) => n.kind === "block");
      let ok = 0;
      let failed = 0;
      for (let state = 0; state < 1 << blocks.length; state++) {
        let p = 1;
        const up = new Map(blocks.map((b, i) => {
          const on = (state >> i & 1) === 1;
          p *= on ? (b as { reliability: number }).reliability : 1 - (b as { reliability: number }).reliability;
          return [b, on] as const;
        }));
        if (works(root, up)) ok += p;
        else failed += p;
      }
      const t = evaluateRbdReliability(root, 0);
      expect(Math.abs(t.value - ok)).toBeLessThan(1e-12);
      expect(Math.abs(t.complement - failed)).toBeLessThan(1e-12);
    }
  });
});

describe("the diagram as typed", () => {
  let id = 0;
  const block = (name: string, data: RbdDraftBlock["data"], value: string, mttr = ""): RbdDraftBlock => ({ id: ++id, kind: "block", name, data, value, mttr });
  const group = (kind: RbdDraftGroup["kind"], name: string, items: RbdDraftNode[], k = "1"): RbdDraftGroup => ({ id: ++id, kind, name, k, items });

  it("reads plain numbers only", () => {
    expect([rbdNumber("1e-5"), rbdNumber(" 100 "), rbdNumber(".5")]).toEqual([1e-5, 100, 0.5]);
    for (const bad of ["", "1,000", "0x10", "-1", "5 h", "Infinity"]) expect(rbdNumber(bad)).toBeNaN();
  });
  it("takes MTBF and every failure rate unit to the same block", () => {
    for (const [data, value] of [["mtbf", "10000"], ["rate", "1e-4"], ["fpmh", "100"], ["fit", "100000"]] as const) {
      const a = analyseRbd(block("A", data, value, "10"), 1000);
      near(a.reliability!.value, Math.exp(-0.1));
      near(a.availability!.value, 10000 / 10010);
    }
  });
  it("calculates reliability but not availability without an MTTR or with a fixed block", () => {
    const fixedOne = block("Seal", "r", "0.9");
    const bare = block("Fan", "mtbf", "1000");
    const a = analyseRbd(group("series", "System", [fixedOne, bare]), 100);
    near(a.reliability!.value, 0.9 * Math.exp(-0.1));
    expect(a.availability).toBeNull();
    expect(a.issues.map((i) => [i.path, i.code, i.scope])).toEqual([
      ["System / Seal", "fixed-availability", "availability"], ["System / Fan", "no-mttr", "availability"],
    ]);
    expect(a.values.get(bare.id)!.r).toBe(Math.exp(-0.1));
  });
  it("calculates nothing while a value is missing or unreadable, and says where", () => {
    const a = analyseRbd(group("series", "System", [
      block("A", "mtbf", ""), block("B", "mtbf", "0"), block("C", "r", "1.2"), block("D", "fit", "x"),
      group("parallel", "E", []), group("koon", "F", [block("G", "r", "1")], "2"), group("koon", "H", [block("I", "r", "1")], "1.5"),
    ]), 100);
    expect([a.reliability, a.mtbf, a.availability, a.values.size]).toEqual([null, null, null, 0]);
    expect(a.issues.filter((i) => i.scope === "all").map((i) => `${i.path}:${i.code}`)).toEqual([
      "System / A:no-value", "System / B:bad-mtbf", "System / C:bad-r", "System / D:bad-rate", "System / H:bad-k",
      "System / E:empty-group", "System / F:k-range",
    ]);
  });
  it("lists an unreadable MTTR once and still gives reliability", () => {
    const a = analyseRbd(block("A", "mtbf", "1000", "soon"), 100);
    expect(a.issues.map((i) => i.code)).toEqual(["bad-mttr"]);
    expect(a.availability).toBeNull();
    expect(a.reliability).not.toBeNull();
  });
  it("needs a time for reliability only", () => {
    const a = analyseRbd(block("A", "mtbf", "1000", "1"), NaN);
    expect(a.reliability).toBeNull();
    expect(a.availability).not.toBeNull();
    expect(analyseRbd(block("A", "mtbf", "1000"), 0).mtbf).toBeNull();
  });
  it("handles 5 levels and 200 blocks", () => {
    let node: RbdDraftNode = group("parallel", "L5", [block("x", "mtbf", "1000", "1")]);
    for (let level = 4; level >= 1; level--) {
      node = group("series", `L${level}`, [node, ...Array.from({ length: level === 1 ? 49 : 50 }, (_, i) => block(`b${level}-${i}`, "mtbf", "1000000", "1"))]);
    }
    const a = analyseRbd(node, 100);
    expect(a.issues).toEqual([]);
    near(a.reliability!.value, Math.exp(-(199 * 100e-6 + 0.1)));
  });
});

describe("a board from the MTBF calculator", () => {
  const sample = readFileSync(new URL("../../../apps/web/public/samples/mtbf-sample-board.json", import.meta.url), "utf8");

  it("takes the sample board's failure rate", () => {
    const board = boardFromMtbfProject(sample);
    expect(1e6 / board.fpmh).toBeCloseTo(20119.39, 2);
    expect(board.title).toBe("Sample board: 24 V isolated I/O controller");
    expect(board.environment).toBe("GF Ground Fixed");
    expect(board.leftOut).toBe(0);
  });
  it("says why a file is not taken", () => {
    const problem = (text: string) => {
      try {
        boardFromMtbfProject(text);
      } catch (e) {
        return (e as RbdBoardError).problem;
      }
      return "taken";
    };
    const project = JSON.parse(sample);
    expect(problem("{}")).toBe("not-project");
    expect(problem(JSON.stringify({ ...project, lines: [] }))).toBe("nothing-counted");
    expect(problem(JSON.stringify({ ...project, lines: [{ ...project.lines[0], fit: "" }] }))).toBe("has-errors");
  });
});
