import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import vectors from "../vectors/mdb.json";
import { cellMatches, compareCells, dateFromDays, MdbDate, MdbDecimal, MdbError, MdbReader, mdbText, type MdbCell } from "./mdb";
import { mdbFileName, mdbToCsv } from "./mdbexport";
import { queryToSql } from "./mdbquery";

const load = (path: string): Uint8Array => new Uint8Array(readFileSync(new URL(path, import.meta.url)));
const files = Object.fromEntries(Object.keys(vectors.files).map((f) => [f, load(`../vectors/mdb/${f}`)]));
const shop = load("../../../apps/web/public/samples/sample-shop.accdb");

const table = (db: MdbReader, name: string): number => db.tables.findIndex((t) => t.name === name);
const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const keep = (b: Uint8Array) => b;
const join = (parts: Uint8Array[]) => new Uint8Array(parts.flatMap((p) => [...p]));

/** Our cell written the way the tool that made the vectors prints it. */
function asVector(v: MdbCell, type: string): string | null {
  if (v === null) return null;
  if (v instanceof MdbDate) return new Date(v.ms).toISOString();
  const s = mdbText(v);
  return /^(Double|Single|Currency)$/.test(type) && !s.includes(".") ? `${s}.0` : s;
}

function find(data: Uint8Array, needle: Uint8Array, from = 0): number {
  for (let i = from; i <= data.length - needle.length; i++) if (needle.every((b, k) => data[i + k] === b)) return i;
  throw new Error("not found");
}

/** Changes bytes of the coded header by what they should differ by. */
function patchHeader(data: Uint8Array, at: number, change: number): Uint8Array {
  const out = data.slice();
  out[at] = out[at]! ^ (change & 0xff);
  out[at + 1] = out[at + 1]! ^ (change >> 8);
  return out;
}

describe("reading, against the golden vectors", () => {
  for (const [file, want] of Object.entries(vectors.files)) {
    it(file, () => {
      const db = MdbReader.open(files[file]!);
      expect(db.format).toBe(want.format);
      expect(db.tables.map((t) => t.name)).toEqual(Object.keys(want.tables));
      for (const [i, t] of Object.values(want.tables).entries()) {
        const { columns } = db.tables[i]!;
        expect(columns.map((c) => `${c.name}:${c.type}${c.isPrimaryKey ? "*" : ""}`).join(" | ")).toBe(t.schema);
        expect(db.rowCount(i)).toBe(t.rows.length);
        expect(db.rows(i, 0, 1000).map((r) => r.map((v, k) => asVector(v, columns[k]!.type)))).toEqual(t.rows);
      }
      expect(Object.fromEntries(db.queries.map((q) => [q.name, q.sql]))).toEqual(want.queries);
    });
  }

  it("does not change the bytes it is given", () => {
    const copy = shop.slice();
    MdbReader.open(copy);
    expect(copy.every((b, i) => b === shop[i])).toBe(true);
  });

  it("reads the same through a source that hands out small pieces", () => {
    const db = MdbReader.open({ size: shop.length, read: (at, n) => shop.slice(at, at + n) });
    expect(db.tables.map((t, i) => [t.name, db.rowCount(i)])).toEqual([["Customers", 120], ["Orders", 1850], ["Products", 10], ["Suppliers", 5]]);
  });
});

describe("Jet 3 text", () => {
  // "abcdefg" in Table1 of an Access 97 file, replaced by seven bytes of another code page.
  const withPage = (codepage: number, bytes: number[]) => {
    const data = patchHeader(files["testV1997.mdb"]!, 0x3c, 1252 ^ codepage);
    data.set(bytes, find(data, latin1("abcdefg"), 2048 * 3));
    const db = MdbReader.open(data);
    return { text: db.rows(0, 0, 9).map((r) => r[0]), warnings: db.warnings.map((w) => w.code) };
  };
  it("follows the code page of the database", () => {
    expect(withPage(949, [0xc7, 0xd1, 0xb1, 0xdb, 0x31, 0x32, 0x33])).toEqual({ text: ["a", "한글123"], warnings: [] });
    expect(withPage(932, [0x93, 0xfa, 0x96, 0x7b, 0x31, 0x32, 0x33])).toEqual({ text: ["a", "日本123"], warnings: [] });
    expect(withPage(1251, [0xcc, 0xe8, 0xf0, 0x31, 0x32, 0x33, 0x34])).toEqual({ text: ["a", "Мир1234"], warnings: [] });
  });
  it("says so when a browser cannot convert the code page", () => {
    expect(withPage(737, [...latin1("abcdefg")])).toEqual({ text: ["a", "abcdefg"], warnings: ["codepage"] });
  });
});

describe("exact values", () => {
  it("keeps currency digits that a double would merge", () => {
    // 900719925474.0002 and .0003 are the same double.
    const data = shop.slice();
    const db = MdbReader.open(shop);
    const i = table(db, "Products");
    const prices = db.rows(i, 0, 2).map((r) => (r[2] as MdbDecimal).unscaled);
    const le = (v: bigint) => Uint8Array.from({ length: 8 }, (_, k) => Number((v >> BigInt(8 * k)) & 255n));
    const wanted = [9007199254740002n, 9007199254740003n];
    expect(Number(wanted[0]) / 1e4).toBe(Number(wanted[1]) / 1e4);
    prices.forEach((p, k) => data.set(le(wanted[k]!), find(data, le(p), 8192)));
    expect(MdbReader.open(data).rows(i, 0, 2).map((r) => mdbText(r[2]!))).toEqual(["900719925474.0002", "900719925474.0003"]);
  });
  it("writes decimals without an exponent or trailing zeros", () => {
    expect(["1", "10", "-5", "0", "123456789012345678901234567890"].map((v) => String(new MdbDecimal(BigInt(v), 10))))
      .toEqual(["0.0000000001", "0.000000001", "-0.0000000005", "0", "12345678901234567890.123456789"]);
    expect(String(new MdbDecimal(100n, 0))).toBe("100");
    expect(String(new MdbDecimal(1000000n, 4))).toBe("100");
  });
  it("counts the time of day forward before 1899-12-30", () => {
    expect([-1.25, 0.5, 2, 43831.999988425926].map((d) => String(dateFromDays(d))))
      .toEqual(["1899-12-29 06:00:00", "1899-12-30 12:00:00", "1900-01-01", "2020-01-01 23:59:59"]);
    expect(dateFromDays(NaN)).toBeNull();
    expect(String(new MdbDate(0, 1234))).toBe("1970-01-01 00:00:00.0001234");
  });
});

describe("sorting and filtering", () => {
  const db = MdbReader.open(shop);
  const orders = table(db, "Orders");
  const total = db.tables[orders]!.columns.findIndex((c) => c.name === "Total");
  const all = db.rows(orders, 0, 5000);

  it("sorts by value, both ways, and pages through the result", () => {
    const up = db.rows(orders, 0, 5000, { column: total, descending: false }).map((r) => Number(r[total]));
    expect(up).toEqual(all.map((r) => Number(r[total])).sort((a, b) => a - b));
    const down = db.rows(orders, 10, 5, { column: total, descending: true }).map((r) => Number(r[total]));
    expect(down).toEqual(up.reverse().slice(10, 15));
  });
  it("filters by one column or any", () => {
    const over = db.rowCount(orders, [{ column: total, op: "greater", value: "1000" }]);
    expect(over).toBe(all.filter((r) => Number(r[total]) > 1000).length);
    expect(over).toBeGreaterThan(0);
    const customers = table(db, "Customers");
    const people = db.rows(customers, 0, 500);
    expect(db.rowCount(customers, [{ column: -1, op: "contains", value: "NORWAY" }])).toBe(people.filter((r) => r.some((v) => mdbText(v).toLowerCase().includes("norway"))).length);
  });
  it("compares cells of every kind", () => {
    const day = dateFromDays(43831.5);
    expect(cellMatches(day, "equals", "2020-01-01")).toBe(true);
    expect(cellMatches(day, "greater", "2020-01-01 11:00")).toBe(true);
    expect(cellMatches(true, "equals", "Yes")).toBe(true);
    expect(cellMatches(false, "equals", "yes")).toBe(false);
    expect(cellMatches(2n ** 62n, "equals", "4611686018427387904")).toBe(true);
    expect(cellMatches(2n ** 62n, "equals", "4611686018427387905")).toBe(false);
    expect(cellMatches("Item 10", "greater", "item 9")).toBe(true);
    expect(cellMatches("Item 10", "equals", "ITEM 10")).toBe(true);
    expect(cellMatches(null, "empty", "")).toBe(true);
    expect(cellMatches(5, "equals", "")).toBe(false);
    expect(["b", null, "a10", "a9"].sort((a, b) => compareCells(a, b))).toEqual([null, "a9", "a10", "b"]);
  });
});

describe("saved queries", () => {
  it("does not invent SQL for a kind it does not know", () => {
    expect(queryToSql([], 0x90)).toBeNull();
  });
});

describe("export", () => {
  const db = MdbReader.open(shop);
  const text = (parts: Uint8Array[]) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(join(parts));

  it("writes CSV with quotes only where they are needed", () => {
    const products = table(db, "Products");
    const lines = text(mdbToCsv(db, products, null, [], { keep })).split("\r\n");
    expect(lines[0]).toBe("\ufeffID,Product,Price,In stock,Discontinued");
    expect(lines.length).toBe(1 + 10 + 1);
    expect(lines[1]).toBe(db.rows(products, 0, 1)[0]!.map(mdbText).join(","));
    const some = mdbToCsv(db, products, { column: 2, descending: true }, [{ column: 2, op: "less", value: "100" }], { keep });
    expect(text(some).split("\r\n").length - 2).toBe(db.rowCount(products, [{ column: 2, op: "less", value: "100" }]));
  });

  it("makes names a file system accepts", () => {
    expect(["a/b", ".x", "", "ok"].map(mdbFileName)).toEqual(["a_b", "_.x", "_", "ok"]);
  });
});

describe("files that are not what they should be", () => {
  const code = (data: Uint8Array) => {
    try {
      MdbReader.open(data);
      return "opened";
    } catch (e) {
      return e instanceof MdbError ? e.code : `escaped: ${String(e)}`;
    }
  };
  it("names the reason", () => {
    for (const other of [new Uint8Array(0), latin1("hello"), new Uint8Array(9000), latin1("PK\u0003\u0004".padEnd(9000, "x"))]) expect(code(other)).toBe("not-a-database");
    expect(code(shop.slice(0, 5000))).toBe("truncated");
    expect(code(patchHeader(shop, 0x3e, 0x1234))).toBe("encrypted");
    const later = shop.slice();
    later[0x14] = 0x40;
    expect(code(later)).toBe("unsupported-version");
    const blank = shop.slice();
    blank.fill(0, 2 * 4096, 3 * 4096);
    expect(code(blank)).toBe("no-catalog");
  });

  it("gives fewer rows or an MdbError for a damaged file, never another exception", () => {
    let x = 20261223;
    const random = (n: number) => {
      x = (Math.imul(x, 1103515245) + 12345) >>> 0;
      return (x >>> 8) % n;
    };
    for (const good of [...Object.values(files), shop]) {
      for (let round = 0; round < 60; round++) {
        const bad = round % 4 === 0 ? good.slice(0, random(good.length)) : good.slice();
        for (let i = 0; round % 4 !== 0 && i < 1 << (round % 9); i++) bad[0x80 + random(bad.length - 0x80)] = random(256);
        try {
          const db = MdbReader.open(bad);
          db.tables.forEach((_, i) => db.rows(i, 0, 300));
        } catch (e) {
          expect(e, `round ${round}`).toBeInstanceOf(MdbError);
        }
      }
    }
  });
});
