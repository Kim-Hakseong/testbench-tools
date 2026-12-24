// What a Publisher file holds after reading: pages with things to draw, in
// inches from the top left corner, and the texts that run through their frames.

const ERRORS = {
  "not-pub": "This is not a Publisher file. This page opens .pub files made by Microsoft Publisher.",
  "ssh-key": "This .pub file is a public key for SSH, not a Publisher document. It is a line of text; any text editor opens it.",
  "damaged": "This file is damaged or cut short and cannot be opened.",
  "too-old": "This file comes from Publisher 95 or older. Its format is not supported.",
  "too-complex": "This file asks for far more work than a real publication, so it was stopped. It may be damaged.",
  "no-pages": "No page could be read from this file.",
} as const;
export type PubErrorCode = keyof typeof ERRORS;

/** A file that cannot be opened. `template` is a sentence for the reader, in English and with a translation in the site's dictionaries. */
export class PubError extends Error {
  readonly code: PubErrorCode;
  readonly template: string;
  constructor(code: PubErrorCode, detail = "") {
    super(detail ? `${ERRORS[code]} (${detail})` : ERRORS[code]);
    this.name = "PubError";
    this.code = code;
    this.template = ERRORS[code];
  }
}

const NOTES = {
  "damaged": "Part of this file is damaged. What could be read is shown.",
  "pict": "Pictures in an old Macintosh format (PICT), not shown: {n}.",
  "picture": "Pictures that could not be read and are left out: {n}.",
  "metafile": "Drawings (WMF or EMF) with commands that this page does not know: {n}. Parts of them may be missing.",
  "missing-picture": "Pictures that are only linked and not in this file: {n}.",
  "wordart": "WordArt that bends or slants its letters is shown straight.",
  "text-over": "Text frames in which the text does not fit with the fonts of this device: {n}. It runs past the frame.",
  "shadow": "Soft and tilted shadows are left out.",
  "effect-3d": "Three-dimensional effects are left out; the shapes and letters are drawn flat.",
  "old-format": "This file comes from Publisher 97, 98 or 2000. Lines, fills and text positions of these versions are read only in part.",
  "too-many": "This file has very many objects. Only the first ones are drawn.",
  "blank": "No content was found on the pages. The file may use something this page cannot read.",
} as const;
export type PubNoteCode = keyof typeof NOTES;
export interface PubNote { code: PubNoteCode; template: string; params: Record<string, string | number> }

export const PUB_TEMPLATES: string[] = [...Object.values(ERRORS), ...Object.values(NOTES)];

export function addPubNote(notes: PubNote[], code: PubNoteCode, n?: number): void {
  const old = notes.find((x) => x.code === code);
  if (!old) notes.push({ code, template: NOTES[code], params: n === undefined ? {} : { n } });
  else if (n !== undefined) old.params.n = Number(old.params.n ?? 0) + n;
}

export type PubImageType = "png" | "jpeg" | "wmf" | "emf" | "tiff" | "bmp" | "gif" | "pict" | "unknown";
export interface PubImage { type: PubImageType; data: Uint8Array }

/** Text of one look. A tab is "\t", a line break "\n". */
export interface PubRun {
  text: string;
  font: string;
  /** Points. */
  size: number;
  bold: boolean;
  italic: boolean;
  color: string;
  underline: "none" | "single" | "words" | "double" | "dotted" | "dash" | "wave" | "thick";
  /** 1 raised, -1 lowered. */
  shift: 0 | 1 | -1;
  smallCaps: boolean;
  caps: boolean;
  shadow: boolean;
  outline: boolean;
  /** Width of the letters, 1 = as designed. */
  stretch: number;
  /** Stands for the number of the page. */
  page?: boolean;
}

/** Lengths in inches. */
export interface PubParagraph {
  runs: PubRun[];
  align: "left" | "center" | "right" | "justify";
  /** A factor, or points when `exact`. */
  spacing: number;
  exact: boolean;
  before: number;
  after: number;
  first: number;
  left: number;
  right: number;
  bullet: { char: number; font: string | null } | null;
  /** Kind of numbering, and the number it starts again with. */
  number: { kind: number; restart: number | null } | null;
  tabs: number[];
  dropLines: number;
  dropLetters: number;
}

/** An SVG path as letters and numbers. */
export type PubPath = (string | number)[];

export type PubFill =
  | { kind: "solid"; color: string; opacity: number }
  | { kind: "gradient"; shape: "linear" | "center" | "shape"; angle: number; corner: string | null; stops: { at: number; color: string; opacity: number }[] }
  | { kind: "picture"; image: number; tile: boolean; pattern: { fg: [number, number, number]; bg: [number, number, number] } | null };

export interface PubStroke {
  color: string;
  width: number;
  /** Lengths of dash and gap in turn, or null for a full line. */
  dash: number[] | null;
  round: boolean;
  begin: number;
  end: number;
}

export interface PubShadow { x: number; y: number; color: string; opacity: number }

/** Turns and mirrors a point: x' = a x + c y + e, y' = b x + d y + f. As in SVG. */
export type PubMatrix = [number, number, number, number, number, number];

export interface PubObstacle { id: number; x: number; y: number; w: number; h: number; left: number; top: number; right: number; bottom: number }

export interface PubCell { row: number; column: number; rows: number; columns: number; text: PubParagraph[] }

/**
 * `id` is the number of the object in the file. The path of a shape is turned already; `frame` is its box before that, for the picture inside.
 * `flow`: text that runs down the page (1) or up (2). `clear`: white in the picture lets through what is below.
 */
export type PubItem =
  | { kind: "shape"; id: number; path: PubPath; box: [number, number, number, number]; fill: PubFill | null; stroke: PubStroke | null; crop: [number, number, number, number] | null; recolor: [number, number, number] | null; brightness: number; contrast: number; shadow: PubShadow | null; frame: [number, number, number, number]; matrix: PubMatrix | null; clear?: boolean }
  | { kind: "picture"; id: number; image: number; x: number; y: number; w: number; h: number; recolor: [number, number, number] | null }
  | { kind: "text"; id: number; x: number; y: number; w: number; h: number; angle: number; padding: [number, number, number, number]; valign: "top" | "middle" | "bottom"; columns: number; gap: number; story: number; chain: number; wrap: PubObstacle[]; flow: 0 | 1 | 2 }
  | { kind: "table"; id: number; x: number; y: number; w: number; h: number; angle: number; columns: number[]; rows: number[]; cells: PubCell[]; rules: PubRule[] }
  | { kind: "wordart"; id: number; x: number; y: number; w: number; h: number; matrix: PubMatrix | null; type: number; text: string; font: string; bold: boolean; italic: boolean; vertical: boolean; align: number; size: number; fill: PubFill | null; stroke: PubStroke | null; shadow: PubShadow | null };

/** A line or a fill of a table, by the grid lines it runs along. */
export interface PubRule { kind: "fill" | "row" | "column"; row: number; column: number; toRow: number; toColumn: number; color: string; width: number }

export interface PubPage { number: number; items: PubItem[] }

export interface PubDocument {
  /** Version family of the file. */
  format: "2002" | "2000" | "97";
  width: number;
  height: number;
  pages: PubPage[];
  stories: Map<number, PubParagraph[]>;
  images: PubImage[];
  borderImages: PubImage[];
  notes: PubNote[];
}
