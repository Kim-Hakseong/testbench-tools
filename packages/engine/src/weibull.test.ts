import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  LIFE_UNIT_LIMIT, aic, bLife, bLifeBounds, fisherBounds, fitLognormal, fitWeibull, gamma, isFit, lifeSummary, lognormalBLife, meanLife,
  medianRanks, normalCdf, normalInv, paperY, parseLifeData, reliabilityAt, reliabilityBounds, weibullPaper,
  type FitMethod, type LifeRow, type WeibullFit,
} from "./weibull";

const vectors = JSON.parse(readFileSync(new URL("../vectors/weibull.json", import.meta.url), "utf8"));

const rowsOf = (failures: number[], suspensions: number[] = []): LifeRow[] => [
  ...failures.map((time) => ({ time, failed: true, qty: 1 })),
  ...suspensions.map((time) => ({ time, failed: false, qty: 1 })),
];

const fit = (rows: LifeRow[], method: FitMethod = "mle", three = false): WeibullFit => {
  const f = fitWeibull(rows, method, three);
  if (!isFit(f)) throw new Error(f.issue);
  return f;
};

/** Relative difference. */
const near = (actual: number, expected: number, tolerance: number) =>
  expect(Math.abs(actual - expected) / Math.abs(expected), `${actual} vs ${expected}`).toBeLessThan(tolerance);

// NIST/SEMATECH e-Handbook 8.4.1.3: ten failures, ten units removed unfailed at 500 h.
const NIST = `Time,Censored,Frequency
54,0,1
187,0,1
216,0,1
240,0,1
244,0,1
335,0,1
361,0,1
373,0,1
375,0,1
386,0,1
500,1,10`;

describe("NIST e-Handbook 8.4.1.3", () => {
  const { rows, problems } = parseLifeData(NIST);
  const f = fit(rows);

  it("reads the table as printed", () => {
    expect(problems).toEqual([]);
    expect(lifeSummary(rows)).toEqual({ failures: 10, suspensions: 10, failureTimes: 10, first: 54, last: 500 });
  });

  it("gives the printed estimates", () => {
    expect(f.beta.toFixed(4)).toBe("1.7208");
    expect(f.eta.toFixed(3)).toBe("606.528"); // printed as 606.5280
    // The maximum itself, solved separately at 40 digits: 606.52755800357.
    expect(f.eta.toFixed(4)).toBe("606.5276");
    near(f.beta, 1.7207972608014, 1e-11);
    near(f.eta, 606.52755800357, 1e-11);
  });

  it("gives the printed log-likelihood, AIC, lognormal AIC and mean life", () => {
    expect(f.logLik.toFixed(3)).toBe("-75.135");
    expect(aic(f.logLik, 2).toFixed(2)).toBe("154.27");
    expect(aic(fitLognormal(rows)!.logLik, 2).toFixed(2)).toBe("154.39");
    expect(meanLife(f).toFixed(1)).toBe("540.7"); // printed 540.737, from rounded estimates
  });
});

describe("against reliability and WeibullR", () => {
  for (const [name, set] of Object.entries<any>(vectors.sets)) {
    const rows = rowsOf(set.failures, set.suspensions);

    it(`${name}: maximum likelihood and both rank regressions`, () => {
      for (const method of ["mle", "rrx", "rry"] as const) {
        const f = fit(rows, method);
        near(f.beta, set[method].beta, method === "mle" ? 3e-6 : 1e-9);
        near(f.eta, set[method].eta, method === "mle" ? 3e-6 : 1e-9);
      }
      near(fit(rows).logLik, set.logLik, 1e-9);
    });

    it(`${name}: Fisher matrix bounds at 90 and 95 %`, () => {
      const f = fit(rows);
      for (const c of [90, 95]) {
        const b = fisherBounds(rows, f, c / 100)!;
        const want = set[`ci${c}`];
        b.beta.forEach((v, i) => near(v, want.beta[i], 1e-5));
        b.eta.forEach((v, i) => near(v, want.eta[i], 1e-5));
        for (const [p, key] of [[0.01, "b1"], [0.1, "b10"]] as const) {
          const [lo, hi] = bLifeBounds(f, b, p);
          [lo, bLife(f, p), hi].forEach((v, i) => near(v, want[key][i], 1e-5));
        }
      }
    });

    it(`${name}: lognormal`, () => {
      const ln = fitLognormal(rows)!;
      near(ln.mu, set.lognormal.mu, 2e-5);
      near(ln.sigma, set.lognormal.sigma, 3e-4);
      expect(ln.logLik).toBeGreaterThan(set.lognormal.logLik - 1e-6);
    });

    if (set.threeParameter) {
      it(`${name}: three parameters`, () => {
        const f = fit(rows, "mle", true);
        near(f.gamma, set.threeParameter.gamma, 1e-4);
        near(f.beta, set.threeParameter.beta, 1e-4);
        near(f.eta, set.threeParameter.eta, 1e-4);
      });
    }
  }
});

describe("ranks with suspensions", () => {
  it("adjusts the rank after a suspension (worked by hand)", () => {
    // n = 3: rank 1, then 1 + (3 + 1 − 1) / (1 + 1) = 2.5.
    const r = medianRanks([{ time: 30, failed: true, qty: 1 }, { time: 20, failed: false, qty: 1 }, { time: 10, failed: true, qty: 1 }]);
    expect(r.map((p) => p.rank)).toEqual([1, 2.5]);
    near(r[1]!.f, (2.5 - 0.3) / 3.4, 1e-15);
  });

  it("puts failures before suspensions at the same time, as WeibullR does", () => {
    const rows = rowsOf([10, 20, 20, 30, 40, 40], [20, 30, 30, 50, 50]);
    const r = medianRanks(rows);
    [1, 2, 3, 4.125, 5.7, 7.275].forEach((v, i) => near(r[i]!.rank, v, 1e-12));
    near(r[3]!.f, 0.335526315789, 1e-10);
    const x = fit(rows, "rrx");
    near(x.beta, 1.893649693, 1e-9);
    near(x.eta, 45.59886944, 1e-9);
    const y = fit(rows, "rry");
    near(y.beta, 1.806602038, 1e-9);
    near(y.eta, 47.02929102, 1e-9);
  });

  it("gives the same answer for a quantity and for repeated lines", () => {
    const grouped = parseLifeData("10,F,3\n25,S,2\n40,F,2").rows;
    const single = rowsOf([10, 10, 10, 40, 40], [25, 25]);
    for (const m of ["mle", "rrx", "rry"] as const) {
      near(fit(grouped, m).beta, fit(single, m).beta, 1e-12);
      near(fit(grouped, m).eta, fit(single, m).eta, 1e-12);
    }
  });
});

describe("where there is no estimate", () => {
  it("says so instead of inventing one", () => {
    expect(fitWeibull(rowsOf([100], [200]), "mle")).toEqual({ issue: "few" });
    expect(fitWeibull(rowsOf([], [200, 300]), "rrx")).toEqual({ issue: "few" });
    // Every failure at the last time: the likelihood has no maximum.
    expect(fitWeibull(rowsOf([100, 100], [50]), "mle")).toEqual({ issue: "same" });
    expect(fitWeibull(rowsOf([100, 100]), "rrx")).toEqual({ issue: "same" });
    expect(fitWeibull(rowsOf([10, 20], [30]), "mle", true)).toEqual({ issue: "same" });
  });

  it("refuses a three parameter fit that only climbs towards the first failure", () => {
    const { failures, suspensions } = vectors.sets.automotive;
    expect(fitWeibull(rowsOf(failures, suspensions), "mle", true)).toEqual({ issue: "noMaximum" });
  });

  it("keeps γ at 0 when the data ask for no failure-free time", () => {
    const { failures, suspensions } = vectors.sets.nist;
    expect(fit(rowsOf(failures, suspensions), "rrx", true).gamma).toBe(0);
  });

  it("gives no Fisher bounds to rank regression or three parameters", () => {
    const rows = rowsOf(vectors.sets.mileage.failures);
    expect(fisherBounds(rows, fit(rows, "rrx"), 0.9)).toBeNull();
    expect(fisherBounds(rows, fit(rows, "mle", true), 0.9)).toBeNull();
  });
});

describe("values read from a fit", () => {
  const f: WeibullFit = { method: "mle", beta: 2, eta: 1000, gamma: 100, logLik: 0 };

  it("B life, reliability and mean with a failure-free time", () => {
    near(bLife(f, 1 - Math.exp(-1)), 1100, 1e-12);
    expect(reliabilityAt(f, 50)).toBe(1);
    near(reliabilityAt(f, 1100), Math.exp(-1), 1e-12);
    near(meanLife(f), 100 + 1000 * Math.sqrt(Math.PI) / 2, 1e-10);
  });

  it("reliability at a time and its bounds", () => {
    const rows = rowsOf(vectors.sets.nist.failures, vectors.sets.nist.suspensions);
    const m = fit(rows);
    const b = fisherBounds(rows, m, 0.9)!;
    // reliability 0.9.0, bounds on reliability at t = 200.
    near(reliabilityAt(m, 200), 0.8622479598446953, 1e-7);
    const [lo, hi] = reliabilityBounds(m, b, 200);
    near(lo, 0.7106266090695812, 1e-6);
    near(hi, 0.9377194967460913, 1e-6);
    const [lo95, hi95] = reliabilityBounds(m, fisherBounds(rows, m, 0.95)!, 200);
    near(lo95, 0.6697386115351006, 1e-6);
    near(hi95, 0.9466759765986337, 1e-6);
  });

  it("special functions", () => {
    near(gamma(5), 24, 1e-12);
    near(gamma(0.5), Math.sqrt(Math.PI), 1e-12);
    near(normalCdf(1.959963984540054), 0.975, 1e-12);
    near(normalInv(0.975), 1.959963984540054, 1e-12);
    near(normalInv(0.95), 1.6448536269514722, 1e-12);
    near(normalInv(0.001), -3.090232306167813, 1e-12);
    near(lognormalBLife({ mu: Math.log(100), sigma: 1, logLik: 0 }, 0.5), 100, 1e-12);
  });
});

describe("probability paper", () => {
  const size = { width: 800, height: 520, left: 60, right: 20, top: 20, bottom: 50 };
  // Five units that lie exactly on a Weibull line at Bernard's positions.
  const exact = rowsOf([1, 2, 3, 4, 5].map((i) => 500 * (-Math.log(1 - (i - 0.3) / 5.4)) ** (1 / 2.5)));

  it("recovers the line that the points were placed on, and draws it through them", () => {
    const f = fit(exact, "rrx");
    near(f.beta, 2.5, 1e-12);
    near(f.eta, 500, 1e-12);
    const paper = weibullPaper(exact, f, null, size);
    const [a, b] = paper.line as [{ x: number; y: number }, { x: number; y: number }];
    for (const p of paper.points) {
      const onLine = a.y + ((p.x - a.x) / (b.x - a.x)) * (b.y - a.y);
      expect(onLine).toBeCloseTo(p.y, 8);
    }
    // At t = η the line stands at 63.2 %.
    const atEta = a.y + ((paper.x(500) - a.x) / (b.x - a.x)) * (b.y - a.y);
    expect(atEta).toBeCloseTo(paper.y(1 - Math.exp(-1)), 8);
  });

  it("rules the height in ln(−ln(1 − F)) and the width in ln t", () => {
    const paper = weibullPaper(exact, fit(exact, "rrx"), null, size);
    const tick = (p: number) => paper.yTicks.find((t) => t.percent === p)!.y;
    near((tick(10) - tick(1)) / (tick(50) - tick(10)), (paperY(0.1) - paperY(0.01)) / (paperY(0.5) - paperY(0.1)), 1e-12);
    expect(paper.yTicks[0]!.percent).toBeLessThanOrEqual(1);
    expect(paper.yTicks[paper.yTicks.length - 1]!.percent).toBeGreaterThanOrEqual(99);
    near(paper.x(400) - paper.x(200), paper.x(200) - paper.x(100), 1e-9);
    expect(paper.xTicks.length).toBeGreaterThanOrEqual(3);
    for (const t of [...paper.xTicks]) {
      expect(t.x).toBeGreaterThanOrEqual(paper.plot.x0);
      expect(t.x).toBeLessThanOrEqual(paper.plot.x1);
    }
    for (const p of paper.points) {
      expect(p.x).toBeGreaterThan(paper.plot.x0);
      expect(p.x).toBeLessThan(paper.plot.x1);
      expect(p.y).toBeGreaterThan(paper.plot.y0);
      expect(p.y).toBeLessThan(paper.plot.y1);
    }
  });

  it("has marks on a narrow range too, and bounds on either side of the line", () => {
    const rows = rowsOf([990, 1000, 1005, 1010, 1020]);
    const f = fit(rows);
    const paper = weibullPaper(rows, f, fisherBounds(rows, f, 0.9), size);
    expect(paper.xTicks.length).toBeGreaterThanOrEqual(3);
    expect(paper.lower.length).toBe(61);
    paper.lower.forEach((p, i) => expect(p.x).toBeLessThan(paper.upper[i]!.x));
  });
});

describe("reading data", () => {
  const read = (text: string) => parseLifeData(text).rows.map((r) => [r.time, r.failed, r.qty]);

  it("takes times with marks and quantities, by comma, tab, semicolon or space", () => {
    expect(read("54\n500+\n500 S 10\n187,F\n200;s;2\n300\t3\n400, 2, suspended\n# note\n\n60 고장\n70 중단 4")).toEqual([
      [54, true, 1], [500, false, 1], [500, false, 10], [187, true, 1], [200, false, 2], [300, true, 3], [400, false, 2], [60, true, 1], [70, false, 4],
    ]);
  });

  it("takes columns named by a header, in any order", () => {
    expect(read("Serial,State,Hours (h)\nA1,F,10\nA2,S,20")).toEqual([[10, true, 1], [20, false, 1]]);
    expect(parseLifeData("Serial,State,Hours (h)\nA1,F,10").ignored).toEqual(["Serial"]);
    expect(read("시간\t중단\t수량\n10\t0\t2\n20\t1\t3")).toEqual([[10, true, 2], [20, false, 3]]);
    expect(read("time,failed\n10,1\n20,0")).toEqual([[10, true, 1], [20, false, 1]]);
    expect(read("Failure time\n10\n20+")).toEqual([[10, true, 1], [20, false, 1]]);
  });

  it("reports a line it cannot read and never guesses what 0 and 1 mean", () => {
    const codes = (text: string) => parseLifeData(text).problems.map((p) => [p.line, p.code]);
    expect(codes("54,0,1")).toEqual([[1, "columns"]]);
    expect(codes("10\n54h\n-3\n0")).toEqual([[2, "time"], [3, "time"], [4, "time"]]);
    expect(codes("54h")).toEqual([[1, "time"]]);
    expect(codes("10 X\n20 F 1.5\n30,0\n40 F S\n1 2 3 4\n50+ F")).toEqual([[1, "status"], [2, "qty"], [3, "qty"], [4, "qty"], [5, "columns"], [6, "status"]]);
    expect(codes("time,status\n10,1")).toEqual([[2, "status"]]);
    expect(codes("time,failed\n10,")).toEqual([[2, "status"]]);
    expect(codes("serial,state\n10,F")).toEqual([[1, "header"]]);
    expect(codes(`10 F ${LIFE_UNIT_LIMIT}\n11`)).toEqual([[2, "tooMany"]]);
    // A thousands separator in a tab separated sheet is not split into two numbers.
    expect(codes("1,200\tF")).toEqual([[1, "time"]]);
  });
});
