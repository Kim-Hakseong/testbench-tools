// Outlook messages (.msg, [MS-OXMSG]): a message in a compound file. Pure TS, no DOM.

import { charsetOfCodepage, decodeForDisplay, isBlank, normaliseLines, trimOff, utf16 } from "./mailtext";
import { decodeHeaders, field, headerFields, parseAddresses } from "./mailheader";
import { CompoundFile, isCompoundFile, type CfbEntry } from "./mailcfb";
import { codepageOfLocale, fileTime, mimeOfName } from "./mailmapi";
import { readRtfBody } from "./mailtnef";
import { addNote, emptyMessage, MailError, MAX_DEPTH, type MailAddress, type MailFile, type MailMessage } from "./mailtypes";

/** Sizes of the header before the properties. The one of an embedded message is eight bytes shorter (§2.4.1). */
const TOP = 32, EMBEDDED = 24, PART = 8;

const WINDOWS_PAGES = new Set([874, 932, 936, 949, 950, 1250, 1251, 1252, 1253, 1254, 1255, 1256, 1257, 1258]);

const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, "0");

/** The properties of one storage: a message, a recipient or an attachment. */
class Bag {
  private readonly fixed = new Map<number, [number, number]>();
  private readonly streams = new Map<string, CfbEntry>();
  /** The code page of the 8-bit texts. */
  readonly page: number;
  /** The code page of the HTML, which is bytes in every file. */
  readonly htmlPage: number;
  readonly readable: boolean;

  constructor(private readonly file: CompoundFile, readonly storage: CfbEntry, header: number, inherited?: number) {
    for (const e of file.children(storage)) if (e.type === 2) this.streams.set(e.name.toUpperCase(), e);
    const entry = this.streams.get("__PROPERTIES_VERSION1.0");
    const b = entry ? file.read(entry) : new Uint8Array(0);
    this.readable = b.length >= header;
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let at = header; at + 16 <= b.length; at += 16) {
      this.fixed.set(view.getUint32(at, true), [view.getUint32(at + 8, true), view.getUint32(at + 12, true)]);
    }
    // Two pages for two things: a Japanese mail travels as ISO-2022-JP (50220) and keeps its subject in 932.
    const internet = this.int(0x3fde) || null;
    const own = this.int(0x3ffd) || (internet && WINDOWS_PAGES.has(internet) ? internet : null) || codepageOfLocale(this.int(0x3ff1) ?? 0);
    this.page = inherited ?? own ?? internet ?? 1252;
    this.htmlPage = internet ?? own ?? inherited ?? 1252;
  }

  int(id: number): number | null {
    return this.fixed.get(id * 0x10000 + 0x03)?.[0] ?? null;
  }

  time(id: number): number | null {
    const v = this.fixed.get(id * 0x10000 + 0x40);
    return v ? fileTime(v[0], v[1]) : null;
  }

  stream(id: number, type: number): CfbEntry | null {
    return this.streams.get(`__SUBSTG1.0_${hex(id)}${hex(type)}`) ?? null;
  }

  data(id: number): Uint8Array | null {
    const e = this.stream(id, 0x102);
    return e && this.file.read(e);
  }

  /** A text, in whichever of the two forms the file has. */
  text(id: number): string | null {
    const wide = this.stream(id, 0x1f);
    if (wide) return trimOff(utf16(this.file.read(wide)), /\0/, false);
    const narrow = this.stream(id, 0x1e);
    if (!narrow) return null;
    return trimOff(decodeForDisplay(this.file.read(narrow), charsetOfCodepage(this.page)).text, /\0/, false);
  }

  /** The first of several texts that is not empty. */
  first(...ids: number[]): string | null {
    for (const id of ids) {
      const t = this.text(id);
      if (t) return t;
    }
    return null;
  }
}

/** Inside a company Outlook keeps "/O=…/CN=…" for an address. The real one is better, where there is one. */
const internetAddress = (candidates: (string | null)[]): string | null =>
  candidates.find((a) => a?.includes("@")) ?? candidates.find((a) => a) ?? null;

export function readMsg(data: Uint8Array, depth = 0): MailMessage {
  if (!isCompoundFile(data)) throw new MailError("not-mail");
  const file = new CompoundFile(data);
  if (!file.children(file.root).some((e) => /^__(properties_version|substg|nameid)/i.test(e.name))) throw new MailError("not-message");
  const message = readStorage(file, file.root, TOP, depth, new Set());
  if (file.damaged) addNote(message.notes, "damaged");
  return message;
}

function readStorage(file: CompoundFile, storage: CfbEntry, header: number, depth: number, seen: Set<number>): MailMessage {
  seen.add(storage.id);
  const bag = new Bag(file, storage, header);
  if (!bag.readable) throw new MailError("damaged", "properties");
  const message = emptyMessage("msg");
  const { notes } = message;

  message.rawHeaders = bag.text(0x007d) ?? "";
  const fields = headerFields(message.rawHeaders);
  message.headers = decodeHeaders(fields).headers;
  message.subject = bag.text(0x0037);
  message.date = bag.time(0x0039) ?? bag.time(0x0e06);

  const name = bag.first(0x0c1a, 0x0042);
  let address = internetAddress([bag.text(0x5d01), bag.text(0x0c1f), bag.text(0x5d02), bag.text(0x0065)]);
  if (!address?.includes("@")) address = parseAddresses(field(fields, "from") ?? "").find((a) => a.address.includes("@"))?.address ?? address;
  if (name !== null || address !== null) message.from = [{ name, address: address ?? "" }];

  const children = file.children(storage).filter((e) => e.type === 1);
  for (const child of children.filter((e) => /^__recip_version1\.0_#/i.test(e.name))) {
    const r = new Bag(file, child, PART, bag.page);
    if (!r.readable) {
      addNote(notes, "recipient");
      continue;
    }
    const entry = { name: r.first(0x3001), address: internetAddress([r.text(0x39fe), r.text(0x3003)]) ?? "" };
    const kind = r.int(0x0c15) ?? 1;
    (kind === 2 ? message.cc : kind === 3 ? message.bcc : message.to).push(entry);
  }
  // Without recipients of their own there is still the line that Outlook shows: "Anna; Ben".
  const shown = (id: number): MailAddress[] =>
    (bag.text(id) ?? "").split(";").map((s) => s.trim()).filter(Boolean).flatMap((s) => (s.includes("@") ? parseAddresses(s) : [{ name: s, address: "" }]));
  if (message.to.length === 0) message.to = shown(0x0e04);
  if (message.cc.length === 0) message.cc = shown(0x0e03);
  if (message.bcc.length === 0) message.bcc = shown(0x0e02);

  message.plain = bag.text(0x1000);
  const html = bag.data(0x1013);
  message.html = html ? decodeForDisplay(html, charsetOfCodepage(bag.htmlPage)).text : bag.text(0x1013);
  const packed = bag.data(0x1009);
  if (packed && isBlank(message.html)) {
    message.html = null;
    readRtfBody(message, packed, bag.page);
  }
  if (message.plain !== null) message.plain = normaliseLines(message.plain);

  for (const child of children.filter((e) => /^__attach_version1\.0_#/i.test(e.name))) {
    // Every storage belongs to one place. A file that points twice at the same one runs in circles.
    if (seen.has(child.id)) continue;
    seen.add(child.id);
    attachment(file, message, new Bag(file, child, PART, bag.page), depth, seen);
  }
  return message;
}

function attachment(file: CompoundFile, message: MailMessage, bag: Bag, depth: number, seen: Set<number>): void {
  const { notes } = message;
  if (!bag.readable) return addNote(notes, "attachment");
  const name = bag.first(0x3707, 0x3704, 0x3001) ?? "attachment";
  const method = bag.int(0x3705) ?? 1;

  if (method === 5) {
    if (depth >= MAX_DEPTH) return addNote(notes, "too-deep");
    const inner = file.children(bag.storage).find((e) => e.type === 1 && /^__substg1\.0_3701000D$/i.test(e.name));
    if (inner && !seen.has(inner.id)) {
      try {
        message.messages.push(readStorage(file, inner, EMBEDDED, depth + 1, seen));
        return;
      } catch (e) {
        if (!(e instanceof MailError)) throw e;
      }
    }
    return addNote(notes, "embedded", { name });
  }

  const entry = bag.stream(0x3701, 0x102);
  if (!entry) {
    if (method === 6) return addNote(notes, "ole", { name });
    if (method >= 2 && method <= 4) return addNote(notes, "linked", { name });
    return addNote(notes, method === 0 ? "empty-attachment" : "no-data", { name });
  }
  const data = file.read(entry);
  if (data.length < entry.size) {
    if (data.length === 0) return addNote(notes, "no-data", { name });
    addNote(notes, "cut-file", { name });
  }
  const cid = bag.text(0x3712)?.replace(/^<|>$/g, "") || null;
  const type = bag.first(0x370e) ?? mimeOfName(name);
  const out: MailFile = { name, type, cid, data };
  if (cid && !type.startsWith("text/")) message.pictures.push(out);
  else message.files.push(out);
}
