// What the OpenDocument reader (.odt, .ods, .odp) hands to a page. Pure TS, no DOM.

type Params = Record<string, string | number>;

/** `template` keeps its {placeholders}, so that a page can translate it. */
export interface OdfNote {
  code: OdfNoteCode;
  /** "damage": something is missing or may be wrong. "info": good to know. */
  level: "info" | "damage";
  template: string;
  params: Params;
}

const ERRORS = {
  "not-odf": "This is not an OpenDocument file. This page opens .odt, .ods, .odp and .odg files, and their templates.",
  "old-office": "This is an old Microsoft Office file with an OpenDocument name.",
  "new-office": "This is a Microsoft Office file with an OpenDocument name.",
  "no-content": "The file holds no document. It may be damaged, or a different kind of file.",
  "damaged": "This file is damaged or cut short and cannot be opened.",
  "needs-password": "This file is protected with a password.",
  "wrong-password": "The password does not fit. Upper and lower case count.",
  "recipient-keys": "This file is encrypted for certain recipients (OpenPGP), not with a password. It cannot be opened here.",
  "encryption": "This file uses a kind of encryption that cannot be opened here.",
  "too-large": "This file unfolds into more data than a browser can hold.",
} as const;

export type OdfErrorCode = keyof typeof ERRORS;

export class OdfError extends Error {
  readonly template: string;
  constructor(readonly code: OdfErrorCode, detail = "") {
    super(detail ? `${ERRORS[code]} (${detail})` : ERRORS[code]);
    this.name = "OdfError";
    this.template = ERRORS[code];
  }
}

const NOTES = {
  "cut-short": "The file is cut short or damaged. What could be read is shown.",
  "part-damaged": "A part of this file ({name}) is damaged. What could be read is shown; words or numbers may be wrong.",
  "part-locked": "A part of this file ({name}) could not be decrypted.",
  "too-much": "This document is too long to show in full. Only the beginning is shown.",
  "sheet-too-much": "This file has more cells than a browser can hold. The rest is missing.",
  "pictures": "{n} pictures or objects cannot be shown here ({kinds}). A box marks their place.",
  "linked": "{n} pictures lie on the web and were not loaded.",
  "hidden": "{n} passages are marked as hidden in this document and are not shown.",
  "rules": "Colours that a rule sets (conditional formatting) are not shown. The values are complete.",
  "macros": "This file holds macros. They were not run.",
} as const;

export type OdfNoteCode = keyof typeof NOTES;

const INFO = new Set<OdfNoteCode>(["pictures", "linked", "hidden", "rules", "macros"]);

export function addNote(notes: OdfNote[], code: OdfNoteCode, params: Params = {}): void {
  if (notes.some((n) => n.code === code && n.params.name === params.name)) return;
  if (notes.length < 40) notes.push({ code, level: INFO.has(code) ? "info" : "damage", template: NOTES[code], params });
}

/** Every text above, for the check that each has a translation. */
export const ODF_TEMPLATES: string[] = [...Object.values(ERRORS), ...Object.values(NOTES)];

/** What one file may cost. A small file can claim to hold a great deal. */
export const LIMITS = {
  /** Bytes of one unpacked part. */
  part: 1_000_000_000,
  /** Bytes of all unpacked parts together. */
  total: 2_000_000_000,
  /** Elements and texts of a document that is read as a tree. */
  nodes: 4_000_000,
  /** Characters of the page made from a document. */
  html: 12_000_000,
  /** Cells that a workbook stores, repeated ones counted once. */
  cells: 40_000_000,
};
