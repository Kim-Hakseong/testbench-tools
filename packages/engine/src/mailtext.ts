// Bytes to text for the mail reader: character sets, transfer encodings. Pure TS, no DOM.
//
// Mail names its character set in many spellings, and often wrongly. The labels
// here lead to what mailers mean by them (WHATWG names where they exist), and
// decodeForDisplay says when it had to guess.

/** The value of a hexadecimal digit, or -1. */
export function hexValue(byte: number | undefined): number {
  if (byte === undefined) return -1;
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30;
  const letter = byte | 0x20;
  return letter >= 0x61 && letter <= 0x66 ? letter - 0x57 : -1;
}

/** One character for each byte, 0 to 255. */
export function binaryText(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192) as unknown as number[]);
  return out;
}

export const utf8Bytes = (s: string): Uint8Array => new TextEncoder().encode(s);

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function startsWith(bytes: Uint8Array, head: ArrayLike<number>): boolean {
  for (let i = 0; i < head.length; i++) if (bytes[i] !== head[i]) return false;
  return true;
}

/**
 * Cuts characters off the ends. Not a regular expression: `[ ]+$` reads a long
 * run of blanks again for every blank in it, and mail is written by strangers.
 */
export function trimOff(s: string, chars: RegExp, start = true): string {
  let from = 0, to = s.length;
  while (start && from < to && chars.test(s[from]!)) from++;
  while (to > from && chars.test(s[to - 1]!)) to--;
  return s.slice(from, to);
}

/** Where the line break that starts at `at` ends. CR CR LF, from a file converted twice, is one line break too. */
export function lineBreakEnd(data: Uint8Array, at: number): number {
  if (data[at] !== 0x0d) return at + 1;
  if (data[at + 1] === 0x0a) return at + 2;
  return data[at + 1] === 0x0d && data[at + 2] === 0x0a ? at + 3 : at + 1;
}

export const normaliseLines = (s: string): string => s.replace(/\r?\r\n|\r/g, "\n");
export const isBlank = (s: string | null | undefined): boolean => !s || !/\S/.test(s.replace(/\0/g, ""));

// ---------------------------------------------------------------------------
// Character sets

/** Spellings TextDecoder does not know, and the ones where mailers mean something else. */
const ALIASES: Record<string, string> = {
  "euckr": "euc-kr", "cp949": "euc-kr", "ms949": "euc-kr", "uhc": "euc-kr", "x-windows-949": "euc-kr",
  "cp932": "shift_jis", "ms932": "shift_jis", "cp943": "shift_jis",
  "cp936": "gbk", "windows-936": "gbk", "euc-cn": "gbk", "cp950": "big5", "windows-950": "big5",
  "iso-2022-jp-1": "iso-2022-jp", "iso-2022-jp-ms": "iso-2022-jp", "cp50220": "iso-2022-jp", "cp50221": "iso-2022-jp",
  "eucjp": "euc-jp", "ansi": "windows-1252", "cp874": "windows-874", "latin-1": "windows-1252", "latin-9": "iso-8859-15",
  "utf-8-sig": "utf-8", "cp65001": "utf-8", "koi8": "koi8-r",
  "cp437": "ibm437", "437": "ibm437", "cp850": "ibm850", "850": "ibm850", "cp858": "ibm850", "ibm858": "ibm850",
  "cp852": "ibm852", "852": "ibm852", "unicode-1-1-utf-7": "utf-7", "x-gbk": "gbk",
};

/** Upper halves of the DOS code pages that TextDecoder lacks. */
const DOS: Record<string, string> = {
  ibm437: "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0",
  ibm850: "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0",
  ibm852: "ÇüéâäůćçłëŐőîŹÄĆÉĹĺôöĽľŚśÖÜŤťŁ×čáíóúĄąŽžĘę¬źČş«»░▒▓│┤ÁÂĚŞ╣║╗╝Żż┐└┴┬├─┼Ăă╚╔╩╦╠═╬¤đĐĎËďŇÍÎě┘┌█▄ŢŮ▀ÓßÔŃńňŠšŔÚŕŰýÝţ´\u00ad˝˛ˇ˘§÷¸°¨˙űŘř■\u00a0",
};

const C1 = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";

/** Windows-1252 has a character for every byte, so this cannot fail. */
export const windows1252 = (bytes: Uint8Array): string =>
  binaryText(bytes).replace(/[\u0080-\u009f]/g, (c) => C1[c.charCodeAt(0) - 0x80]!);

/** Lower case, no quotes, no RFC 2231 language suffix ("utf-8*de"). */
export function normaliseCharset(label: string): string {
  const s = label.trim().toLowerCase().replace(/["']/g, "").replace(/\*.*$/, "");
  return ALIASES[s] ?? s;
}

const decoders = new Map<string, TextDecoder | null>();
function decoder(label: string): TextDecoder | null {
  let d = decoders.get(label);
  if (d === undefined) {
    try {
      d = new TextDecoder(label, { fatal: true });
    } catch {
      d = null; // a name no browser knows
    }
    if (decoders.size < 200) decoders.set(label, d);
  }
  return d;
}

const isAscii = (bytes: Uint8Array): boolean => {
  for (let i = 0; i < bytes.length; i++) if (bytes[i]! > 0x7f) return false;
  return true;
};

function strict(bytes: Uint8Array, label: string): string | null {
  try {
    return decoder(label)?.decode(bytes) ?? null;
  } catch {
    return null;
  }
}

/** RFC 2152: runs of base64 of UTF-16 between "+" and "-". */
function decodeUtf7(bytes: Uint8Array): string | null {
  if (!isAscii(bytes)) return null;
  return binaryText(bytes).replace(/\+([A-Za-z0-9+/]*)-?/g, (_, run: string) => {
    if (run === "") return "+";
    const units = decodeBase64(utf8Bytes(run));
    let out = "";
    for (let i = 0; i + 1 < units.length; i += 2) out += String.fromCharCode((units[i]! << 8) | units[i + 1]!);
    return out;
  });
}

/** Two 7-bit encodings that browsers refuse to decode: their high bits are put back, then the 8-bit set reads them. */
function shifted(bytes: Uint8Array, label: "iso-2022-kr" | "hz-gb-2312"): string | null {
  if (!isAscii(bytes)) return null;
  const text = binaryText(bytes);
  const high = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) | 0x80);
  const [clean, run, charset] = label === "iso-2022-kr"
    ? [text.replace(/\x1b\$\)C/g, ""), /\x0e([^\x0f\n]*)\x0f?/g, "euc-kr"] as const
    : [text.replace(/~\r?\n/g, ""), /~\{((?:[^~]|~(?!\}))*)(?:~\}|$)/g, "gbk"] as const;
  const out = clean.replace(run, (all, s: string) => strict(high(s), charset) ?? all);
  return label === "iso-2022-kr" ? out : out.replace(/~~/g, "~");
}

/** The text, or null when the name is unknown or the bytes do not fit it. */
export function decodeText(bytes: Uint8Array, charset: string | null): string | null {
  const label = normaliseCharset(charset ?? "us-ascii");
  if (label === "" || label === "unknown-8bit") return strict(bytes, "utf-8");
  if (["us-ascii", "ascii", "ansi_x3.4-1968", "646"].includes(label)) return isAscii(bytes) ? binaryText(bytes) : null;
  if (label === "utf-7") return decodeUtf7(bytes);
  if (label === "iso-2022-kr" || label === "hz-gb-2312") return shifted(bytes, label);
  if (label === "iso-2022-jp") {
    // Browsers refuse two switches in a row, which is what two joined pieces of a subject give. The first has no effect.
    const clean = binaryText(bytes).replace(/\x1b(?:\([BIJ]|\$[@B])(?=\x1b[($])/g, "");
    try {
      // A decoder of its own: Chrome keeps the state of the last text.
      return new TextDecoder(label, { fatal: true }).decode(Uint8Array.from(clean, (c) => c.charCodeAt(0)));
    } catch {
      return null;
    }
  }
  if (label === "utf-16" || label === "unicode") {
    const little = startsWith(bytes, [0xff, 0xfe]) || (label === "unicode" && !startsWith(bytes, [0xfe, 0xff]));
    return utf16(bytes, !little).replace(/^\ufeff/, "");
  }
  // Windows programs write their own set under the name of the ISO one, which has no signs from 80 to 9F.
  const windows = WINDOWS_FOR_ISO[label];
  if (windows && bytes.some((b) => b >= 0x80 && b < 0xa0)) {
    const plain = manyUtf8(bytes);
    if (plain !== null) return plain;
    if (label !== "iso-8859-15") return strict(bytes, windows) ?? strict(bytes, label);
    return strict(bytes, label)!.replace(/[\u0080-\u009f]/g, (c) => C1[c.charCodeAt(0) - 0x80]!);
  }
  const dos = DOS[label];
  if (dos) return binaryText(bytes).replace(/[\u0080-ÿ]/g, (c) => dos[c.charCodeAt(0) - 0x80]!);
  const known = decoder(label);
  if (known?.encoding === "windows-1252") {
    // The commonest wrong label. Bytes that make sense as UTF-8 are UTF-8: Western text does not by chance.
    return isAscii(bytes) ? binaryText(bytes) : strict(bytes, "utf-8") ?? windows1252(bytes);
  }
  if (known && SINGLE_BYTE.test(known.encoding)) return manyUtf8(bytes) ?? strict(bytes, label);
  return known ? strict(bytes, label) : null;
}

const WINDOWS_FOR_ISO: Record<string, string> = {
  "iso-8859-2": "windows-1250", "latin2": "windows-1250", "iso-8859-7": "windows-1253", "greek": "windows-1253", "iso-8859-8": "windows-1255", "iso-8859-8-i": "windows-1255",
  "iso-8859-13": "windows-1257", "iso-8859-15": "windows-1252",
};
/** Without Thai, where any two consonants look like a letter in UTF-8. */
const SINGLE_BYTE = /^(windows-125[0-8]|iso-8859-(?!11)\d+(-i)?|koi8-[ru]|macintosh)$/;

/** The text as UTF-8 under a wrong label, if it is UTF-8 and has enough letters outside ASCII that this is no accident. */
function manyUtf8(bytes: Uint8Array): string | null {
  if (isAscii(bytes)) return null;
  const text = strict(bytes, "utf-8");
  return text !== null && (/[\u0800-\uffff]/.test(text) || (text.match(/[^\0-\x7f]/g)?.length ?? 0) >= 3) ? text : null;
}

export function utf16(bytes: Uint8Array, bigEndian = false): string {
  return new TextDecoder(bigEndian ? "utf-16be" : "utf-16le", { ignoreBOM: true }).decode(bytes.subarray(0, bytes.length & ~1));
}

/**
 * Text without a usable label is Korean only if its high bytes stand next to
 * each other. A Western letter outside ASCII stands alone, and makes a pair only
 * with the ASCII letter behind it, which the Korean code page allows for rare
 * syllables: "Än". Two such letters in a row happen ("AÇÃO", "Größe"), four do not.
 */
function looksKorean(bytes: Uint8Array): boolean {
  const isLetter = (at: number) => /[a-z]/i.test(String.fromCharCode(bytes[at] ?? 0));
  let korean = 0, western = 0;
  const end = Math.min(bytes.length, 65536);
  for (let i = 0; i < end;) {
    const first = bytes[i]!;
    if (first < 0x80) {
      i++;
      continue;
    }
    const start = i;
    while (bytes[i]! >= 0xa1 && bytes[i + 1]! >= 0xa1) i += 2;
    const pairs = (i - start) / 2;
    if (pairs >= 2) korean += pairs;
    else if (pairs === 1 && first < 0xb0) {
      // One sign, “ or × or ：. As Western text most are two signs in a row, which nobody writes but in "¡¿Qué?".
      if (bytes[start + 1]! < 0xc0 && !(first === 0xa1 && bytes[start + 1] === 0xbf && isLetter(i))) korean++;
    } else if (pairs === 1 && first <= 0xc8) { // the rows of Hangul
      if (isLetter(start - 1) && isLetter(i)) western++;
      else korean++;
    }
    if (pairs === 0) {
      if (isLetter(i + 1)) western++;
      i += 2;
    }
  }
  return korean > western;
}

export interface Decoded {
  text: string;
  /** The character set that was used. */
  charset: string;
  /** The label was missing or wrong and the text may show wrong letters. */
  guessed: boolean;
}

const MULTIBYTE = /^(utf-8|euc-kr|shift_jis|sjis|euc-jp|iso-2022-jp|gbk|gb2312|gb18030|big5|ks_c_5601-1987)$/;

/** Always gives a text, and says when it is a guess. */
export function decodeForDisplay(bytes: Uint8Array, charset: string | null): Decoded {
  const label = normaliseCharset(charset ?? "us-ascii");
  const text = decodeText(bytes, label);
  if (text !== null) return { text, charset: label || "utf-8", guessed: false };
  const unicode = strict(bytes, "utf-8");
  if (unicode !== null) return { text: unicode, charset: "utf-8", guessed: false };
  if (MULTIBYTE.test(label)) {
    // A few broken bytes in a text that otherwise fits its label: keep the label.
    const loose = new TextDecoder(label).decode(bytes);
    let broken = 0, sound = 0;
    for (let i = 0; i < loose.length; i++) if (loose[i] === "\ufffd") broken++; else if (loose.charCodeAt(i) > 0x7f) sound++;
    if (broken < sound) return { text: loose, charset: label, guessed: true };
  }
  if (looksKorean(bytes)) {
    const korean = strict(bytes, "euc-kr");
    // Cyrillic text comes in pairs too, but gives mostly Chinese signs here.
    if (korean !== null && (korean.match(/[\uac00-\ud7a3]/g)?.length ?? 0) * 2 > (korean.match(/[^\0-\x7f]/g)?.length ?? 0)) return { text: korean, charset: "euc-kr", guessed: true };
  }
  return { text: windows1252(bytes), charset: "windows-1252", guessed: true };
}

/** 8-bit text of a Windows code page. Some files name UTF-16 (1200) for text that is not: there would be a zero in it. */
export function decodePage(bytes: Uint8Array, page: number): string {
  return decodeForDisplay(bytes, (page === 1200 || page === 1201) && !bytes.includes(0) ? null : charsetOfCodepage(page)).text;
}

/** A Windows code page number as a name decodeText knows. */
export function charsetOfCodepage(page: number): string {
  switch (page) {
    case 932: return "shift_jis";
    case 936: return "gbk";
    case 949: case 51949: return "euc-kr";
    case 950: return "big5";
    case 874: return "windows-874";
    case 1200: return "utf-16le";
    case 1201: return "utf-16be";
    case 65000: return "utf-7";
    case 65001: return "utf-8";
    case 437: case 850: case 852: case 866: return `ibm${page}`;
    case 10000: return "macintosh";
    case 20127: return "us-ascii";
    case 20866: return "koi8-r";
    case 21866: return "koi8-u";
    case 38598: return "iso-8859-8";
    case 50220: case 50221: case 50222: return "iso-2022-jp";
    case 50225: return "iso-2022-kr";
    case 51932: return "euc-jp";
    case 52936: return "hz-gb-2312";
    case 51936: case 54936: return "gb18030";
  }
  if (page >= 1250 && page <= 1258) return `windows-${page}`;
  if (page >= 28591 && page <= 28606) return `iso-8859-${page - 28590}`;
  return "windows-1252";
}

// ---------------------------------------------------------------------------
// Transfer encodings (RFC 2045 §6)

const BASE64 = new Int8Array(256).fill(-1);
for (const [i, c] of [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].entries()) BASE64[c.charCodeAt(0)] = i;

/** Skips what is not base64, and keeps what arrived of a text that was cut short. */
export function decodeBase64(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(Math.floor((data.length * 3) / 4) + 3);
  let n = 0, acc = 0, bits = 0;
  for (let i = 0; i < data.length; i++) {
    const c = data[i]!;
    const v = BASE64[c]!;
    if (v < 0) {
      if (c === 0x3d) acc = bits = 0; // "=" ends a run
      continue;
    }
    acc = ((acc << 6) | v) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (acc >> bits) & 0xff;
    }
  }
  return out.subarray(0, n);
}

export function decodeQuotedPrintable(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  let n = 0;
  let solid = 0; // where the last character that is not a blank ended
  for (let i = 0; i < data.length;) {
    const c = data[i]!;
    if (c === 0x0d || c === 0x0a) {
      n = solid; // blanks at the end of a line are not part of the text
      out[n++] = c;
      i++;
      solid = n;
    } else if (c === 0x3d) {
      const a = data[i + 1], b = data[i + 2];
      const high = hexValue(a), low = hexValue(b);
      if (a === 0x0a) i += 2;
      else if (a === 0x0d) i += b === 0x0a ? 3 : 2;
      else if (high >= 0 && low >= 0) {
        out[n++] = (high << 4) | low;
        i += 3;
      } else {
        out[n++] = c; // a lone "=": wrong, but dropping it would change the text
        i++;
      }
      solid = n;
    } else {
      out[n++] = c;
      i++;
      if (c !== 0x20 && c !== 0x09) solid = n;
    }
  }
  return out.subarray(0, n);
}

/** The first file of a uuencoded text, or null when there is none. */
export function decodeUu(data: Uint8Array): Uint8Array | null {
  const text = binaryText(data);
  const begin = /(?:^|[\r\n])begin(-base64)? [^\r\n]*[\r\n]+/.exec(text);
  if (!begin) return null;
  if (begin[1]) {
    const from = begin.index + begin[0].length, end = text.indexOf("====", from);
    return decodeBase64(data.subarray(from, end < 0 ? undefined : end));
  }
  const out: number[] = [];
  let at = begin.index + begin[0].length;
  while (at < text.length) {
    let end = text.indexOf("\n", at);
    if (end < 0) end = text.length;
    const line = text.slice(at, end).replace(/\r$/, "");
    at = end + 1;
    if (line === "end") break;
    if (line === "") continue;
    const six = (i: number) => (i < line.length ? (line.charCodeAt(i) - 32) & 63 : 0);
    const stop = out.length + six(0);
    for (let i = 1; out.length < stop && i < line.length; i += 4) {
      const word = (six(i) << 18) | (six(i + 1) << 12) | (six(i + 2) << 6) | six(i + 3);
      for (const shift of [16, 8, 0]) if (out.length < stop) out.push((word >> shift) & 0xff);
    }
  }
  return Uint8Array.from(out);
}

export function decodeTransfer(data: Uint8Array, encoding: string | null): Uint8Array {
  // "base64 (comment)" and "base64;" occur.
  switch (/^[^\s;(]*/.exec((encoding ?? "").trim().toLowerCase())![0]) {
    case "base64": return decodeBase64(data);
    case "quoted-printable": return decodeQuotedPrintable(data);
    case "x-uuencode": case "uuencode": case "x-uue": case "uue": return decodeUu(data) ?? data;
    default: return data;
  }
}
