// winmail.dat: the TNEF format of Outlook ([MS-OXTNEF]). Pure TS, no DOM.
//
// Lenient on purpose: a damaged or cut file gives everything that was read
// before the damage, with a note, instead of nothing.

import { charsetOfCodepage, decodeForDisplay, isBlank, normaliseLines, startsWith, trimOff, utf16 } from "./mailtext";
import { decodeHeaders, headerFields } from "./mailheader";
import { htmlFromRtf, textFromRtf, decompressRtf } from "./mailrtf";
import { looksLikeEml, readEml } from "./mailmime";
import { isCompoundFile } from "./mailcfb";
import { readMsg } from "./mailmsg";
import { fileTime, mimeOfName } from "./mailmapi";
import { addNote, emptyMessage, MailError, MAX_DEPTH, type MailAddress, type MailFile, type MailMessage, type MailNote } from "./mailtypes";

const SIGNATURE = [0x78, 0x9f, 0x3e, 0x22];
export const isTnef = (data: Uint8Array): boolean => startsWith(data, SIGNATURE);

// Attributes, by the lower half of their ID (§2.1.3.2). Old writers leave the upper half empty.
const ID = {
  from: 0x8000, subject: 0x8004, dateSent: 0x8005, dateReceived: 0x8006, messageClass: 0x8008, body: 0x800c, attachData: 0x800f,
  attachTitle: 0x8010, attachTransportName: 0x9001, attachRendData: 0x9002, messageProps: 0x9003, attachment: 0x9005, codepage: 0x9007,
  originalClass: 0x0600, dateStart: 0x0006, dateEnd: 0x0007,
} as const;

interface Attribute {
  level: number;
  id: number;
  data: Uint8Array;
}

const u16 = (b: Uint8Array, at: number): number => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const u32 = (b: Uint8Array, at: number): number => (u16(b, at) | (u16(b, at + 2) << 16)) >>> 0;

function attributes(b: Uint8Array, notes: MailNote[]): Attribute[] {
  const out: Attribute[] = [];
  let badChecksums = 0;
  // Signature and key take 6 bytes; an attribute is level 1, ID 4, length 4, data, checksum 2.
  for (let at = 6; at < b.length;) {
    if (b.length - at < 11) {
      if (b.subarray(at).some((c) => c !== 0)) addNote(notes, "cut-short");
      break;
    }
    const level = b[at]!;
    if (level !== 1 && level !== 2) {
      addNote(notes, "damaged");
      break;
    }
    const id = u16(b, at + 1);
    const length = u32(b, at + 5);
    if (length > b.length - at - 11) {
      addNote(notes, "cut-short");
      break;
    }
    const data = b.subarray(at + 9, at + 9 + length);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum = (sum + data[i]!) & 0xffff;
    if (sum !== u16(b, at + 9 + length) && id !== ID.messageClass && id !== ID.originalClass) badChecksums++;
    out.push({ level, id, data });
    at += length + 11;
  }
  if (badChecksums > 0) addNote(notes, "checksum", { n: badChecksums });
  return out;
}

// ---------------------------------------------------------------------------
// Properties inside an attribute (§2.1.3.4)

interface Property {
  type: number;
  value: Uint8Array;
}

const FIXED: Record<number, number> = { 0x02: 2, 0x0b: 2, 0x03: 4, 0x04: 4, 0x0a: 4, 0x05: 8, 0x06: 8, 0x07: 8, 0x14: 8, 0x40: 8, 0x48: 16 };

class Properties {
  private readonly map = new Map<number, Property>();
  /** False when the list ends before it should. */
  complete = false;

  constructor(b: Uint8Array = new Uint8Array(0)) {
    if (b.length === 0) {
      this.complete = true;
      return;
    }
    if (b.length < 4) return;
    let at = 4;
    // Everything is padded to four bytes; the padding after the last value may be missing.
    const skip = (n: number): boolean => {
      at += n;
      if (at > b.length) return false;
      at = Math.min(b.length, (at + 3) & ~3);
      return true;
    };
    for (let left = u32(b, 0); left > 0; left--) {
      if (at + 4 > b.length) return;
      const type = u16(b, at), id = u16(b, at + 2);
      at += 4;
      if (id >= 0x8000) { // a named property: GUID, kind, number or name
        const kind = u32(b, at + 16);
        at += 20;
        if (at + 4 > b.length) return;
        if (kind === 0) at += 4;
        else {
          const length = u32(b, at);
          at += 4;
          if (!skip(length)) return;
        }
      }
      const base = type & 0xfff;
      const size = FIXED[base];
      let count = 1;
      if (size === undefined || type & 0x1000) {
        if (at + 4 > b.length) return;
        count = u32(b, at);
        at += 4;
      }
      if (size === undefined && ![0x1e, 0x1f, 0x102, 0x0d].includes(base)) return;
      for (let k = 0; k < count; k++) {
        let length = size;
        if (length === undefined) {
          if (at + 4 > b.length) return;
          length = u32(b, at);
          at += 4;
        }
        const from = at;
        if (!skip(length)) return;
        if (k === 0 && id < 0x8000 && !this.map.has(id)) this.map.set(id, { type: base, value: b.subarray(from, from + length) });
      }
    }
    this.complete = true;
  }

  get(id: number, ...types: number[]): Uint8Array | null {
    const p = this.map.get(id);
    return p && types.includes(p.type) ? p.value : null;
  }

  has(id: number): boolean {
    return this.map.has(id);
  }

  int(id: number): number | null {
    const v = this.get(id, 0x03);
    return v && u32(v, 0);
  }

  time(id: number): number | null {
    const v = this.get(id, 0x40);
    return v && fileTime(u32(v, 0), u32(v, 4));
  }

  text(id: number, codepage: number): string | null {
    const p = this.map.get(id);
    if (!p || (p.type !== 0x1e && p.type !== 0x1f)) return null;
    return (p.type === 0x1f ? trimOff(utf16(p.value), /\0/, false) : byteText(p.value, codepage)) || null;
  }
}

/** An 8-bit text in the code page that the file names. */
function byteText(bytes: Uint8Array, codepage: number): string {
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  return decodeForDisplay(bytes.subarray(0, end), charsetOfCodepage(codepage)).text;
}

/** Seven numbers of 16 bits, without a time zone (§2.1.3.3.4). */
function dateParts(b: Uint8Array): number | null {
  if (b.length < 12) return null;
  const [year, month, day, hour, minute, second] = [0, 2, 4, 6, 8, 10].map((at) => u16(b, at)) as [number, number, number, number, number, number];
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

/** The old form of a sender: four lengths, a name, "SMTP:address" (§2.1.3.3.3). */
function oldSender(b: Uint8Array, codepage: number): MailAddress | null {
  const nameLength = u16(b, 4), addressLength = u16(b, 6);
  if (b.length < 8 || 8 + nameLength + addressLength > b.length) return null;
  const name = byteText(b.subarray(8, 8 + nameLength), codepage);
  const address = byteText(b.subarray(8 + nameLength, 8 + nameLength + addressLength), codepage).replace(/^[^:]*:/, "");
  return name || address ? { name: name || null, address } : null;
}

// ---------------------------------------------------------------------------
// The message

interface Attachment {
  ole: boolean;
  title: Uint8Array | null;
  transportName: Uint8Array | null;
  data: Uint8Array | null;
  props: Properties;
}

const MESSAGE_IID = [0x07, 0x03, 0x02, 0, 0, 0, 0, 0, 0xc0, 0, 0, 0, 0, 0, 0, 0x46];

export function readTnef(data: Uint8Array, depth = 0): MailMessage {
  if (!isTnef(data)) throw new MailError("not-winmail");
  const message = emptyMessage("tnef");
  const { notes } = message;
  const all = attributes(data, notes);

  // The code page comes first, wherever the file has it.
  const oem = all.find((a) => a.level === 1 && a.id === ID.codepage);
  let codepage = (oem && u32(oem.data, 0)) || 1252;

  const old = new Map<number, Uint8Array>();
  const attachments: Attachment[] = [];
  for (const a of all) {
    if (a.level === 1 && a.id !== ID.attachRendData) {
      if (!old.has(a.id)) old.set(a.id, a.data);
      continue;
    }
    if (a.id === ID.attachRendData || attachments.length === 0) {
      attachments.push({ ole: a.id === ID.attachRendData && a.data[0] === 2, title: null, transportName: null, data: null, props: new Properties() });
    }
    const item = attachments[attachments.length - 1]!;
    if (a.id === ID.attachTitle) item.title = a.data;
    else if (a.id === ID.attachData) item.data = a.data;
    else if (a.id === ID.attachTransportName) item.transportName = a.data;
    else if (a.id === ID.attachment) {
      item.props = new Properties(a.data);
      if (!item.props.complete) addNote(notes, "damaged");
    }
  }
  const props = new Properties(old.get(ID.messageProps));
  if (!props.complete) addNote(notes, "damaged");
  const internetPage = props.int(0x3fde) || null;
  if (codepage === 1252 && internetPage) codepage = internetPage;
  const oldText = (id: number): string | null => {
    const v = old.get(id);
    return v ? byteText(v, codepage) || null : null;
  };

  message.subject = props.text(0x0037, codepage) ?? oldText(ID.subject);
  const sender = old.has(ID.from) ? oldSender(old.get(ID.from)!, codepage) : null;
  const name = props.text(0x0c1a, codepage) ?? props.text(0x0042, codepage);
  const addresses = [0x5d01, 0x0c1f, 0x5d02, 0x0065].map((id) => props.text(id, codepage)).filter((s): s is string => s !== null);
  const address = addresses.find((s) => s.includes("@")) ?? addresses[0] ?? null;
  if (name !== null || address !== null) message.from = [{ name, address: address ?? sender?.address ?? "" }];
  else if (sender) message.from = [sender];
  const oldDate = (id: number) => (old.has(id) ? dateParts(old.get(id)!) : null);
  message.date = props.time(0x0039);
  if (message.date === null) {
    // The old forms have no time zone.
    const sent = oldDate(ID.dateSent);
    message.date = sent ?? props.time(0x0e06) ?? oldDate(ID.dateReceived);
    message.zoneKnown = message.date === null || (sent === null && props.has(0x0e06));
    if (!message.zoneKnown) addNote(notes, "zone");
  }

  const kind = props.text(0x001a, codepage) ?? oldText(ID.messageClass) ?? "";
  if (old.has(ID.dateStart) || old.has(ID.dateEnd) || /^(Microsoft Mail v3\.0 )?IPM\.(Schedule\.Meeting|Appointment|Microsoft Schedule\.Mtg)/.test(kind)) addNote(notes, "calendar");

  // The text: plain or HTML where there is one, else what the RTF holds.
  message.plain = props.text(0x1000, codepage) ?? oldText(ID.body);
  const htmlBytes = props.get(0x1013, 0x102);
  message.html = htmlBytes ? byteText(htmlBytes, internetPage ?? codepage) || null : props.text(0x1013, codepage);
  const packed = props.get(0x1009, 0x102);
  if (packed && message.html === null) readRtfBody(message, packed, codepage);
  if (message.plain !== null) message.plain = normaliseLines(message.plain);

  message.rawHeaders = props.text(0x007d, codepage) ?? "";
  message.headers = decodeHeaders(headerFields(message.rawHeaders)).headers;

  for (const [i, item] of attachments.entries()) collect(message, item, i + 1, codepage, depth);
  return message;
}

/** The RTF twin of the text: its HTML if it holds any, or its words when there is no other text. */
export function readRtfBody(message: MailMessage, packed: Uint8Array, codepage: number): void {
  const hasPlain = !isBlank(message.plain);
  const output = decompressRtf(packed);
  if (!output) {
    if (!hasPlain) addNote(message.notes, "rtf-damaged");
    return;
  }
  const html = output.intact || !hasPlain ? htmlFromRtf(output.rtf) : null;
  if (html !== null && !isBlank(html)) message.html = html;
  else if (!hasPlain) {
    const text = textFromRtf(output.rtf, codepage);
    if (text !== "") {
      message.plain = text;
      addNote(message.notes, "rtf-body");
    }
  }
  if (!output.intact && !hasPlain) addNote(message.notes, "rtf-damaged");
}

function collect(message: MailMessage, item: Attachment, index: number, codepage: number, depth: number): void {
  const { props } = item;
  const { notes } = message;
  const old = (b: Uint8Array | null) => (b ? byteText(b, codepage) || null : null);
  const name = props.text(0x3707, codepage) ?? old(item.title) ?? props.text(0x3704, codepage) ?? props.text(0x3001, codepage) ??
    old(item.transportName) ?? `attachment ${index}`;

  const open = (read: () => MailMessage, original: MailFile | null): boolean => {
    if (depth + 1 >= MAX_DEPTH) {
      addNote(notes, "too-deep");
      return false;
    }
    try {
      const inner = read();
      inner.original = original;
      message.messages.push(inner);
      return true;
    } catch (e) {
      if (!(e instanceof MailError)) throw e;
      return false;
    }
  };

  // An object is a message inside this one, or something of Office.
  const object = props.get(0x3701, 0x0d);
  if (object) {
    if (!startsWith(object, MESSAGE_IID)) addNote(notes, "ole", { name });
    else if (!open(() => readTnef(object.subarray(16), depth + 1), null) && depth + 1 < MAX_DEPTH) addNote(notes, "embedded", { name });
    return;
  }
  const method = props.int(0x3705) ?? 1;
  if (method === 5) return addNote(notes, "embedded", { name });
  if (method === 6 || (item.ole && !props.has(0x3701))) return addNote(notes, "ole", { name });
  if (method >= 2 && method <= 4) return addNote(notes, "linked", { name });

  const bytes = props.get(0x3701, 0x102) ?? item.data;
  if (!bytes) return addNote(notes, "no-data", { name });
  const cid = props.text(0x3712, codepage)?.replace(/^<|>$/g, "") || null;
  const type = props.text(0x370e, codepage) ?? mimeOfName(name);
  const file: MailFile = { name, type, cid, data: bytes };

  // A file that is itself a mail opens as one; it can still be saved.
  const isMessage = isTnef(bytes) || (isCompoundFile(bytes) && (/\.msg$/i.test(name) || type === "application/vnd.ms-outlook")) ||
    ((/\.eml$/i.test(name) || type.toLowerCase() === "message/rfc822") && looksLikeEml(bytes));
  if (isMessage && open(() => (isTnef(bytes) ? readTnef(bytes, depth + 1) : isCompoundFile(bytes) ? readMsg(bytes, depth + 1) : readEml(bytes, depth + 1)), file)) return;
  if (cid && !type.startsWith("text/")) message.pictures.push(file);
  else message.files.push(file);
}
