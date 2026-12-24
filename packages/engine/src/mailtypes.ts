// What the mail readers (.eml, .msg, winmail.dat) hand to a page. Pure TS, no DOM.

type Params = Record<string, string | number>;

/** `template` keeps its {placeholders}, so that a page can translate it. */
export interface MailNote {
  code: string;
  /** "damage": something is missing or may be wrong. "info": good to know. */
  level: "info" | "damage";
  template: string;
  params: Params;
}

export type MailErrorCode = "not-mail" | "not-winmail" | "not-message" | "damaged" | "encrypted" | "signature-only" | "unsupported";

const ERRORS: Record<MailErrorCode, string> = {
  "not-mail": "This is not a mail file. This page opens winmail.dat, .msg and .eml files.",
  "not-winmail": "This .dat file is not a winmail.dat. Many programs use the ending .dat for files of their own.",
  "not-message": "This is an Office file, but not an Outlook message.",
  "damaged": "This file is damaged or cut short and cannot be opened.",
  "encrypted": "This mail is encrypted (S/MIME). Only the mail program of the person it was sent to can open it.",
  "signature-only": "This file is only a signature (.p7s). The mail it belongs to is in another file.",
  "unsupported": "This kind of S/MIME file cannot be opened here.",
};

export class MailError extends Error {
  readonly code: MailErrorCode;
  readonly template: string;
  constructor(code: MailErrorCode, detail = "") {
    super(detail ? `${ERRORS[code]} (${detail})` : ERRORS[code]);
    this.name = "MailError";
    this.code = code;
    this.template = ERRORS[code];
  }
}

export interface MailAddress {
  name: string | null;
  address: string;
}

export interface MailHeader {
  name: string;
  value: string;
}

export interface MailFile {
  name: string;
  type: string;
  /** Content-ID without its angle brackets: what a cid: address in the HTML names. */
  cid: string | null;
  data: Uint8Array;
}

/** What a certificate says about the signer. Read, never checked. */
export interface MailSigner {
  name: string | null;
  email: string | null;
  issuer: string | null;
  notBefore: number | null;
  notAfter: number | null;
}

export interface MailMessage {
  source: "eml" | "msg" | "tnef";
  subject: string | null;
  from: MailAddress[];
  to: MailAddress[];
  cc: MailAddress[];
  bcc: MailAddress[];
  /** Milliseconds since 1970, or null. */
  date: number | null;
  /** The date as the file has it, for a date that could not be read. */
  dateText: string | null;
  /** False when the file gives a time without a time zone; it is taken as UTC. */
  zoneKnown: boolean;
  plain: string | null;
  html: string | null;
  /** The header block as it arrived; empty when the file has none. */
  rawHeaders: string;
  headers: MailHeader[];
  files: MailFile[];
  /** Pictures that belong to the text. */
  pictures: MailFile[];
  messages: MailMessage[];
  /** The bytes of an attached message, where the file holds them as a file. */
  original: MailFile | null;
  notes: MailNote[];
  signed: boolean;
  signer: MailSigner | null;
}

export function emptyMessage(source: MailMessage["source"]): MailMessage {
  return {
    source, subject: null, from: [], to: [], cc: [], bcc: [], date: null, dateText: null, zoneKnown: true, plain: null, html: null,
    rawHeaders: "", headers: [], files: [], pictures: [], messages: [], original: null, notes: [], signed: false, signer: null,
  };
}

const INFO = new Set(["rtf-body", "calendar", "item", "ole", "linked", "empty-attachment", "winmail", "missing-pictures", "zone"]);

const NOTES = {
  "cut-short": "The file ends too early. What was read before that point is shown.",
  "damaged": "The file is damaged. What could be read is shown.",
  "checksum": "{n} parts of this file fail their checksum. They may be damaged.",
  "rtf-body": "The text of this mail is stored as rich text (RTF). It is shown without its formatting.",
  "rtf-damaged": "The rich text (RTF) of this mail is damaged. The text may be incomplete.",
  "calendar": "This is a calendar item. Its text and files are shown, but not its time and place.",
  "item": "This is a contact, a task or a note. Its text and files are shown, but not its other fields.",
  "ole": "“{name}” is an object embedded by Office. It cannot be saved here.",
  "linked": "“{name}” was attached as a link. The file itself is not in this mail.",
  "empty-attachment": "“{name}” is listed as an attachment, but it is empty.",
  "no-data": "“{name}” is listed as an attachment, but its data is missing.",
  "cut-file": "“{name}” is not complete. The end of it is missing.",
  "attachment": "An attachment could not be read and is missing from the list.",
  "recipient": "A recipient could not be read and is missing from the list.",
  "embedded": "The attached message “{name}” could not be read.",
  "too-deep": "Messages inside messages are opened up to 16 levels deep. This file has more.",
  "charset": "The text does not say correctly which character set it uses. It was read as {charset}; some letters may be wrong.",
  "header-words": "Some lines of the header could not be decoded. They are shown as written.",
  "no-parts": "Part of this mail is not put together correctly. It is shown as it is.",
  "winmail": "{name} was opened. What it holds is shown here.",
  "missing-pictures": "{n} pictures that the text shows are not in the file.",
  "zone": "The mail does not name a time zone. The time is shown as UTC.",
} as const;

export type MailNoteCode = keyof typeof NOTES;

/** Every template of a note or an error, for the check of the translations. */
export const MAIL_TEMPLATES: string[] = [...Object.values(ERRORS), ...Object.values(NOTES)];

export function addNote(notes: MailNote[], code: MailNoteCode, params: Params = {}): void {
  if (notes.some((n) => n.code === code && n.params.name === params.name)) return;
  notes.push({ code, level: INFO.has(code) ? "info" : "damage", template: NOTES[code], params });
}

/** What Outlook keeps beside mail has fields that are not shown. `kind` is its message class. */
export function noteKind(notes: MailNote[], kind: string): void {
  if (/^IPM\.(Schedule\.Meeting|Appointment|OLE\.CLASS\.)/i.test(kind)) addNote(notes, "calendar");
  else if (/^IPM\.(Contact|DistList|Task|StickyNote|Activity)/i.test(kind)) addNote(notes, "item");
}

/** Messages inside messages: how deep, and how many in one file. */
export const MAX_DEPTH = 16;
