// Rebuilds the SQL of a saved Access query from the MSysQueries rows Access
// stores instead of the text. The layout of those rows was learnt from Jackcess
// (Apache License 2.0); see THIRD-PARTY-NOTICES.md.

export interface MdbQueryPart {
  attribute: number;
  expression: string | null;
  flag: number;
  extra: number;
  name1: string | null;
  name2: string | null;
  order: Uint8Array;
}

/** A query's own type row -> the kind the catalog flags would name. */
const KIND_BY_TYPE: Record<number, number> = { 1: 0, 2: 80, 3: 64, 4: 48, 5: 32, 6: 16, 7: 96, 8: 112, 9: 128 };

const PARAMETER_TYPES: Record<number, string> = {
  0: "Value", 1: "Bit", 2: "Byte", 3: "Short", 4: "Long", 5: "Currency", 6: "IEEESingle", 7: "IEEEDouble",
  8: "DateTime", 9: "Binary", 10: "Text", 11: "LongBinary", 15: "Guid",
};

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < a.length && i < b.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return a.length - b.length;
}

// Names -----------------------------------------------------------------

const isPlain = (s: string) => /^[A-Za-z0-9_]*$/.test(s);
const quoted = (s: string) => (s.length >= 2 && s.startsWith("[") && s.endsWith("]") ? s : `[${s}]`);
const name = (s: string) => s.split(".").map((p) => (isPlain(p) ? p : quoted(p))).join(".");
const alias = (s: string | null) => (s === null ? "" : ` AS ${isPlain(s) ? s : quoted(s)}`);
const remote = (path: string | null | undefined, type: string | null | undefined) =>
  path == null && type == null ? "" : ` IN '${path ?? ""}'${type == null ? "" : ` [${type}]`}`;

// FROM ------------------------------------------------------------------

interface Source {
  tables: Set<string>;
  text: string;
  join: { left: Source; right: Source; type: number; on: string[] } | null;
}

const single = (table: string, text: string): Source => ({ tables: new Set([table.toLowerCase()]), text, join: null });

const JOIN_WORDS: Record<number, string> = { 1: " INNER JOIN ", 2: " LEFT JOIN ", 3: " RIGHT JOIN " };

function render({ join, text }: Source, top: boolean): string {
  if (!join) return text;
  const on = join.on.length > 1 ? `(${join.on.join(") AND (")})` : join.on[0]!;
  const s = `${render(join.left, false)}${JOIN_WORDS[join.type] ?? " JOIN "}${render(join.right, false)} ON ${on}`;
  return top ? s : `(${s})`;
}

/** The SQL text of a query, or null for a kind that is not known. */
export function queryToSql(input: MdbQueryPart[], objectFlags: number): string | null {
  const parts = [...input].sort((a, b) => compareBytes(a.order, b.order));
  const rows = (attribute: number) => parts.filter((p) => p.attribute === attribute);
  // The object's flags name the kind; when they say "select" the query's own type row knows better.
  const stated = objectFlags & 0xf0;
  const kind = stated !== 0 ? stated : KIND_BY_TYPE[input.find((p) => p.attribute === 1)?.flag ?? 1] ?? 0;

  const type = rows(1)[0];
  const options = rows(3)[0];
  const flags = options?.flag ?? 0;
  const other = rows(4)[0];
  const outputs = rows(6);
  const where = rows(8)[0]?.expression;
  const whereText = where == null ? "" : `\nWHERE ${where}`;
  const typeRemote = remote(type?.name2, type?.expression);
  const otherRemote = remote(other?.name1, other?.expression);

  const order = rows(11);
  const ordering = order.length === 0 ? ""
    : `\nORDER BY ${order.map((o) => (o.expression ?? "") + (o.name1?.toUpperCase() === "D" ? " DESC" : "")).join(", ")}`;

  const tables = (): string[] => {
    let list = rows(5).map((t) =>
      single(t.name2 ?? t.name1 ?? "", (t.expression === null ? "" : `${quoted(t.expression)}.`) + (t.name1 === null ? "" : name(t.name1)) + alias(t.name2)));
    for (const j of rows(7)) {
      if (j.name1 === null || j.name2 === null) continue;
      const find = (n: string) => list.find((s) => s.tables.has(n.toLowerCase())) ?? single(n, name(n));
      const left = find(j.name1);
      const right = find(j.name2);
      if (left === right) {
        // Another condition on the same join; Access keeps them last first.
        left.join?.on.unshift(j.expression ?? "");
        continue;
      }
      list = list.filter((s) => s !== left && s !== right);
      list.push({ tables: new Set([...left.tables, ...right.tables]), text: "", join: { left, right, type: j.flag, on: [j.expression ?? ""] } });
    }
    return list.map((s) => render(s, true));
  };

  const select = ({ columns = outputs, groups = rows(9), prefix = true, into = "" } = {}): string => {
    let out = prefix ? "SELECT " : "";
    if (prefix) {
      if (flags & 0x02) out += "DISTINCT ";
      else if (flags & 0x08) out += "DISTINCTROW ";
      else if (flags & 0x10) out += `TOP ${options?.name1 ?? ""}${flags & 0x20 ? " PERCENT" : ""} `;
    }
    const list = columns.map((c) => (c.expression ?? "") + alias(c.name1));
    if (flags & 0x01) list.push("*");
    out += list.join(", ") + into;
    const from = tables();
    if (from.length > 0) out += `\nFROM ${from.join(", ")}${otherRemote}`;
    out += whereText;
    if (groups.length > 0) out += `\nGROUP BY ${groups.map((g) => g.expression ?? "").join(", ")}`;
    const having = rows(10)[0]?.expression;
    if (having != null) out += `\nHAVING ${having}`;
    return out + ordering;
  };

  const append = (): string => {
    const isValue = (p: MdbQueryPart) => (p.flag & 0x8000) !== 0;
    const targets = outputs.flatMap((p) => (p.name2 === null ? [] : [name(p.name2)]));
    const head = `INSERT INTO ${name(type?.name1 ?? "")}${targets.length > 0 ? ` (${targets.join(", ")})` : ""}${typeRemote}\n`;
    const values = outputs.filter(isValue);
    return head + (values.length > 0
      ? `VALUES (${values.map((v) => v.expression ?? "").join(", ")})`
      : select({ columns: outputs.filter((p) => !isValue(p)) }));
  };

  const update = (): string =>
    `UPDATE ${tables().join(", ")}${otherRemote}\nSET ${outputs.map((p) => `${name(p.name2 ?? "")} = ${p.expression ?? ""}`).join(", ")}${whereText}`;

  const crosstab = (): string => {
    const value = outputs.find((p) => (p.flag & 0x03) === 0);
    const head = value?.expression == null ? "" : `TRANSFORM ${value.expression}${alias(value.name1)}\n`;
    const body = select({ columns: outputs.filter((p) => p.flag & 0x02), groups: rows(9).filter((p) => p.flag & 0x02) });
    return `${head}${body}\nPIVOT ${outputs.find((p) => p.flag & 0x01)?.expression ?? ""}`;
  };

  const union = (): string | null => {
    const half = (id: string) =>
      rows(5).find((p) => p.name2 === id)?.expression?.trim().split(/[\n-\r\u0085\u2028\u2029]/).filter((s) => s !== "").join("\n");
    const a = half("X7YZ_____1");
    const b = half("X7YZ_____2");
    return a === undefined || b === undefined ? null : `${a}\nUNION ${flags & 0x02 ? "" : "ALL "}${b}${ordering}`;
  };

  let body: string | null;
  switch (kind) {
    case 0: body = select(); break;
    case 16: body = crosstab(); break;
    case 32: body = `DELETE ${select({ prefix: false })}`; break;
    case 48: body = update(); break;
    case 64: body = append(); break;
    case 80: body = select({ into: type?.name1 == null ? "" : ` INTO ${name(type.name1)}${typeRemote}` }); break;
    case 96:
    case 112: return type?.expression ?? null; // pass-through and data definition keep their text
    case 128: body = union(); break;
    default: body = null;
  }
  if (body === null) return null;

  const parameters = rows(2).map((p) =>
    `${p.name1 ?? ""} ${PARAMETER_TYPES[p.flag] ?? "Value"}${p.flag === 10 && p.extra > 0 ? `(${p.extra})` : ""}`);
  return (parameters.length > 0 ? `PARAMETERS ${parameters.join(", ")};\n` : "") + body
    + (flags & 0x04 ? "\nWITH OWNERACCESS OPTION" : "") + ";";
}
