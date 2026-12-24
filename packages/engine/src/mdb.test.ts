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
      .toEqual(["1899-12-29 06:00:00", "12:00:00", "1900-01-01", "2020-01-01 23:59:59"]);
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

describe("times of day", () => {
  const at = dateFromDays(0.6736111111111112)!; // 16:10
  it("shows a time without a date as Access does, not as 1899-12-30", () => {
    expect([0.6736111111111112, 0, -0.5, 1, 0.5 + 0.25 / 86400].map((d) => String(dateFromDays(d))))
      .toEqual(["16:10:00", "00:00:00", "12:00:00", "1899-12-31", "12:00:00.250"]);
    expect(String(new MdbDate(-2_209_161_600_000 + 3_600_000))).toBe("1899-12-30 01:00:00"); // Date/Time Extended has no such rule
  });
  it("is found by the time, or by the day Access stores", () => {
    expect(cellMatches(at, "equals", "16:10")).toBe(true);
    expect(cellMatches(at, "equals", "1899-12-30 16:10:00")).toBe(true);
    expect(cellMatches(at, "greater", "9:05")).toBe(true);
    expect(cellMatches(at, "less", "16:10:01")).toBe(true);
    expect(cellMatches(at, "less", "2020-01-01")).toBe(true);
    expect(cellMatches(dateFromDays(43831), "greater", "23:00")).toBe(true);
    expect(cellMatches(dateFromDays(43831), "equals", "2020-01-01 00:00:00")).toBe(true);
    expect(cellMatches(dateFromDays(43831), "contains", "00:00")).toBe(false);
  });
});

describe("table definitions", () => {
  // Where the columns of a table are described: 25 bytes each (18 in Access 97), then their names.
  const layout = (data: Uint8Array, index: number) => {
    const db = MdbReader.open(data) as unknown as { jet: { table: { definitionPage: number } }[] };
    const jet3 = data[0x14] === 0;
    const page = db.jet[index]!.table.definitionPage * (jet3 ? 2048 : 4096);
    const word = (at: number) => data[page + at]! | (data[page + at + 1]! << 8);
    return { entry: jet3 ? 18 : 25, start: page + (jet3 ? 43 + word(31) * 8 : 63 + word(51) * 12), count: word(jet3 ? 25 : 45) };
  };

  it("calls only whole numbers and GUIDs AutoNumber", () => {
    // Access 97 sets 0x40 on columns of any type, as in Microsoft's own Northwind.
    const data = files["testV1997.mdb"]!.slice();
    const { start, entry, count } = layout(data, 0);
    const before = MdbReader.open(data).tables[0]!.columns.map((c) => c.type);
    for (let i = 0; i < count; i++) data[start + i * entry + 13]! |= 0x40;
    expect(MdbReader.open(data).tables[0]!.columns.map((c) => c.type)).toEqual(before);
    expect(before).toContain("Short Text");
    const products = MdbReader.open(shop).tables[table(MdbReader.open(shop), "Products")]!;
    expect(products.columns[0]!.type).toBe("AutoNumber");
  });

  it("keeps the order of the definition when a column was moved", () => {
    const index = table(MdbReader.open(shop), "Products");
    const data = shop.slice();
    const { start, entry, count } = layout(data, index);
    // Put the last column first; it keeps its number, as when it is dragged in Access.
    const names: Uint8Array[] = [];
    let at = start + count * entry;
    const from = at;
    for (let i = 0; i < count; i++) {
      const length = 2 + (data[at]! | (data[at + 1]! << 8));
      names.push(shop.slice(at, at + length));
      at += length;
    }
    const moved = <T,>(list: T[]) => [list[count - 1]!, ...list.slice(0, count - 1)];
    data.set(join(moved(Array.from({ length: count }, (_, i) => shop.slice(start + i * entry, start + (i + 1) * entry)))), start);
    data.set(join(moved(names)), from);
    const before = MdbReader.open(shop);
    const after = MdbReader.open(data);
    expect(after.tables[index]!.columns.map((c) => c.name)).toEqual(moved(before.tables[index]!.columns.map((c) => c.name)));
    expect(after.rows(index, 0, 99)).toEqual(before.rows(index, 0, 99).map(moved));
  });
});

describe("a file cut short", () => {
  it("is named, with the rows that are left", () => {
    expect(MdbReader.open(shop).warnings).toEqual([]);
    const facts = (db: MdbReader) => db.tables.map((_, i) => [...db.each(i)].map((r) => r.map(mdbText).join("|")).join("\n"));
    const whole = facts(MdbReader.open(shop));
    let named = 0;
    for (let size = shop.length - 1; size > 5 * 4096; size -= 3001) {
      let db: MdbReader;
      try {
        db = MdbReader.open(shop.subarray(0, size));
      } catch (e) {
        expect(e).toBeInstanceOf(MdbError);
        continue;
      }
      const codes = db.warnings.map((w) => w.code);
      if (JSON.stringify(facts(db)) !== JSON.stringify(whole)) expect(codes, `cut at ${size}`).toContain("cut-short");
      for (const w of db.warnings.filter((x) => x.code === "cut-rows" && x.params.name === "Orders")) {
        named++;
        expect(w.params).toEqual({ name: "Orders", n: db.rowCount(table(db, "Orders")), total: 1850 });
      }
    }
    expect(named).toBeGreaterThan(0);
  });
});

describe("binary values and decimals", () => {
  it("does not find text in the bytes of a picture, which are not shown", () => {
    const picture = Uint8Array.of(0xff, 0xd8);
    expect(cellMatches(picture, "contains", "ff")).toBe(false);
    expect(cellMatches(picture, "not-equals", "x")).toBe(true);
    expect(cellMatches(picture, "not-empty", "")).toBe(true);
  });
  it("compares decimals with many places as numbers", () => {
    const small = new MdbDecimal(44_030_000_000_000_000n, 14); // 440.3
    expect(cellMatches(small, "greater", "1000")).toBe(false);
    expect(cellMatches(small, "less", "440.31")).toBe(true);
    expect(compareCells(small, new MdbDecimal(100_000n, 2))).toBe(-1);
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

  // A table made of the given rows, for values the sample files do not have.
  const made = (columns: string[], rows: MdbCell[][]) =>
    ({ tables: [{ name: "T", columns: columns.map((name) => ({ name })) }], *each() { yield* rows; } }) as unknown as MdbReader;

  it("keeps an empty row of a one-column table", () => {
    expect(text(mdbToCsv(made(["A"], [["x"], [null], [""], ["y"]]), 0, null, [], { keep }))).toBe('\ufeffA\r\nx\r\n""\r\n""\r\ny\r\n');
    expect(text(mdbToCsv(made(["A", "B"], [[null, null]]), 0, null, [], { keep }))).toBe("\ufeffA,B\r\n,\r\n");
  });
  it("hands over long texts as they come instead of collecting them", () => {
    const sizes = mdbToCsv(made(["A"], Array.from({ length: 6 }, () => ["x".repeat(2 << 20)])), 0, null, [], { keep: (b) => b.length });
    expect(sizes.length).toBe(7);
    expect(Math.max(...sizes)).toBeLessThan(3 << 20);
  });
  it("counts the binary values it gives only as a size", () => {
    let shortened = 0;
    const csv = text(mdbToCsv(made(["A"], [[new Uint8Array(65_537)], [Uint8Array.of(1, 255)]]), 0, null, [], { keep, shortened: () => shortened++ }));
    expect(csv).toBe("\ufeffA\r\n<BLOB 65537 bytes>\r\nX'01FF'\r\n");
    expect(shortened).toBe(1);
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
