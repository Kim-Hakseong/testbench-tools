// Writes a plain Excel workbook (.xlsx): sheets of numbers, texts and dates. Pure TS.
//
// A workbook is a ZIP archive of XML files. Rows are turned into XML a piece at
// a time and compressed as they come, so a long table is never one long text.
// CompressionStream is part of every current browser, of workers and of Node 18.

export type XlsxCell = number | string | null | undefined | { date: number };

export interface XlsxSheet {
  name: string;
  /** The first row is the heading: bold, and it stays in place when scrolling. */
  rows: Iterable<XlsxCell[]>;
  /** Width of each column in characters. */
  widths?: number[];
}

/** What a sheet can hold. */
export const XLSX_MAX_ROWS = 1_048_576;
export const XLSX_MAX_COLUMNS = 16_384;
const MAX_TEXT = 32_767;

const escape = (s: string) =>
  s.slice(0, MAX_TEXT)
    .replace(/[&<>]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"))
    // Characters XML cannot hold are written the way Excel writes them.
    .replace(/_x[0-9A-F]{4}_/g, "_x005F$&")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, (c) => `_x${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}_`)
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "�");

function columnName(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Days since the start of Excel's calendar, which counts a 29 February 1900 that never was. */
const excelDate = (ms: number) => ms / 86_400_000 + 25569;

function* sheetXml(sheet: XlsxSheet): Generator<string> {
  yield `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`;
  if (sheet.widths?.length) yield `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(80, Math.max(4, w))}" customWidth="1"/>`).join("")}</cols>`;
  yield "<sheetData>";
  const names: string[] = [];
  let text = "", r = 0;
  for (const row of sheet.rows) {
    if (++r > XLSX_MAX_ROWS || row.length > XLSX_MAX_COLUMNS) throw new RangeError("too large for a worksheet");
    text += `<row r="${r}">`;
    const bold = r === 1 ? ' s="1"' : "";
    for (let i = 0; i < row.length; i++) {
      const v = row[i];
      if (v === null || v === undefined || v === "") continue;
      const at = `${(names[i] ??= columnName(i))}${r}`;
      if (typeof v === "number") text += Number.isFinite(v) ? `<c r="${at}"${bold}><v>${v}</v></c>` : `<c r="${at}" t="inlineStr"><is><t>${v}</t></is></c>`;
      else if (typeof v === "string") text += `<c r="${at}"${bold} t="inlineStr"><is><t xml:space="preserve">${escape(v)}</t></is></c>`;
      else if (excelDate(v.date) >= 61 && excelDate(v.date) < 2958466) text += `<c r="${at}" s="2"><v>${excelDate(v.date)}</v></c>`;
      else text += `<c r="${at}" t="inlineStr"><is><t>${Number.isFinite(v.date) && Math.abs(v.date) < 8.64e15 ? new Date(v.date).toISOString() : ""}</t></is></c>`;
    }
    text += "</row>";
    if (text.length > 1 << 18) { yield text; text = ""; }
  }
  yield `${text}</sheetData></worksheet>`;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });

interface Entry { name: Uint8Array; crc: number; packed: number; size: number; at: number; body: Blob }

async function pack(name: string, pieces: Iterable<string>, at: number): Promise<Entry> {
  const encoder = new TextEncoder();
  const stream = new CompressionStream("deflate-raw");
  const body = new Response(stream.readable as ReadableStream<Uint8Array<ArrayBuffer>>).blob();
  body.catch(() => {}); // a failed write below is what gets reported
  const writer = stream.writable.getWriter();
  let crc = 0xffffffff, size = 0;
  try {
    for (const piece of pieces) {
      const b = encoder.encode(piece);
      for (let i = 0; i < b.length; i++) crc = CRC[(crc ^ b[i]!) & 255]! ^ (crc >>> 8);
      size += b.length;
      await writer.write(b);
    }
    await writer.close();
  } catch (e) {
    writer.abort().catch(() => {});
    throw e;
  }
  const packed = await body;
  if (size > 0xffffffff || at + packed.size > 0xffffffff) throw new RangeError("too large for a workbook");
  return { name: encoder.encode(name), crc: (crc ^ 0xffffffff) >>> 0, packed: packed.size, size, at, body: packed };
}

/** Header of a file in the archive, or, with `central`, its entry in the table at the end. */
function zipHeader(e: Entry, central: boolean): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array((central ? 46 : 30) + e.name.length), v = new DataView(b.buffer);
  v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
  const o = central ? 6 : 4;
  if (central) v.setUint16(4, 20, true);
  v.setUint16(o, 20, true);
  v.setUint16(o + 2, 0x800, true); // names in UTF-8
  v.setUint16(o + 4, 8, true); // deflate
  v.setUint16(o + 8, 0x21, true); // 1 January 1980: the archive has no use for a clock
  v.setUint32(o + 10, e.crc, true);
  v.setUint32(o + 14, e.packed, true);
  v.setUint32(o + 18, e.size, true);
  v.setUint16(o + 22, e.name.length, true);
  if (central) v.setUint32(42, e.at, true);
  b.set(e.name, central ? 46 : 30);
  return b;
}

/** Names of sheets: at most 31 characters, some not allowed, each one different. */
export function sheetNames(wanted: string[]): string[] {
  const used = new Set<string>();
  return wanted.map((w, i) => {
    const clean = w.replace(/[\\/?*[\]:\u0000-\u001f]/g, "_").replace(/^'+|'+$/g, "").trim() || `Sheet${i + 1}`;
    let name = clean.slice(0, 31);
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${clean.slice(0, 31 - String(n).length - 1)} ${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}

export async function writeXlsx(sheets: XlsxSheet[]): Promise<Blob> {
  const names = sheetNames(sheets.map((s) => s.name));
  const quoted = (s: string) => escape(s).replace(/"/g, "&quot;");
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const kind = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const files: [string, Iterable<string>][] = [
    ["[Content_Types].xml", [`${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${kind}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${kind}.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${kind}.worksheet+xml"/>`).join("")}</Types>`]],
    ["_rels/.rels", [`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`]],
    ["xl/workbook.xml", [`${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${names.map((n, i) => `<sheet name="${quoted(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`]],
    ["xl/_rels/workbook.xml.rels", [`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${names.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`]],
    // Style 1: bold headings. Style 2: date and time with milliseconds.
    ["xl/styles.xml", [`${head}<styleSheet xmlns="${main}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd\\ hh:mm:ss.000"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`]],
    ...sheets.map((s, i): [string, Iterable<string>] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ];
  const parts: BlobPart[] = [], entries: Entry[] = [];
  let at = 0;
  for (const [name, pieces] of files) {
    const e = await pack(name, pieces, at);
    const h = zipHeader(e, false);
    parts.push(h, e.body);
    at += h.length + e.packed;
    entries.push(e);
  }
  const table = entries.map((e) => zipHeader(e, true)), size = table.reduce((n, t) => n + t.length, 0);
  const end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, entries.length, true);
  v.setUint16(10, entries.length, true);
  v.setUint32(12, size, true);
  v.setUint32(16, at, true);
  return new Blob([...parts, ...table, end], { type: `${kind}.sheet` });
}
