// Internet mail (.eml): the parts of a message (RFC 2045, 2046) and what each
// of them is for. Pure TS, no DOM.

import { decodeForDisplay, decodeText, decodeTransfer, isBlank, normaliseLines, startsWith } from "./mailtext";
import { decodeHeaders, decodeWords, field, headerFields, parseAddresses, parseDate, parseParams, splitMessage, type ParamValue, type RawField } from "./mailheader";
import { isTnef, readTnef } from "./mailtnef";
import { addNote, emptyMessage, MailError, MAX_DEPTH, type MailFile, type MailMessage, type MailNote } from "./mailtypes";

// ---------------------------------------------------------------------------
// The tree of parts

interface Part {
  type: string;
  content: ParamValue;
  encoding: string | null;
  disposition: ParamValue | null;
  cid: string | null;
  raw: Uint8Array;
  parts: Part[];
  /** "1", "1.2": used to name a part that has no name. */
  path: string;
}

const MAX_PARTS_DEEP = 32;

/** The pieces between lines "--boundary". What comes before the first and after "--boundary--" is dropped. */
export function splitParts(data: Uint8Array, boundary: string): Uint8Array[] {
  const marker = Uint8Array.from(`--${boundary}`, (c) => c.charCodeAt(0) & 0xff);
  const find = (wholeLine: boolean): Uint8Array[] => {
    const out: Uint8Array[] = [];
    let start = -1; // of the open part
    let previousEnd = 0; // of the line before this one, without its line break
    for (let line = 0; line < data.length;) {
      let end = line;
      while (end < data.length && data[end] !== 0x0a && data[end] !== 0x0d) end++;
      const next = data[end] === 0x0d && data[end + 1] === 0x0a ? end + 2 : end + 1;
      if (data[line] === 0x2d && end - line >= marker.length && startsWith(data.subarray(line, end), marker)) {
        // "b" is often the beginning of the boundary "b-alt" further in, so the line must end here.
        let at = line + marker.length;
        const closes = data[at] === 0x2d && data[at + 1] === 0x2d;
        if (closes) at += 2;
        while (data[at] === 0x20 || data[at] === 0x09) at++;
        if (at >= end || !wholeLine) {
          if (start >= 0) out.push(data.subarray(start, Math.max(start, previousEnd)));
          start = -1;
          if (closes) return out;
          start = Math.min(next, data.length);
        }
      }
      previousEnd = end;
      line = next;
    }
    if (start >= 0 && start < data.length) out.push(data.subarray(start)); // the file ends early
    return out;
  };
  const parts = find(true);
  return parts.length > 0 ? parts : find(false);
}

/** Header lines are ASCII, but not always. */
export function headerText(header: Uint8Array): string {
  const text = decodeText(header, "utf-8");
  if (text !== null) return text;
  // Old bytes: the set that the mail names for its text is the best guess, line by line.
  const plain = decodeForDisplay(header, null).text;
  const charset = parseParams(field(headerFields(plain), "content-type") ?? "").params.get("charset") ?? null;
  const out: string[] = [];
  for (let line = 0; line < header.length;) {
    let end = header.indexOf(0x0a, line) + 1;
    if (end === 0) end = header.length;
    const bytes = header.subarray(line, end);
    out.push(decodeText(bytes, "utf-8") ?? (charset ? decodeText(bytes, charset) : null) ?? decodeForDisplay(bytes, null).text);
    line = end;
  }
  return out.join("");
}

/** Some parts leave out the empty line after their header, or have no header at all: the text begins at the first line that is none. */
function splitPart(piece: Uint8Array): { header: Uint8Array; body: Uint8Array } {
  const split = splitMessage(piece);
  const { header } = split;
  for (let line = 0; line < header.length;) {
    let end = header.indexOf(0x0a, line);
    if (end < 0) end = header.length;
    const text = header.subarray(line, end);
    const folded = line > 0 && (text[0] === 0x20 || text[0] === 0x09 || text[0] === 0x0d);
    if (!folded && !text.includes(0x3a)) return { header: piece.subarray(0, line), body: piece.subarray(line) };
    line = end + 1;
  }
  return split;
}

function readPart(fields: RawField[], raw: Uint8Array, path: string, depth: number, digest = false): Part {
  const content = parseParams(field(fields, "content-type") ?? (digest ? "message/rfc822" : "text/plain"));
  const type = content.value.toLowerCase().replace(/\s/g, "");
  const disposition = field(fields, "content-disposition");
  const part: Part = {
    type: type.includes("/") ? type : type === "" || type === "text" ? "text/plain" : type,
    content,
    encoding: field(fields, "content-transfer-encoding"),
    disposition: disposition === null ? null : parseParams(disposition),
    cid: field(fields, "content-id")?.replace(/^\s*<|>\s*$/g, "").trim() || null,
    raw,
    parts: [],
    path,
  };
  const boundary = content.params.get("boundary");
  if (part.type.startsWith("multipart/") && boundary && depth < MAX_PARTS_DEEP) {
    part.parts = splitParts(raw, boundary).map((piece, i) => {
      const { header, body } = splitPart(piece);
      const own = headerFields(headerText(header));
      return readPart(own, body, `${path}.${i + 1}`, depth + 1, part.type === "multipart/digest");
    });
  }
  return part;
}

const decoded = (part: Part): Uint8Array => decodeTransfer(part.raw, part.encoding);

function partName(part: Part): string | null {
  const name = part.disposition?.params.get("filename") || part.content.params.get("name");
  return name ? decodeWords(name).text : null;
}

const ENDINGS: Record<string, string> = {
  "text/calendar": "ics", "text/vcard": "vcf", "text/x-vcard": "vcf", "text/plain": "txt", "message/rfc822": "eml", "image/jpeg": "jpg",
  "image/svg+xml": "svg", "application/pkcs7-mime": "p7m", "application/x-pkcs7-mime": "p7m",
  "application/pkcs7-signature": "p7s", "application/x-pkcs7-signature": "p7s", "application/octet-stream": "bin",
};

/** A part without a name must be listed and saved all the same. */
const nameOf = (part: Part): string =>
  partName(part) ?? `part-${part.path}.${ENDINGS[part.type] ?? ((part.type.split("/")[1] ?? "bin").replace(/[^a-z0-9]+/g, "-") || "bin")}`;

const fileOf = (part: Part, data: Uint8Array): MailFile => ({ name: nameOf(part), type: part.type, cid: part.cid, data });

// ---------------------------------------------------------------------------
// The text of a tree

/** What the plain text is. A better kind is never replaced by a worse one. */
enum Kind { Source, Markup, Text }

const escapeHtml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const pre = (s: string): string => `<pre>${escapeHtml(s)}</pre>`;

/** Pieces of one text. They are joined once, at the end: a mail may have a hundred thousand parts. */
interface Pieces {
  text: string[];
  blank: boolean;
}

const pieces = (text: string): Pieces => ({ text: [text], blank: isBlank(text) });

class Body {
  constructor(public plain: Pieces | null = null, public html: Pieces | null = null, public kind = Kind.Text) {}

  get blank(): boolean {
    return (this.plain?.blank ?? true) && (this.html?.blank ?? true);
  }

  /** Alternatives are one content, richer each time: the last usable one wins (RFC 2046 §5.1.4). */
  replace(next: Body): void {
    if (next.plain && (!this.plain || (!next.plain.blank && next.kind >= this.kind))) {
      this.plain = next.plain;
      this.kind = next.kind;
    }
    if (next.html && (!this.html || !next.html.blank)) this.html = next.html;
  }

  /** Elsewhere the pieces follow each other: a footer, or the rest of a text that Apple Mail cut in two where a file was dropped. */
  append(next: Body): void {
    if (this.blank || (this.kind < Kind.Markup && next.kind >= Kind.Markup && !next.blank)) {
      this.plain = next.plain ?? this.plain;
      this.html = next.html ?? this.html;
      this.kind = next.kind;
      return;
    }
    if (next.blank || next.kind < Kind.Markup) return; // such a part is in the list of files
    const asHtml = (p: Pieces): string[] => p.text.map(pre);
    if (this.html) this.html.text.push(...(next.html?.text ?? asHtml(next.plain!)));
    else if (next.html) this.html = { text: [...asHtml(this.plain!), ...next.html.text], blank: false };
    if (this.plain && next.plain) this.plain.text.push(...next.plain.text);
  }

  static join(p: Pieces | null): string | null {
    return p && p.text.reduce((all, t, i) => all + (i > 0 && !p.text[i - 1]!.endsWith("\n") ? "\n" : "") + t, "");
  }
}

class Assembler {
  files: MailFile[] = [];
  pictures: MailFile[] = [];
  messages: MailMessage[] = [];

  constructor(private readonly notes: MailNote[], private readonly depth: number) {}

  private text(part: Part): string {
    const d = decodeForDisplay(decoded(part), part.content.params.get("charset") ?? null);
    if (d.guessed) addNote(this.notes, "charset", { charset: d.charset });
    return normaliseLines(d.text);
  }

  walk(part: Part): Body {
    const { type } = part;
    if (type.startsWith("multipart/")) {
      const body = new Body();
      if (part.parts.length === 0) {
        // The boundary is missing or never occurs. The words are still there to be read.
        const text = this.text(part);
        if (isBlank(text)) return body;
        addNote(this.notes, "no-parts");
        return new Body(pieces(text), null, Kind.Markup);
      }
      for (const child of part.parts) {
        const next = this.walk(child);
        if (type === "multipart/alternative") body.replace(next);
        else body.append(next);
      }
      return body;
    }

    const data = decoded(part);
    if (type === "message/rfc822" || type === "message/global") {
      if (this.depth >= MAX_DEPTH) {
        addNote(this.notes, "too-deep");
        this.files.push(fileOf(part, data));
        return new Body();
      }
      try {
        const inner = readEml(data, this.depth + 1);
        inner.original = { ...fileOf(part, data), name: partName(part) ?? "" };
        this.messages.push(inner);
      } catch (e) {
        if (!(e instanceof MailError)) throw e;
        if (data.length > 0) this.files.push(fileOf(part, data)); // still a file that the mail carries
      }
      return new Body();
    }

    const isText = type.startsWith("text/");
    // A Content-ID comes before the disposition: Outlook marks pictures inside the text as "attachment" too.
    if (part.cid && !isText) {
      this.pictures.push(fileOf(part, data));
      return new Body();
    }
    if (part.disposition?.value.toLowerCase() === "attachment" || !isText || partName(part) !== null) {
      this.files.push(fileOf(part, data));
      return new Body();
    }
    if (type === "text/html") return new Body(null, pieces(this.text(part)));
    if (type === "text/plain") return new Body(pieces(this.text(part)));
    if (type === "text/richtext" || type === "text/enriched") return new Body(pieces(this.text(part)), null, Kind.Markup);
    // An invitation, a visiting card, the header of a mail that came back: a file, and text only when there is no other.
    this.files.push(fileOf(part, data));
    return new Body(pieces(this.text(part)), null, Kind.Source);
  }
}

// ---------------------------------------------------------------------------
// The message

const KNOWN = new Set([
  "from", "to", "cc", "subject", "date", "received", "message-id", "mime-version", "content-type", "content-transfer-encoding",
  "return-path", "delivered-to", "reply-to", "sender", "x-mailer", "resent-from", "dkim-signature", "authentication-results",
]);

/** Mail has no signature of its own. It counts as mail when it starts with header lines of which one is known. */
export function looksLikeEml(data: Uint8Array): boolean {
  const { header } = splitMessage(data.subarray(0, 65536));
  const fields = headerFields(headerText(header));
  return fields.some((f) => KNOWN.has(f.name.toLowerCase()));
}

export function readEml(data: Uint8Array, depth = 0): MailMessage {
  if (!looksLikeEml(data)) throw new MailError("not-mail");
  const whole = startsWith(data, [0xef, 0xbb, 0xbf]) ? data.subarray(3) : data;
  let { header, body } = splitMessage(whole);
  if (body.length === 0) ({ header, body } = splitPart(whole)); // no empty line: the text may follow the header directly
  const message = emptyMessage("eml");
  const { notes } = message;
  message.rawHeaders = headerText(header);
  const fields = headerFields(message.rawHeaders);
  const { headers, failures } = decodeHeaders(fields);
  message.headers = headers;
  if (failures > 0) addNote(notes, "header-words");

  const addresses = (name: string) => fields.filter((f) => f.name.toLowerCase() === name).flatMap((f) => parseAddresses(f.value));
  message.from = addresses("from");
  message.to = addresses("to");
  message.cc = addresses("cc");
  message.bcc = addresses("bcc");
  message.subject = headers.find((h) => h.name.toLowerCase() === "subject")?.value ?? null;
  message.dateText = field(fields, "date");
  const date = message.dateText === null ? null : parseDate(message.dateText);
  if (date) {
    message.date = date.ms;
    message.zoneKnown = date.zoneKnown;
    if (!date.zoneKnown) addNote(notes, "zone");
  }

  const assembler = new Assembler(notes, depth);
  const text = assembler.walk(readPart(fields, body, "1", 0));
  message.plain = Body.join(text.plain);
  message.html = Body.join(text.html);
  message.pictures = assembler.pictures;
  message.messages = assembler.messages;
  openWinmail(message, assembler.files, depth);
  return message;
}

/** A winmail.dat among the files is opened in place: what it holds takes its place. */
function openWinmail(message: MailMessage, files: MailFile[], depth: number): void {
  for (const file of files) {
    if (!isTnef(file.data) || depth >= MAX_DEPTH) {
      message.files.push(file);
      continue;
    }
    const inner = readTnef(file.data, depth + 1);
    message.files.push(...inner.files);
    message.pictures.push(...inner.pictures);
    message.messages.push(...inner.messages);
    // The mail around it wins, where it has a text of its own.
    const own = !isBlank(message.plain) || !isBlank(message.html);
    if (!own) {
      message.plain = inner.plain;
      message.html = inner.html;
    }
    const empty = inner.files.length + inner.pictures.length + inner.messages.length === 0 && isBlank(inner.plain) && isBlank(inner.html);
    if (empty) message.files.push(file);
    addNote(message.notes, "winmail", { name: file.name });
    for (const note of inner.notes) if (!own || !note.code.startsWith("rtf")) message.notes.push(note);
  }
}
