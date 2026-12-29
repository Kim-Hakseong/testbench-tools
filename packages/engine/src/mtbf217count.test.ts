import { describe, expect, it } from "vitest";
import { MTBF217_ENVIRONMENTS, mtbf217Family, mtbf217Part } from "./mtbf217";
import { MTBF217_COUNT_TYPES, mtbf217Count, mtbf217CountType } from "./mtbf217count";
import second from "../vectors/mtbf217count-reread.json";

describe("MIL-HDBK-217F Appendix A, parts count", () => {
  it("the table and its second reading agree in every cell", () => {
    let row = 0;
    let cells = 0;
    for (const page of second.pages) {
      expect(page.columns.length).toBe(MTBF217_ENVIRONMENTS.length);
      const columns = page.columns.map((c) => c.split(" "));
      for (let i = 0; i < columns[0]!.length; i++, row++) {
        const type = MTBF217_COUNT_TYPES[row]!;
        expect(type.page, type.id).toBe(page.page);
        columns.forEach((c, env) => {
          expect(type.rates[env], `${type.id} ${MTBF217_ENVIRONMENTS[env]}`).toBe(c[i] === "*" ? null : Number(c[i]));
          cells++;
        });
      }
    }
    expect(row).toBe(MTBF217_COUNT_TYPES.length);
    expect(cells).toBe(207 * 14);
  });

  it("microcircuits equal the part stress models with the appendix's defaults", () => {
    // Page A-2 and A-3: junction temperature by environment, class B, two years or more in production.
    const tj = [50, 60, 65, 60, 65, 75, 75, 90, 90, 75, 50, 65, 75, 60];
    let rows = 0;
    for (const type of MTBF217_COUNT_TYPES.filter((t) => t.stress.startsWith("ic-") || t.stress.startsWith("memory-"))) {
      const c1 = Object.keys(mtbf217Family(type.stress)!.factors.find((f) => f.name === "C1")!.levels!);
      const stem = type.id.replace(/-[^-]+$/, "");
      const size = MTBF217_COUNT_TYPES.filter((o) => o.id.replace(/-[^-]+$/, "") === stem).findIndex((o) => o.id === type.id);
      const pins = Number(/\((\d+) pin\)/.exec(type.name)![1]);
      MTBF217_ENVIRONMENTS.forEach((env, i) => {
        const r = mtbf217Part({
          family: type.stress,
          levels: { C1: c1[size]!, C2: "Hermetic DIP solder or weld seal PGA SMT", piQ: "Class B", piE: env },
          values: { piT: tj[i]!, C2: pins, piL: 2 },
        });
        if (!r.ok) throw new Error(`${type.id}: ${r.error}`);
        // Two printed significant figures.
        expect(Math.abs(type.rates[i]! / r.fpmh - 1), `${type.id} ${env} ${type.rates[i]} ${r.fpmh}`).toBeLessThan(0.07);
      });
      rows++;
    }
    expect(rows).toBe(50);
  });

  it("multiplies the generic rate by the quality factor", () => {
    expect(mtbf217Count("res-rm", "GF Ground Fixed", "Commercial or unknown")).toEqual({ ok: true, fpmh: 0.16, lambdaG: 0.016, piQ: 10, page: "A-7" });
    expect(mtbf217Count("diode-switching", "GB Ground Benign", "Plastic")).toMatchObject({ lambdaG: 0.00094, piQ: 8 });
    expect(mtbf217CountType("cap-cdr")!.defaultQuality).toBe("Commercial or unknown");
    expect(mtbf217CountType("opto-led")!.rates[13]).toBe(0.28);
  });

  it("refuses what the handbook does not give", () => {
    expect(mtbf217Count("motor", "CL Cannon Launch", "No quality factor").ok).toBe(false);
    expect(mtbf217Count("res-rm", "GF Ground Fixed", "Plastic").ok).toBe(false);
    expect(mtbf217Count("nope", "GF Ground Fixed", "M").ok).toBe(false);
    expect(mtbf217Count("res-rm", "nowhere", "M").ok).toBe(false);
  });

  it("every part stress family a row points to exists", () => {
    for (const t of MTBF217_COUNT_TYPES) if (t.stress) expect(mtbf217Family(t.stress), t.id).toBeDefined();
    expect(new Set(MTBF217_COUNT_TYPES.map((t) => t.id)).size).toBe(MTBF217_COUNT_TYPES.length);
  });
});
