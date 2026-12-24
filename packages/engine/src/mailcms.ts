// S/MIME (RFC 5652): takes a signed mail out of its wrapper and reads who the
// certificate names. Nothing is checked: not the signature, not the chain, not
// the dates. Encrypted mail is recognised and refused. Pure TS, no DOM.

import { concatBytes, decodeBase64, binaryText, decodeText, isBlank, startsWith } from "./mailtext";
import { looksLikeEml, readEml } from "./mailmime";
import { emptyMessage, MailError, type MailFile, type MailMessage, type MailSigner } from "./mailtypes";

// ---------------------------------------------------------------------------
// ASN.1, as far as it is needed: BER and DER, open lengths, strings in pieces

interface Node {
  kind: number; // the class: 0 universal, 2 context
  tag: number;
  whole: Uint8Array;
  /** Null when the value consists of other values. */
  contents: Uint8Array | null;
  children: Node[];
}

const MAX_NODES = 200_000, MAX_NESTED = 32;

function parseAsn1(b: Uint8Array): Node {
  let nodes = 0;
  const bad = (): never => { throw new MailError("damaged", "S/MIME"); };
  const read = (at: number, end: number, depth: number): [Node, number] => {
    const start = at;
    if (depth > MAX_NESTED || ++nodes > MAX_NODES || at + 2 > end) bad();
    const first = b[at++]!;
    let tag = first & 0x1f;
    if (tag === 0x1f) {
      tag = 0;
      for (let c = 0x80; c & 0x80;) {
        if (at >= end || tag > 0xffffff) bad();
        c = b[at++]!;
        tag = tag * 128 + (c & 0x7f);
      }
    }
    const made = (first & 0x20) !== 0;
    const node: Node = { kind: first >> 6, tag, whole: b, contents: null, children: [] };
    if (at >= end) bad();
    let length = b[at++]!;
    if (length === 0x80) {
      if (!made) bad();
      for (;;) {
        if (at + 2 > end) bad();
        if (b[at] === 0 && b[at + 1] === 0) break;
        const [child, next] = read(at, end, depth + 1);
        node.children.push(child);
        at = next;
      }
      at += 2;
      node.whole = b.subarray(start, at);
      return [node, at];
    }
    if (length & 0x80) {
      const count = length & 0x7f;
      if (count > 4 || at + count > end) bad();
      length = 0;
      for (let i = 0; i < count; i++) length = length * 256 + b[at++]!;
    }
    const stop = at + length;
    if (stop > end) bad();
    if (!made) node.contents = b.subarray(at, stop);
    while (made && at < stop) {
      const [child, next] = read(at, stop, depth + 1);
      node.children.push(child);
      at = next;
    }
    node.whole = b.subarray(start, stop);
    return [node, stop];
  };
  return read(0, b.length, 0)[0];
}

const isSequence = (n: Node | undefined): n is Node => n?.kind === 0 && n.tag === 16;
const isSet = (n: Node | undefined): n is Node => n?.kind === 0 && n.tag === 17;
const isContext = (n: Node | undefined, tag: number): n is Node => n?.kind === 2 && n.tag === tag;

function oid(n: Node | undefined): string {
  if (n?.kind !== 0 || n.tag !== 6 || !n.contents?.length) return "";
  const parts: number[] = [];
  let v = 0;
  for (const c of n.contents) {
    v = v * 128 + (c & 0x7f);
    if (c & 0x80) continue;
    parts.push(v);
    v = 0;
  }
  const first = parts.shift() ?? 0;
  return [first < 80 ? Math.floor(first / 40) : 2, first < 80 ? first % 40 : first - 80, ...parts].join(".");
}

/** The bytes of a string, its pieces joined. */
const octets = (n: Node): Uint8Array => n.contents ?? concatBytes(n.children.map(octets));

function nodeText(n: Node | undefined): string | null {
  if (n?.kind !== 0) return null;
  if (n.tag === 30) return decodeText(octets(n), "utf-16be");
  if (![12, 19, 20, 22, 26].includes(n.tag)) return null;
  const bytes = octets(n);
  return decodeText(bytes, "utf-8") ?? decodeText(bytes, "windows-1252");
}

function nodeTime(n: Node | undefined): number | null {
  const s = n?.kind === 0 && n.contents && (n.tag === 23 || n.tag === 24) ? binaryText(n.contents) : "";
  const full = n?.tag === 23 ? (Number(s.slice(0, 2)) >= 50 ? "19" : "20") + s : s;
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?/.exec(full);
  return m && Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0));
}

// ---------------------------------------------------------------------------
// The certificate of the signer

function nameAttribute(name: Node | undefined, wanted: string): string | null {
  for (const set of name?.children ?? []) {
    for (const pair of set.children) if (oid(pair.children[0]) === wanted) return nodeText(pair.children[1]);
  }
  return null;
}

const COMMON_NAME = "2.5.4.3", EMAIL = "1.2.840.113549.1.9.1", ALT_NAME = "2.5.29.17";

function signerOf(certificates: Node[], info: Node | undefined): MailSigner | null {
  const read = certificates.flatMap((certificate) => {
    const f = [...(certificate.children[0]?.children ?? [])];
    if (isContext(f[0], 0)) f.shift(); // the version
    if (f.length < 6) return [];
    let email = nameAttribute(f[4], EMAIL);
    for (const extension of email === null ? f.find((n) => isContext(n, 3))?.children[0]?.children ?? [] : []) {
      if (oid(extension.children[0]) !== ALT_NAME) continue;
      try {
        const alt = parseAsn1(octets(extension.children[extension.children.length - 1]!)).children.find((n) => isContext(n, 1));
        if (alt?.contents) email = binaryText(alt.contents);
      } catch { /* a certificate without a readable address */ }
    }
    const signer: MailSigner = {
      name: nameAttribute(f[4], COMMON_NAME), email, issuer: nameAttribute(f[2], COMMON_NAME),
      notBefore: nodeTime(f[3]!.children[0]), notAfter: nodeTime(f[3]!.children[1]),
    };
    return [{ id: binaryText(f[2]!.whole) + binaryText(f[0]!.whole), signer }];
  });
  // The signature names its certificate by issuer and number.
  const [issuer, serial] = isSequence(info?.children[1]) ? info.children[1].children : [];
  const id = issuer && serial ? binaryText(issuer.whole) + binaryText(serial.whole) : null;
  return (read.find((c) => c.id === id) ?? read[0])?.signer ?? null;
}

interface Signed {
  /** Null when the signature stands beside its text (smime.p7s). */
  content: Uint8Array | null;
  signer: MailSigner | null;
}

function openCms(data: Uint8Array): Signed {
  const root = parseAsn1(data);
  const type = oid(root.children[0]);
  if (type === "1.2.840.113549.1.7.3" || type === "1.2.840.113549.1.9.16.1.23") throw new MailError("encrypted");
  if (type !== "1.2.840.113549.1.7.2") throw new MailError("unsupported", type);
  const parts = root.children[1]?.children[0]?.children ?? [];
  if (!isSequence(parts[2])) throw new MailError("damaged", "S/MIME");
  const wrapped = parts[2].children[1]?.children[0];
  const certificates = parts.find((n) => isContext(n, 0))?.children ?? [];
  const infos = parts.filter(isSet).pop()?.children ?? [];
  return { content: wrapped ? octets(wrapped) : null, signer: signerOf(certificates, infos[0]) };
}

// ---------------------------------------------------------------------------
// Files and messages

const PKCS = [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01];

function isCms(data: Uint8Array): boolean {
  if (data[0] !== 0x30) return false;
  for (let i = 1; i < 64; i++) if (startsWith(data.subarray(i, i + PKCS.length), PKCS)) return true;
  return false;
}

/** The binary form of a file that may be base64 text. */
function toDer(data: Uint8Array): Uint8Array {
  if (data[0] === 0x30) return data;
  const head = binaryText(data.subarray(0, 512));
  if (!/^-----BEGIN/.test(head) && !/^MI[A-Za-z0-9+/=\r\n]*$/.test(head)) return data;
  return decodeBase64(Uint8Array.from(binaryText(data).replace(/^-----.*$/gm, ""), (c) => c.charCodeAt(0)));
}

/** Is this file S/MIME on its own (.p7m)? */
export const looksLikeCms = (data: Uint8Array): boolean => isCms(data) || isCms(toDer(data.subarray(0, 512)));

const MAX_LAYERS = 4;

export function readCms(data: Uint8Array, name: string, layer = 0): MailMessage {
  const { content, signer } = openCms(toDer(data));
  if (!content) throw new MailError("signature-only");
  let inner: MailMessage;
  if (layer < MAX_LAYERS && isCms(content)) inner = readCms(content, name, layer + 1);
  else if (looksLikeEml(content)) inner = unwrapSigned(readEml(content), layer + 1);
  else {
    // What was signed is a file, not a mail: "contract.pdf.p7m" holds "contract.pdf".
    inner = emptyMessage("eml");
    const stem = name.replace(/(\.p7[mcs])+$/i, "");
    inner.files = [{ name: stem.includes(".") ? stem : "signed-content", type: "application/octet-stream", cid: null, data: content }];
  }
  inner.signed = true;
  inner.signer = signer ?? inner.signer;
  return inner;
}

/** A message whose only content is a signed wrapper becomes the message inside. */
export function unwrapSigned(outer: MailMessage, layer = 0): MailMessage {
  if (layer > MAX_LAYERS) return outer;
  const only = outer.files.length === 1 ? outer.files[0]! : null;
  const opaque = (f: MailFile) => /^application\/(x-)?pkcs7-mime$/i.test(f.type) || /\.p7m$/i.test(f.name);
  const bare = isBlank(outer.plain) && isBlank(outer.html);
  // Outlook also writes the text of a signed mail into the .msg itself, and beside it the one attachment
  // that is the whole mail. Its real files are only in there.
  const whole = !!only && !bare && outer.source === "msg" &&
    ((/^multipart\/signed\b/i.test(only.type) && looksLikeEml(only.data)) || (/^smime\.p7m$/i.test(only.name) && (looksLikeCms(only.data) || looksLikeEml(only.data))));
  if (only && whole) {
    try {
      const inner = unwrapSigned({ ...outer, plain: null, html: null, files: [{ ...only, name: "smime.p7m" }] }, layer);
      if (!isBlank(inner.plain) || !isBlank(inner.html)) return inner;
    } catch (e) {
      if (!(e instanceof MailError)) throw e; // encrypted or damaged: it stays a file
    }
    return outer;
  }
  if (only && opaque(only) && bare) {
    let inner: MailMessage;
    if (looksLikeCms(only.data)) inner = readCms(only.data, only.name, layer + 1);
    else if (looksLikeEml(only.data)) inner = unwrapSigned(readEml(only.data), layer + 1); // a .msg keeps a signed mail whole
    else return outer;
    // Who, what and when come from what was signed; the way it travelled from the outside.
    return {
      ...inner, source: outer.source,
      headers: outer.headers.length > 0 ? outer.headers : inner.headers, rawHeaders: outer.rawHeaders || inner.rawHeaders,
      from: inner.from.length > 0 ? inner.from : outer.from, to: inner.to.length > 0 ? inner.to : outer.to,
      cc: inner.cc.length > 0 ? inner.cc : outer.cc, bcc: inner.bcc.length > 0 ? inner.bcc : outer.bcc,
      subject: inner.subject ?? outer.subject, date: inner.date ?? outer.date, dateText: inner.dateText ?? outer.dateText,
      zoneKnown: inner.date === null ? outer.zoneKnown : inner.zoneKnown, notes: [...outer.notes, ...inner.notes],
    };
  }
  const signature = outer.files.find((f) => /^application\/(x-)?pkcs7-signature$/i.test(f.type) || /\.p7s$/i.test(f.name));
  if (signature) {
    try {
      const { signer } = openCms(toDer(signature.data));
      return { ...outer, signed: true, signer, files: outer.files.filter((f) => f !== signature) };
    } catch (e) {
      if (!(e instanceof MailError)) throw e;
    }
  }
  return outer;
}
