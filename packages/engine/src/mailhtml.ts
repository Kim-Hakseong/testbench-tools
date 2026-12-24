// The HTML of a mail, made safe to show. Mail is written by strangers.
//
// Nothing of the source is copied as markup. It is read the way a browser reads
// it (but for a missing quote), and a new document is written from a list of
// allowed tags and attributes, so a trick in the markup has no way into the
// result. Addresses that would fetch something are left out and counted;
// pictures that the mail carries are put in as data. The page shows the result in a frame without scripts, and the
// policy in its head forbids requests, should this file miss one. That is a
// second wall, not a reason to be careless here: Firefox 162 fetches a remote
// srcset before it reads the policy.
// Pure TS, no DOM.

import { binaryText, isBlank, trimOff } from "./mailtext";
import type { MailFile, MailMessage } from "./mailtypes";

export interface MailDocument {
  html: string;
  /** Remote pictures, style sheets and frames that were left out. */
  blocked: number;
  /** Where they would have come from, at most 20. */
  hosts: string[];
  /** Pictures the text names that the file does not hold. */
  missing: number;
  /** The text was too long to show in full, or its pictures were. */
  cut: boolean;
  /** Pictures of the mail that stand in the result. */
  drawn: Set<MailFile>;
}

const words = (s: string): Set<string> => new Set(s.split(" "));

const TAGS = words(
  "a abbr acronym address article aside b bdi bdo big blockquote body br caption center cite code col colgroup dd del details dfn dir div dl dt em " +
  "figcaption figure font footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li main mark menu nav nobr ol p pre q s samp section small span strike " +
  "strong sub summary sup table tbody td tfoot th thead time tr tt u ul var wbr",
);
const VOID = words("br col hr img wbr");
/** What stands inside these is not text for a reader. */
const HIDDEN = words("script style title iframe noframes noembed noscript template");
const ATTRIBUTES = words(
  "abbr align alink alt bgcolor border cellpadding cellspacing class clear color cols colspan compact dir face frame height hspace id lang link " +
  "noshade nowrap open reversed rowspan rules scope size span start summary text title type valign value vlink vspace width",
);
/** Attributes that fetch something, on tags that are left out or shown without it. */
const FETCHING = words("src href data poster background srcset lowsrc dynsrc");

const MAX_TEXT = 4_000_000; // characters of markup
const MAX_PICTURES = 48_000_000; // characters of base64
const MAX_NESTED = 200;

const POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

const HEAD =
  `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}">` +
  `<meta name="referrer" content="no-referrer"><meta http-equiv="x-dns-prefetch-control" content="off"><meta name="color-scheme" content="only light">` +
  `<meta name="viewport" content="width=device-width"><style>html{background:#fff;color:#1a1a1a}body{margin:12px;font:15px/1.5 system-ui,sans-serif;overflow-wrap:break-word}` +
  `pre{white-space:pre-wrap}img:not([src]){border:1px dashed #bbb;color:#767676;font:12px sans-serif}</style></head><body>`;

// ---------------------------------------------------------------------------
// Reading markup

interface Tag {
  name: string;
  closing: boolean;
  /** In order; the first of two with the same name counts. */
  attributes: Map<string, string>;
  end: number;
}

const isSpace = (c: string | undefined): boolean => c === " " || c === "\n" || c === "\t" || c === "\r" || c === "\f";

/** The tag at `at`, where a "<" and a letter or "</" and a letter stand. Null when it never ends. */
function readTag(s: string, at: number): Tag | null {
  let i = at + 1;
  const closing = s[i] === "/";
  if (closing) i++;
  const nameStart = i;
  while (i < s.length && !isSpace(s[i]) && s[i] !== "/" && s[i] !== ">") i++;
  const tag: Tag = { name: s.slice(nameStart, i).toLowerCase(), closing, attributes: new Map(), end: 0 };
  for (;;) {
    while (isSpace(s[i]) || s[i] === "/") i++;
    if (i >= s.length) return null;
    if (s[i] === ">") {
      tag.end = i + 1;
      return tag;
    }
    const start = i++; // an "=" here belongs to the name
    while (i < s.length && !isSpace(s[i]) && s[i] !== "/" && s[i] !== ">" && s[i] !== "=") i++;
    const name = s.slice(start, i).toLowerCase();
    while (isSpace(s[i])) i++;
    let value = "";
    if (s[i] === "=") {
      i++;
      while (isSpace(s[i])) i++;
      const quote = s[i];
      if (quote === '"' || quote === "'") {
        const end = s.indexOf(quote, i + 1);
        value = s.slice(i + 1, end < 0 ? s.length : end);
        // A ">" inside quotes belongs to the value, if these are its quotes. Where one is missing, as in
        // <font color="red>Hello</font><font color="blue">, the next one opens another value: the tag ends at
        // its ">", or the text up to that quote would be lost. (A browser loses it.)
        const sign = end < 0 || !/^[\s/>]?$/.test(s[end + 1] ?? "") ? value.indexOf(">") : -1;
        if (sign >= 0) {
          if (!tag.attributes.has(name)) tag.attributes.set(name, value.slice(0, sign));
          tag.end = i + 1 + sign + 1;
          return tag;
        }
        if (end < 0) return null;
        i = end + 1;
      } else {
        const from = i;
        while (i < s.length && !isSpace(s[i]) && s[i] !== ">") i++;
        value = s.slice(from, i);
      }
    }
    if (!tag.attributes.has(name)) tag.attributes.set(name, value);
  }
}

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", colon: ":", tab: "\t", newline: "\n", sol: "/", bsol: "\\", num: "#", lpar: "(",
  rpar: ")", period: ".", comma: ",", semi: ";", equals: "=", quest: "?", commat: "@", percnt: "%", lowbar: "_", excl: "!", ast: "*", hyphen: "-",
};

/** Character references of an attribute. One that is not known stays as text, never as a reference. */
function decodeReferences(s: string): string {
  return s.replace(/&(?:#x([0-9a-f]{1,8})|#([0-9]{1,8})|([a-z]{2,8}));?/gi, (all, hex?: string, decimal?: string, name?: string) => {
    if (name) return NAMED[name.toLowerCase()] ?? all;
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "\ufffd";
  });
}

const escapeAttribute = (s: string): string => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Browsers skip these inside an address. */
const cleanUrl = (s: string): string => trimOff(decodeReferences(s).replace(/[\t\n\r]/g, ""), /[\0- ]/);

// ---------------------------------------------------------------------------
// Writing the new document

class Writer {
  out: string[] = [];
  blocked = 0;
  cut = false;
  readonly hosts = new Set<string>();
  readonly missing = new Set<string>();
  readonly drawn = new Set<MailFile>();
  private readonly pictures = new Map<string, MailFile>();
  private readonly encoded = new Map<string, string>();
  private readonly listed = new Set<string>();
  private pictureSpace = MAX_PICTURES;

  /** `files`: what the text may name, but no browser draws. It is not missing. */
  constructor(pictures: MailFile[], files: MailFile[]) {
    for (const p of pictures) if (p.cid) this.pictures.set(p.cid.toLowerCase(), p);
    for (const f of files) if (f.cid) this.listed.add(f.cid.toLowerCase());
  }

  /** An address that would be fetched: the picture as data when the mail carries it, else null. `shown`: the result goes into the document. */
  private resource(raw: string, shown = false): string | null {
    const url = cleanUrl(raw);
    if (/^data:image\/[a-z0-9.+-]+[;,]/i.test(url)) return url;
    if (/^cid:/i.test(url)) return this.picture(url.slice(4), shown);
    const remote = /^(?:https?:)?[\\/]{2}([^\\/?#]*)/i.exec(url) ?? /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(url);
    if (remote) {
      this.blocked++;
      const host = remote[1]!.replace(/^.*@/, "").toLowerCase();
      if (host && this.hosts.size < 20) this.hosts.add(host.slice(0, 100));
    }
    return null;
  }

  private picture(reference: string, shown: boolean): string | null {
    let cid = reference;
    try {
      cid = decodeURIComponent(reference);
    } catch { /* a stray "%" */ }
    cid = cid.toLowerCase();
    const file = this.pictures.get(cid);
    if (!file) {
      if (!this.listed.has(cid)) this.missing.add(cid);
      return null;
    }
    let data = this.encoded.get(cid);
    if (data === undefined) {
      if (file.data.length > this.pictureSpace) {
        this.cut = true;
        return null;
      }
      // With a wrong type a browser looks at the bytes, as long as it says image.
      const type = /^image\/[a-z0-9.+-]+$/i.test(file.type) ? file.type : "image/png";
      data = `data:${type};base64,${btoa(binaryText(file.data))}`;
      this.encoded.set(cid, data);
    }
    // The same picture a thousand times would fill the memory.
    if (data.length > this.pictureSpace) {
      this.cut = true;
      return null;
    }
    this.pictureSpace -= data.length;
    if (shown) this.drawn.add(file);
    return data;
  }

  /** Style text without anything that fetches. */
  css(source: string, shown = false): string {
    let s = source.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, " ");
    // "\75 rl(" is "url(": letters are taken out of their disguise first.
    if (s.includes("\\")) {
      s = s.replace(/\\([0-9a-f]{1,6})(?:\r\n|[ \t\n\r\f])?/gi, (all, hex: string) => {
        const c = String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff));
        return /[a-z0-9_@(:/.-]/i.test(c) ? c : all;
      }).replace(/\\([g-z_@(:/.-])/gi, "$1");
    }
    s = s.replace(/@import\b[^;}]*(?:;|$)?/gi, (all) => {
      const url = /(?:url\(\s*)?["']?([^"')\s;]+)/i.exec(all.slice(7));
      if (url) this.resource(url[1]!);
      return "";
    });
    // image-set("a.png" 1x) and src("a.png") name a file without url().
    s = s.replace(/(?:-webkit-|-moz-)?image-set\s*\((?:[^()]|\([^()]*(?:\)|$))*(?:\)|$)|\bsrc\s*\([^)]*(?:\)|$)/gi, (all) => {
      for (const m of all.matchAll(/["']([^"']+)["']|url\(\s*([^"')\s]+)/gi)) this.resource(m[1] ?? m[2]!);
      return "none";
    });
    s = s.replace(/url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*(?:\)|$)?/gi, (_, a?: string, b?: string, c?: string) => {
      const data = this.resource(a ?? b ?? c ?? "", shown);
      return data ? `url("${data.replace(/["\\\n]/g, "")}")` : "none";
    });
    return s.replace(/</g, "\\3c ");
  }

  private srcset(value: string): void {
    for (const part of value.split(",")) this.resource(part.trim().split(/\s/)[0]!);
  }

  open(tag: Tag): void {
    let markup = `<${tag.name}`;
    for (const [name, value] of tag.attributes) {
      if (name === "style") {
        const style = this.css(decodeReferences(value), true);
        if (style.trim() !== "") markup += ` style="${escapeAttribute(style)}"`;
      } else if (name === "href") {
        if (tag.name !== "a") continue;
        const url = cleanUrl(value);
        // A new tab without this page as its opener or its sender. Nothing is loaded until someone clicks.
        if (/^(https?:|mailto:|tel:)/i.test(url)) markup += ` href="${escapeAttribute(url)}" title="${escapeAttribute(url)}" target="_blank" rel="noopener noreferrer nofollow"`;
      } else if (name === "srcset") this.srcset(value);
      else if (FETCHING.has(name)) {
        const shown = (tag.name === "img" && name === "src") || (name === "background" && /^(body|table|td|th|tr)$/.test(tag.name));
        const data = this.resource(value, shown);
        if (data && shown) markup += ` ${name}="${escapeAttribute(data)}"`;
      } else if (ATTRIBUTES.has(name) && !(tag.name === "a" && name === "title")) {
        markup += ` ${name}="${value.replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}"`;
      }
    }
    this.out.push(`${markup}>`);
  }

  /** A tag that is left out: only counts what it would have fetched. */
  skip(tag: Tag): void {
    if (tag.name === "a" || tag.name === "base" || tag.name === "area") return;
    for (const [name, value] of tag.attributes) {
      if (name === "srcset") this.srcset(value);
      else if (name === "style") this.css(decodeReferences(value));
      else if (FETCHING.has(name) && !(tag.name === "link" && !/stylesheet|icon|pre/i.test(tag.attributes.get("rel") ?? ""))) this.resource(value);
    }
  }
}

/** A picture of one or two dots is there to report that the mail was opened. */
const isDot = (tag: Tag): boolean => /^[0-2](px)?$/.test(tag.attributes.get("width") ?? "") || /^[0-2](px)?$/.test(tag.attributes.get("height") ?? "");

export function mailDocument(message: Pick<MailMessage, "html" | "pictures"> & { files?: MailFile[] }): MailDocument {
  const s = (message.html ?? "").replace(/\0/g, "");
  const w = new Writer(message.pictures, message.files ?? []);
  let length = 0; // of the markup written, without pictures
  let nested = 0;
  for (let at = 0; at < s.length;) {
    if (length > MAX_TEXT) {
      w.cut = true;
      break;
    }
    const open = s.indexOf("<", at);
    const end = open < 0 ? s.length : open;
    if (end > at) {
      const text = s.slice(at, Math.min(end, at + MAX_TEXT));
      w.out.push(text.replace(/>/g, "&gt;"));
      length += text.length;
      if (text.length < end - at) w.cut = true;
    }
    if (open < 0) break;

    const next = s[open + 1] ?? "";
    if (s.startsWith("<!--", open)) {
      if (s[open + 4] === ">" || s.startsWith("->", open + 4)) {
        at = s.indexOf(">", open) + 1;
        continue;
      }
      const close = /--!?>/g;
      close.lastIndex = open + 4;
      const found = close.exec(s);
      if (!found) break;
      at = found.index + found[0].length;
      continue;
    }
    if (next === "!" || next === "?" || (next === "/" && !/[a-z]/i.test(s[open + 2] ?? ""))) {
      const close = s.indexOf(">", open);
      if (close < 0) break;
      at = close + 1;
      continue;
    }
    if (!/[a-z/]/i.test(next)) {
      w.out.push("&lt;");
      length += 4;
      at = open + 1;
      continue;
    }

    const tag = readTag(s, open);
    if (!tag) break; // a browser drops a tag that never ends
    at = tag.end;
    length += tag.end - open;
    if (tag.closing) {
      if (TAGS.has(tag.name) && !VOID.has(tag.name) && tag.name !== "body") {
        w.out.push(`</${tag.name}>`);
        nested = Math.max(0, nested - 1);
      }
      continue;
    }
    if (HIDDEN.has(tag.name)) {
      w.skip(tag);
      const close = new RegExp(`</${tag.name}(?=[\\s/>])`, "gi");
      close.lastIndex = at;
      const found = close.exec(s);
      if (tag.name === "style") {
        const css = w.css(s.slice(at, Math.min(found?.index ?? s.length, at + MAX_TEXT)).replace(/<!--|-->/g, ""), true);
        w.out.push(`<style>${css}</style>`);
        length += css.length;
      }
      if (!found) break;
      at = found.index;
      continue;
    }
    if (!TAGS.has(tag.name)) {
      w.skip(tag);
      continue;
    }
    if (tag.name === "img") {
      const before = w.blocked;
      const place = w.out.length;
      w.open(tag);
      if (w.blocked > before && isDot(tag)) w.out.length = place;
      continue;
    }
    if (!VOID.has(tag.name) && tag.name !== "body" && ++nested > MAX_NESTED) continue; // deeper than any mail, and slow to lay out
    w.open(tag);
  }
  return { html: `${HEAD}${w.out.join("")}</body></html>`, blocked: w.blocked, hosts: [...w.hosts], missing: w.missing.size, cut: w.cut, drawn: w.drawn };
}

/** What browsers can draw, by its first bytes. A TIFF, a HEIC photo or a PDF would leave an empty frame. */
function drawable(b: Uint8Array): boolean {
  const head = binaryText(b.subarray(0, 1024));
  return /^(\x89PNG|\xff\xd8\xff|GIF8|BM|RIFF[^]{4}WEBP|\0\0\x01\0|[^]{4}ftypavi[fs])/.test(head) || /<svg[\s>]/i.test(head);
}
/** What Word puts beside a drawing for itself. Outlook does not list these either. */
const forOffice = (f: MailFile): boolean => /\.(wmz|emz|mso|thmx)$/i.test(f.name);

/**
 * A Content-ID says that the text may show a file, not that it does: Gmail and Exchange write one on
 * every attachment. Only what stands in the document is a picture of it; the rest is an attachment.
 */
export function sortPictures(m: MailMessage): MailMessage {
  if (m.pictures.length > 0) {
    const drawn = isBlank(m.html) ? new Set<MailFile>() : mailDocument(m).drawn;
    const isFile = (f: MailFile) => !(drawn.has(f) && drawable(f.data)) && !forOffice(f);
    m.files.push(...m.pictures.filter(isFile));
    m.pictures = m.pictures.filter((f) => !isFile(f));
  }
  return m;
}
