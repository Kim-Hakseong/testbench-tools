/// <reference lib="webworker" />
// Mail worker: the file is read and kept here, so a large or damaged one never
// blocks the page. The page asks for one message at a time and for one file at
// a time. A worker that runs too long is ended by the page.
import {
  addNote, canRun, MailError, mailDocument, openMail, uniqueNames,
  type MailAddress, type MailFile, type MailMessage, type MailNote, type MailSigner,
} from "@testbench/bench-core/src/mail";

export type MailRequest =
  | { type: "open"; file: File }
  /** A message inside the file: [0, 2] is the third message of the first one. */
  | { type: "show"; path: number[] }
  | { type: "file"; path: number[]; kind: MailFileKind; index: number };

export type MailFileKind = "files" | "pictures" | "messages";

export interface ShownFile {
  name: string;
  size: number;
  /** It may start a program when it is opened. */
  runs: boolean;
}

export interface ShownMail {
  source: MailMessage["source"];
  subject: string | null;
  from: MailAddress[];
  to: MailAddress[];
  cc: MailAddress[];
  bcc: MailAddress[];
  date: number | null;
  dateText: string | null;
  zoneKnown: boolean;
  /** A whole document for the sandboxed frame, or null when the mail has no formatted text. */
  html: string | null;
  blocked: number;
  hosts: string[];
  plain: string | null;
  headers: string;
  /** Something was too long to show in full. */
  cut: boolean;
  files: ShownFile[];
  pictures: ShownFile[];
  /** `file` is null where the message is not a file of its own and cannot be saved. */
  messages: { subject: string | null; from: MailAddress | null; file: ShownFile | null }[];
  /** Files, pictures and messages that are not listed because there are too many. */
  unlisted: number;
  notes: MailNote[];
  signed: boolean;
  signer: MailSigner | null;
}

export interface SavedFile {
  blob: Blob;
  name: string;
}

export type MailResponse =
  | { id: number; kind: "result"; result: ShownMail | SavedFile }
  | { id: number; kind: "error"; template: string };

const MAX_TEXT = 1_000_000;
const MAX_LISTED = 500;

let root: MailMessage | null = null;

function find(path: number[]): MailMessage {
  let m = root;
  for (const i of path) m = m?.messages[i] ?? null;
  if (!m) throw new Error("no such message");
  return m;
}

/** An attached message as a file, where the mail holds it as one. */
function messageFile(m: MailMessage): MailFile | null {
  if (!m.original) return null;
  const ending = m.source === "msg" ? "msg" : m.source === "tnef" ? "dat" : "eml";
  return { ...m.original, name: m.original.name || `${m.subject || "message"}.${ending}` };
}

/** The names under which the files of a message are listed and saved: safe, and no two the same. */
function names(m: MailMessage) {
  const messages = m.messages.map(messageFile);
  const all = uniqueNames([...m.files, ...m.pictures, ...messages.filter((f) => f !== null)].map((f) => f.name));
  const [a, b] = [m.files.length, m.files.length + m.pictures.length];
  let next = b;
  return { files: all.slice(0, a), pictures: all.slice(a, b), messages: messages.map((f) => (f ? all[next++]! : null)) };
}

function show(m: MailMessage): ShownMail {
  const doc = m.html === null ? null : mailDocument(m);
  const named = names(m);
  const list = (files: MailFile[], shownAs: string[]) =>
    files.slice(0, MAX_LISTED).map((f, i) => ({ name: shownAs[i]!, size: f.data.length, runs: canRun(shownAs[i]!) }));
  const over = (n: number) => Math.max(0, n - MAX_LISTED);
  const notes = [...m.notes];
  if (doc && doc.missing > 0) addNote(notes, "missing-pictures", { n: doc.missing });
  return {
    source: m.source, subject: m.subject, from: m.from, to: m.to, cc: m.cc, bcc: m.bcc, date: m.date, dateText: m.dateText, zoneKnown: m.zoneKnown,
    html: doc && doc.html, blocked: doc?.blocked ?? 0, hosts: doc?.hosts ?? [],
    plain: m.plain && m.plain.slice(0, MAX_TEXT), headers: m.rawHeaders.slice(0, MAX_TEXT),
    cut: (doc?.cut ?? false) || (m.plain?.length ?? 0) > MAX_TEXT || m.rawHeaders.length > MAX_TEXT,
    files: list(m.files, named.files), pictures: list(m.pictures, named.pictures),
    messages: m.messages.slice(0, MAX_LISTED).map((x, i) => {
      const name = named.messages[i];
      return { subject: x.subject, from: x.from[0] ?? null, file: name ? { name, size: x.original!.data.length, runs: false } : null };
    }),
    unlisted: over(m.files.length) + over(m.pictures.length) + over(m.messages.length),
    notes: notes.slice(0, 40), signed: m.signed, signer: m.signer,
  };
}

function run(req: Exclude<MailRequest, { type: "open" }>): ShownMail | SavedFile {
  const m = find(req.path);
  if (req.type === "show") return show(m);
  const file = req.kind === "messages" ? messageFile(m.messages[req.index]!) : m[req.kind][req.index];
  const name = names(m)[req.kind][req.index];
  if (!file || !name) throw new Error("no such file");
  // Never the type that the mail claims: a page that is saved must not open on this site.
  return { blob: new Blob([file.data as BlobPart], { type: "application/octet-stream" }), name };
}

self.onmessage = async (e: MessageEvent<{ id: number; req: MailRequest }>) => {
  const { id, req } = e.data;
  try {
    if (req.type === "open") {
      root = null; // room for the next file
      root = openMail(new Uint8Array(await req.file.arrayBuffer()), req.file.name);
    }
    const result = req.type === "open" ? show(root!) : run(req);
    self.postMessage({ id, kind: "result", result } satisfies MailResponse);
  } catch (error) {
    const template = error instanceof MailError
      ? error.template
      : error instanceof DOMException
        ? "The browser could not read this file. It may have been moved or changed since you chose it."
        : error instanceof RangeError
          ? "This file is too large for the memory of this browser."
          : "This file could not be read. It may be damaged.";
    self.postMessage({ id, kind: "error", template } satisfies MailResponse);
  }
};
