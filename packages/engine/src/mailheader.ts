// Header lines of a mail: fields, encoded words (RFC 2047), parameters (RFC
// 2231), addresses (RFC 5322 §3.4) and dates (§3.3). Pure TS, no DOM.

import { concatBytes, decodeBase64, decodeText, hexValue, normaliseCharset, utf8Bytes } from "./mailtext";
import type { MailAddress, MailHeader } from "./mailtypes";

// ---------------------------------------------------------------------------
// The header block

export interface MailSplit {
  header: Uint8Array;
  body: Uint8Array;
}

/** The body begins after the first empty line, whatever line ends the file uses. */
export function splitMessage(data: Uint8Array): MailSplit {
  let lineStart = 0;
  let headerEnd = 0;
  for (let i = 0; i < data.length; i++) {
    const c = data[i];
    if (c !== 0x0a && c !== 0x0d) continue;
    const next = c === 0x0d && data[i + 1] === 0x0a ? i + 2 : i + 1;
    if (i === lineStart) return { header: data.subarray(0, headerEnd), body: data.subarray(next) };
    headerEnd = i;
    lineStart = next;
    i = next - 1;
  }
  return { header: data.subarray(0, lineStart === data.length ? headerEnd : data.length), body: data.subarray(data.length) };
}

export interface RawField {
  name: string;
  value: string;
}

const trimBlanks = (s: string): string => s.replace(/^[ \t]+|[ \t]+$/g, "");

/** Folded lines are joined; the blank that marks a fold stays (§2.2.3). A line without a colon gets an empty name. */
export function headerFields(text: string): RawField[] {
  const fields: { name: string; parts: string[] }[] = [];
  for (const line of text.split(/\r\n|\r|\n/)) {
    if (line === "") continue;
    if (line[0] === " " || line[0] === "\t") {
      fields[fields.length - 1]?.parts.push(line);
      continue;
    }
    const colon = line.indexOf(":");
    fields.push(colon < 0 ? { name: "", parts: [line] } : { name: trimBlanks(line.slice(0, colon)), parts: [line.slice(colon + 1)] });
  }
  return fields.map((f) => ({ name: f.name, value: trimBlanks(f.parts.join("")) }));
}

/** The first field of that name. */
export function field(fields: RawField[], name: string): string | null {
  return fields.find((f) => f.name.toLowerCase() === name)?.value ?? null;
}

// ---------------------------------------------------------------------------
// Encoded words: =?utf-8?B?…?=

interface Word {
  from: number;
  to: number;
  charset: string;
  encoding: string;
  text: string;
}

function wordBytes(w: Word): Uint8Array | null {
  if (w.encoding === "b") {
    const bytes = decodeBase64(utf8Bytes(w.text));
    return bytes.length === 0 && w.text !== "" ? null : bytes;
  }
  // Q: quoted-printable, with "_" for a blank.
  const raw = /^[\u0000-\u00ff]*$/.test(w.text) && /[\u0080-\u00ff]/.test(w.text) ? Uint8Array.from(w.text, (c) => c.charCodeAt(0)) : utf8Bytes(w.text);
  const out: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]!;
    if (c === 0x5f) out.push(0x20);
    else if (c === 0x3d) {
      const high = hexValue(raw[i + 1]), low = hexValue(raw[i + 2]);
      if (high < 0 || low < 0) return null;
      out.push((high << 4) | low);
      i += 2;
    } else out.push(c);
  }
  return Uint8Array.from(out);
}

function findWords(input: string): Word[] {
  const words: Word[] = [];
  // The next blank or "?=" after a place. Kept between words, so that a header of nothing but openings is read once.
  const stop = /\?=|[ \t]/g;
  let stopAt = -1, stops = false;
  for (let from = input.indexOf("=?"); from >= 0; from = input.indexOf("=?", from)) {
    const head = /^=\?([^?\s]{1,100})\?([bBqQ])\?/.exec(input.slice(from, from + 110));
    if (!head) {
      from += 2;
      continue;
    }
    const start = from + head[0].length;
    if (stopAt < start) {
      stop.lastIndex = start;
      const m = stop.exec(input);
      if (!m) break;
      stopAt = m.index;
      stops = m[0] === "?=";
    }
    if (!stops) {
      from = start;
      continue;
    }
    words.push({ from, to: stopAt + 2, charset: head[1]!, encoding: head[2]!.toLowerCase(), text: input.slice(start, stopAt) });
    from = stopAt + 2;
  }
  return words;
}

/** The decoded text. A word that cannot be decoded stays as written and is counted. */
export function decodeWords(input: string): { text: string; failures: number } {
  if (!input.includes("=?")) return { text: input, failures: 0 };
  const words = findWords(input);
  const blank = (from: number, to: number) => /^[ \t]*$/.test(input.slice(from, to));
  let text = "";
  let at = 0;
  let failures = 0;
  for (let i = 0; i < words.length;) {
    const first = words[i]!;
    // Neighbours in the same set are joined before decoding: senders cut characters in half.
    let end = i + 1;
    while (end < words.length && words[end]!.encoding === first.encoding && blank(words[end - 1]!.to, words[end]!.from) &&
      normaliseCharset(words[end]!.charset) === normaliseCharset(first.charset)) end++;
    const run = words.slice(i, end);
    const bytes = run.map(wordBytes);
    const whole = bytes.every((b) => b !== null) ? decodeText(concatBytes(bytes as Uint8Array[]), first.charset) : null;
    // Blanks between two encoded words belong to the encoding, not to the text (§6.2).
    if (i === 0 || !blank(at, first.from)) text += input.slice(at, first.from);
    if (whole !== null) text += whole;
    else {
      for (const [k, w] of run.entries()) {
        const alone = bytes[k] ? decodeText(bytes[k]!, w.charset) : null;
        if (alone === null) failures++;
        text += alone ?? input.slice(w.from, w.to);
      }
    }
    i = end;
    at = run[run.length - 1]!.to;
  }
  return { text: text + input.slice(at), failures };
}

export function decodeHeaders(fields: RawField[]): { headers: MailHeader[]; failures: number } {
  let failures = 0;
  const headers = fields.map((f) => {
    const d = decodeWords(f.value);
    failures += d.failures;
    return { name: f.name, value: d.text };
  });
  return { headers, failures };
}

// ---------------------------------------------------------------------------
// Values with parameters: text/plain; charset="utf-8"

export interface ParamValue {
  value: string;
  params: Map<string, string>;
}

function unquote(s: string): string {
  return s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"' ? s.slice(1, -1).replace(/\\([\s\S])/g, "$1") : s;
}

/** Cuts at `;` outside quotes, and leaves comments out. */
function segments(input: string): string[] {
  const out: string[] = [];
  let current = "", quoted = false, depth = 0;
  for (let i = 0; i < input.length; i++) {
    const c = input[i]!;
    if (c === "\\" && quoted) {
      current += c + (input[++i] ?? "");
    } else if (c === '"' && depth === 0) {
      quoted = !quoted;
      current += c;
    } else if (!quoted && c === "(") depth++;
    else if (!quoted && c === ")" && depth > 0) depth--;
    else if (!quoted && c === ";" && depth === 0) {
      out.push(current);
      current = "";
    } else if (depth === 0) current += c;
  }
  out.push(current);
  return out;
}

function percentBytes(s: string): Uint8Array {
  const raw = utf8Bytes(s);
  const out: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const high = raw[i] === 0x25 ? hexValue(raw[i + 1]) : -1, low = high >= 0 ? hexValue(raw[i + 2]) : -1;
    if (low >= 0) {
      out.push((high << 4) | low);
      i += 2;
    } else out.push(raw[i]!);
  }
  return Uint8Array.from(out);
}

export function parseParams(input: string): ParamValue {
  const [head, ...rest] = segments(input);
  const params = new Map<string, string>();
  const pieces = new Map<string, { n: number; text: string; extended: boolean }[]>();
  for (const segment of rest) {
    const s = segment.trim();
    const eq = s.indexOf("=");
    if (eq < 0) continue;
    const text = unquote(s.slice(eq + 1).trim());
    // name, name*, name*0, name*0* (RFC 2231)
    const m = /^([^*]*)(?:\*(\d{1,4}))?(\*)?$/.exec(s.slice(0, eq).trim().toLowerCase());
    if (!m) continue;
    const name = m[1]!;
    if (m[2] === undefined && !m[3]) {
      if (!params.has(name)) params.set(name, text);
      continue;
    }
    const list = pieces.get(name) ?? [];
    list.push({ n: Number(m[2] ?? 0), text, extended: Boolean(m[3]) });
    pieces.set(name, list);
  }
  for (const [name, list] of pieces) {
    list.sort((a, b) => a.n - b.n);
    // Only the first piece names the character set; the bytes are joined before they are decoded.
    let charset = "utf-8";
    const tagged = list[0]!.extended ? /^([^']*)'[^']*'([\s\S]*)$/.exec(list[0]!.text) : null;
    if (tagged) {
      charset = tagged[1] || charset;
      list[0]!.text = tagged[2]!;
    }
    const parts = list.map((p) => (p.extended ? percentBytes(p.text) : utf8Bytes(p.text)));
    const joined = Uint8Array.from(parts.flatMap((p) => [...p]));
    params.set(name, list.some((p) => p.extended) ? decodeText(joined, charset) ?? list.map((p) => p.text).join("") : list.map((p) => p.text).join(""));
  }
  return { value: head!.trim(), params };
}

// ---------------------------------------------------------------------------
// Addresses

function withoutComments(s: string): { text: string; comment: string } {
  if (!s.includes("(")) return { text: s, comment: "" };
  let text = "", comment = "", depth = 0, quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "\\") {
      const next = s[++i] ?? "";
      if (depth === 0) text += c + next;
      else comment += next;
    } else if (c === '"' && depth === 0) {
      quoted = !quoted;
      text += c;
    } else if (c === "(" && !quoted) {
      if (depth++ > 0) comment += c;
    } else if (c === ")" && !quoted && depth > 0) {
      comment += --depth > 0 ? c : " ";
    } else if (depth === 0) text += c;
    else comment += c;
  }
  return { text, comment: comment.trim() };
}

function oneAddress(raw: string): MailAddress | null {
  const input = raw.trim();
  const named = (name: string, address: string): MailAddress => ({ name: decodeWords(name).text || null, address });
  // The "<" of the address is the last one outside quotes and comments.
  let open = -1, quoted = false, depth = 0;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === "\\") i++;
    else if (c === '"' && depth === 0) quoted = !quoted;
    else if (quoted) continue;
    else if (c === "(") depth++;
    else if (c === ")" && depth > 0) depth--;
    else if (c === "<" && depth === 0) open = i;
  }
  const close = open < 0 ? -1 : input.indexOf(">", open);
  if (close >= 0) {
    // "<@relay.example:bob@example.com>": the route is not the address (§4.4).
    const address = withoutComments(input.slice(open + 1, close)).text.trim().replace(/^@[^:]*:/, "");
    return named(unquote(input.slice(0, open).trim()) || withoutComments(input.slice(close + 1)).comment, address);
  }
  const { text, comment } = withoutComments(input);
  const address = unquote(text.trim());
  return address === "" ? null : named(comment, address);
}

/** An address list. Names of groups are dropped, their members stay. */
export function parseAddresses(input: string): MailAddress[] {
  const items: string[] = [];
  let from = 0, quoted = false, depth = 0, angle = false, at = false;
  const cut = (end: number) => {
    items.push(input.slice(from, end));
    from = end + 1;
    at = false;
  };
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === "\\") i++;
    else if (c === '"' && depth === 0) quoted = !quoted;
    else if (quoted) continue;
    else if (c === "(") depth++;
    else if (c === ")" && depth > 0) depth--;
    else if (depth > 0) continue;
    else if (c === "<") angle = true;
    else if (c === ">") angle = false;
    else if (angle) continue;
    else if (c === "@") at = true;
    else if (c === "," || c === ";") cut(i);
    else if (c === ":" && !at) { // the name of a group ends here
      from = i + 1;
    }
  }
  cut(input.length);
  return items.map(oneAddress).filter((a): a is MailAddress => a !== null);
}

// ---------------------------------------------------------------------------
// Dates

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Zones by name, in hours. Those after the first two lines are not in the standard, but occur and are unambiguous. */
const ZONES: Record<string, number> = {
  ut: 0, gmt: 0, z: 0, utc: 0, est: -5, edt: -4, cst: -6, cdt: -5, mst: -7, mdt: -6, pst: -8, pdt: -7,
  wet: 0, west: 1, cet: 1, met: 1, mez: 1, cest: 2, mest: 2, mesz: 2, eet: 2, eest: 3, msk: 3,
  hkt: 8, sgt: 8, jst: 9, kst: 9, aest: 10, aedt: 11, nzst: 12, nzdt: 13,
};

export interface MailDate {
  ms: number;
  zoneKnown: boolean;
}

export function parseDate(input: string): MailDate | null {
  let t = withoutComments(input).text.replace(/,/g, " ").trim().split(/\s+/);
  if (t[0] !== undefined && !/^\d/.test(t[0])) t.shift(); // the day of the week
  const month = (s: string | undefined) => MONTHS.indexOf((s ?? "").slice(0, 3).toLowerCase());
  // "Jan  5 10:11:12 2004 +0100", the form of old Unix mailers
  if (month(t[0]) >= 0 && /^\d+:\d+/.test(t[2] ?? "")) {
    const year = t.slice(3).find((x) => /^\d{4}$/.test(x));
    t = [t[1]!, t[0]!, year ?? "", t[2]!, ...t.slice(3).filter((x) => x !== year)];
  }
  const day = Number(t[0]);
  const m = month(t[1]);
  const time = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/.exec(t[3] ?? "");
  if (!Number.isInteger(day) || day < 1 || day > 31 || m < 0 || !/^\d{2,4}$/.test(t[2] ?? "") || !time) return null;
  let year = Number(t[2]);
  if (t[2]!.length === 2) year += year <= 49 ? 2000 : 1900;
  else if (t[2]!.length === 3) year += 1900;
  let minutes = 0, zoneKnown = true;
  const zone = t[4];
  const offset = /^([+-])(\d{1,2})(\d\d)$/.exec(zone ?? "");
  const named = ZONES[(zone ?? "").toLowerCase()];
  if (offset) {
    minutes = (offset[1] === "-" ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3]));
    zoneKnown = !(offset[1] === "-" && minutes === 0); // "-0000": the zone is not known (§3.3)
  } else if (named !== undefined) {
    minutes = named * 60 + (t[5]?.toLowerCase() === "dst" ? 60 : 0);
  } else zoneKnown = false;
  const date = new Date(0);
  date.setUTCFullYear(year, m, day);
  date.setUTCHours(Number(time[1]), Number(time[2]), Number(time[3] ?? 0));
  const ms = date.getTime() - minutes * 60_000;
  return Number.isFinite(ms) && year >= 1900 ? { ms, zoneKnown } : null;
}
