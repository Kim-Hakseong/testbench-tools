// The rich text bodies of Outlook: compressed RTF ([MS-OXRTFCP]), the HTML that
// Outlook hides in RTF ([MS-OXRTFEX]), and the plain words of an RTF. Pure TS.

import { charsetOfCodepage, decodeForDisplay, hexValue, trimOff } from "./mailtext";

const PRELOAD =
  "{\\rtf1\\ansi\\mac\\deff0\\deftab720{\\fonttbl;}{\\f0\\fnil \\froman \\fswiss \\fmodern \\fscript \\fdecor MS Sans SerifSymbolArial" +
  "Times New RomanCourier{\\colortbl\\red0\\green0\\blue0\r\n\\par \\pard\\plain\\f0\\fs20\\b\\i\\u\\tab\\tx";

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

export interface RtfOutput {
  rtf: Uint8Array;
  /** False when the checksum is wrong or the end is missing. What came out is still given. */
  intact: boolean;
}

/** PidTagRtfCompressed to RTF, or null when it is neither compressed nor stored RTF. */
export function decompressRtf(input: Uint8Array): RtfOutput | null {
  if (input.length < 16) return null;
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const declaredEnd = 4 + view.getUint32(0, true);
  const rawSize = view.getUint32(4, true);
  const type = view.getUint32(8, true);
  const end = Math.min(input.length, Math.max(16, declaredEnd));
  let intact = declaredEnd <= input.length;
  if (type === 0x414c454d) { // "MELA": stored
    const contents = input.subarray(16, end);
    return { rtf: rawSize > 0 ? contents.subarray(0, rawSize) : contents, intact };
  }
  if (type !== 0x75465a4c) return null; // "LZFu"

  const dictionary = new Uint8Array(4096);
  for (let i = 0; i < PRELOAD.length; i++) dictionary[i] = PRELOAD.charCodeAt(i);
  let write = PRELOAD.length;
  // One control byte and eight references of two bytes give at most 136 bytes.
  const out = new Uint8Array(Math.ceil((end - 16) / 17 + 1) * 136);
  let n = 0;
  let at = 16;
  let finished = false;
  loop: while (at < end) {
    const control = input[at++]!;
    for (let bit = 0; bit < 8; bit++) {
      if (((control >> bit) & 1) === 0) {
        if (at >= end) break loop;
        out[n++] = dictionary[write] = input[at++]!;
        write = (write + 1) & 0xfff;
        continue;
      }
      if (at + 1 >= end) break loop;
      const word = (input[at]! << 8) | input[at + 1]!;
      at += 2;
      let read = word >> 4;
      if (read === write) {
        finished = true;
        break loop;
      }
      for (let k = (word & 0xf) + 2; k > 0; k--) {
        out[n++] = dictionary[write] = dictionary[read]!;
        read = (read + 1) & 0xfff;
        write = (write + 1) & 0xfff;
      }
    }
  }
  let crc = 0;
  for (let i = 16; i < end; i++) crc = CRC_TABLE[(crc ^ input[i]!) & 0xff]! ^ (crc >>> 8);
  if (!finished || crc >>> 0 !== view.getUint32(12, true)) intact = false;
  return { rtf: out.subarray(0, n), intact };
}

// ---------------------------------------------------------------------------
// Reading RTF

/** \fcharsetN of a font to a Windows code page. */
const FONT_PAGES: Record<number, number> = {
  0: 1252, 77: 10000, 128: 932, 129: 949, 134: 936, 136: 950, 161: 1253, 162: 1254, 163: 1258, 177: 1255, 178: 1256, 186: 1257, 204: 1251, 222: 874, 238: 1250,
};

interface Group {
  /** A destination that is not text: fonts, colours, pictures. */
  skipped: boolean;
  /** Between \htmlrtf and \htmlrtf0: the RTF twin of something that is there as HTML. */
  suppressed: boolean;
  inTag: boolean;
  fontTable: boolean;
  font: number;
  /** How many characters stand in for a \uN. */
  fallback: number;
}

interface Control {
  name: string;
  value: number | null;
  end: number;
}

const isLetter = (c: number | undefined): boolean => c !== undefined && (c | 0x20) >= 0x61 && (c | 0x20) <= 0x7a;

/** `\name-12` and the one blank that ends it, or null. */
function controlWord(b: Uint8Array, at: number): Control | null {
  if (b[at] !== 0x5c || !isLetter(b[at + 1])) return null;
  let end = at + 1;
  let name = "";
  for (; isLetter(b[end]); end++) if (name.length < 32) name += String.fromCharCode(b[end]!);
  let digits = end;
  const negative = b[digits] === 0x2d;
  if (negative) digits++;
  let value: number | null = null;
  for (let k = 0; k < 10 && b[digits]! >= 0x30 && b[digits]! <= 0x39; k++) value = (value ?? 0) * 10 + b[digits++]! - 0x30;
  if (value !== null) {
    end = digits;
    if (negative) value = -value;
  }
  if (b[end] === 0x20) end++;
  return { name, value, end };
}

/** Destinations of RTF whose words are not part of the text. */
const NOT_TEXT = new Set((
  "fonttbl colortbl stylesheet info pict object objdata header headerl headerr headerf footer footerl footerr footerf listtable " +
  "listoverridetable rsidtbl generator filetbl themedata colorschememapping datastore latentstyles pgdsctbl xmlnstbl fldinst revtbl " +
  "bkmkstart bkmkend annotation atnid atnauthor comment private nonshppict shppict userprops docvar author title subject keywords " +
  "doccomm company category buptim printim revtim creatim hlinkbase passwordhash pnseclvl pntext pntxta pntxtb listtext do sp sn sv"
).split(" "));

/** The same inside RTF that carries HTML, where \object and \pict have an HTML twin as well. */
const NOT_HTML = new Set("colortbl stylesheet info pict object pntext listtext header footer mhtmltag".split(" "));

const SIGNS = {
  text: { par: "\n", line: "\n", sect: "\n", page: "\n", row: "\n", tab: "\t", cell: "\t", emdash: "—", endash: "–", bullet: "•", lquote: "‘", rquote: "’", ldblquote: "“", rdblquote: "”", emspace: " ", enspace: " ", qmspace: " " },
  html: { par: "\r\n", line: "\r\n", tab: "\t", emdash: "&mdash;", endash: "&ndash;", bullet: "&bull;", lquote: "&lsquo;", rquote: "&rsquo;", ldblquote: "&ldquo;", rdblquote: "&rdquo;" },
} as const;

function readRtf(b: Uint8Array, mode: "text" | "html", defaultPage: number): string {
  const html = mode === "html";
  const signs: Record<string, string> = SIGNS[mode];
  const skipped = html ? NOT_HTML : NOT_TEXT;
  const out: string[] = [];
  let pending: number[] = []; // bytes that wait for their code page
  let pendingPage = defaultPage;
  let page = defaultPage;
  const fonts = new Map<number, number>();
  let tableFont = 0;
  let fallback = 0;
  const fresh = (): Group => ({ skipped: false, suppressed: false, inTag: false, fontTable: false, font: -1, fallback: 1 });
  const stack: Group[] = [];
  let group = fresh();
  let opened = false; // the group has just begun

  const flush = () => {
    if (pending.length === 0) return;
    out.push(decodeForDisplay(Uint8Array.from(pending), charsetOfCodepage(pendingPage)).text);
    pending = [];
  };
  const shown = () => !group.skipped && !group.suppressed && !group.fontTable;
  const emit = (text: string) => {
    if (!shown()) return;
    flush();
    out.push(text);
  };
  const emitByte = (c: number) => {
    if (fallback > 0) {
      fallback--;
      return;
    }
    if (!shown()) return;
    const own = group.inTag ? page : fonts.get(group.font) ?? page;
    if (own !== pendingPage) {
      flush();
      pendingPage = own;
    }
    pending.push(c);
  };

  for (let i = 0; i < b.length;) {
    const c = b[i]!;
    if (c === 0x7b) { // {
      stack.push(group);
      group = { ...group };
      opened = true;
      fallback = 0;
      i++;
      continue;
    }
    const first: boolean = opened;
    opened = false;
    if (c === 0x7d) { // }
      group = stack.pop() ?? fresh();
      fallback = 0;
      i++;
    } else if (c === 0x0a || c === 0x0d) {
      i++; // line breaks of the source are not text
      opened = first;
    } else if (c !== 0x5c) {
      emitByte(c);
      i++;
    } else {
      const word = controlWord(b, i);
      if (!word) {
        const symbol = b[i + 1];
        i += 2;
        if (symbol === 0x27) { // \'hh
          const high = hexValue(b[i]), low = hexValue(b[i + 1]);
          if (high >= 0 && low >= 0) {
            emitByte((high << 4) | low);
            i += 2;
          }
        } else if (symbol === 0x2a) { // \*: skip what follows, unless it is known
          const next = html ? controlWord(b, i) : null;
          if (next?.name === "htmltag") {
            i = next.end;
            group.inTag = true;
            group.suppressed = false;
          } else group.skipped = true;
        } else if (symbol === 0x5c || symbol === 0x7b || symbol === 0x7d) emitByte(symbol);
        else if (symbol === 0x7e) emit(html ? "&nbsp;" : "\u00a0");
        else if (symbol === 0x5f) emit(html ? "&shy;" : "‑");
        else if ((symbol === 0x0a || symbol === 0x0d) && !html) emit("\n");
        continue;
      }
      i = word.end;
      const { name, value } = word;
      if (skipped.has(name) && (html || first)) group.skipped = true;
      switch (name) {
        case "htmlrtf": if (html) group.suppressed = value !== 0; break;
        case "ansicpg": if (value) page = value; break;
        case "fonttbl": group.fontTable = true; break;
        case "f": if (group.fontTable) tableFont = value ?? 0; else group.font = value ?? 0; break;
        case "fcharset": {
          const own = FONT_PAGES[value ?? 0];
          // A font without a set of its own ("0") says nothing against the page of the document.
          if (group.fontTable && own !== undefined && (html || value !== 0)) fonts.set(tableFont, own);
          break;
        }
        case "plain": group.font = -1; break;
        case "uc": group.fallback = Math.min(Math.max(value ?? 1, 0), 16); break;
        case "u":
          emit(String.fromCharCode((value ?? 0) & 0xffff)); // halves of a pair meet in the string
          fallback = group.fallback;
          break;
        case "bin": i = Math.min(b.length, i + Math.max(0, value ?? 0)); break;
        default: if (signs[name] !== undefined) emit(signs[name]!);
      }
    }
  }
  flush();
  return out.join("");
}

/** The HTML that Outlook put into the RTF, or null when there is none. */
export function htmlFromRtf(rtf: Uint8Array): string | null {
  // \fromhtml1 is among the first ten tokens ([MS-OXRTFEX] §2.2.3.1).
  for (let i = 0, tokens = 0; tokens < 10; tokens++) {
    while (rtf[i] === 0x0a || rtf[i] === 0x0d) i++;
    if (rtf[i] === 0x7b) {
      i++;
      continue;
    }
    const word = controlWord(rtf, i);
    if (!word || word.name === "fromtext") return null;
    if (word.name === "fromhtml") return word.value === 1 ? readRtf(rtf, "html", 1252) : null;
    i = word.end;
  }
  return null;
}

/** The words of an RTF in reading order, without formatting. */
export function textFromRtf(rtf: Uint8Array, defaultPage = 1252): string {
  return readRtf(rtf, "text", defaultPage)
    .replace(/[\r\0]/g, "").split("\n").map((line) => trimOff(line, /\s/, false)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
