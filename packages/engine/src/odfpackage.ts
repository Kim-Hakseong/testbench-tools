// The parts of an OpenDocument file: .odt .ott .ods .ots .odp .otp .odg and the
// single-file forms .fodt .fods .fodp, with or without a password. Pure TS, no DOM.

import { Aes, argon2id, Blowfish, pbkdf2Sha1, sha1, sha256 } from "./odfcrypto";
import { addNote, LIMITS, OdfError, type OdfNote } from "./odftypes";
import { canonical, Node, parseXml, T_END, T_OPEN, XmlScanner } from "./odfxml";
import { inflate, Zip } from "./odfzip";

export type OdfKind = "text" | "sheet" | "slides" | "drawing";

export interface OdfInfo {
  title: string;
  creator: string;
  created: string;
  modified: string;
  generator: string;
}

interface Secret {
  size: number;
  algorithm: string;
  iv: Uint8Array;
  checksum: Uint8Array;
  checksumType: string;
  derivation: string;
  salt: Uint8Array;
  rounds: number;
  keySize: number;
  passes: number;
  memory: number;
  lanes: number;
  startKey: string;
}

const starts = (b: Uint8Array, ...x: number[]): boolean => x.every((v, i) => b[i] === v);
const text = (b: Uint8Array, to: number): string => new TextDecoder().decode(b.subarray(0, to));

function base64(s: string | undefined): Uint8Array {
  try {
    return Uint8Array.from(atob((s ?? "").replace(/[^A-Za-z0-9+/]/g, "")), (c) => c.charCodeAt(0));
  } catch {
    return new Uint8Array(0);
  }
}

const whole = (s: string | undefined, otherwise: number): number => (s !== undefined && /^\d{1,9}$/.test(s) ? Number(s) : otherwise);

const XML_PARTS = new Set(["content.xml", "styles.xml", "meta.xml", "settings.xml"]);

export class OdfPackage {
  kind: OdfKind = "text";
  encrypted = false;
  readonly notes: OdfNote[] = [];
  private zip: Zip | null = null;
  private flat: Uint8Array | null = null;
  private secrets = new Map<string, Secret>();
  private readonly keys = new Map<string, Uint8Array>();
  private readonly password: Uint8Array;
  /** See sha1(). */
  private faulty = false;
  private budget = LIMITS.total;

  constructor(data: Uint8Array, password: string | null = null) {
    // A password typed on a Mac may come in pieces (o and two dots); LibreOffice stores it in one.
    this.password = new TextEncoder().encode((password ?? "").normalize("NFC"));
    const zip = Zip.open(data);
    if (zip && zip.entries.length > 0) {
      this.zip = zip;
      this.open(password !== null);
    } else {
      if (starts(data, 0xd0, 0xcf, 0x11, 0xe0)) throw new OdfError("old-office");
      const head = canonical(data.subarray(0, 20_000));
      if (!text(head, 4000).includes("<") || !text(head, 20_000).includes("opendocument")) throw new OdfError("not-odf");
      this.flat = canonical(data);
    }
    this.findKind();
  }

  private open(given: boolean): void {
    let z = this.zip!;
    if (z.repaired) addNote(this.notes, "cut-short");
    this.readManifest(z);
    const whole = this.secrets.get("encrypted-package");
    const packed = z.entry("encrypted-package");
    if (whole && packed) {
      this.encrypted = true;
      if (!given) throw new OdfError("needs-password");
      const plain = this.decrypt(z.raw(packed), whole);
      const inner = plain && Zip.open(plain);
      if (!inner) throw new OdfError("wrong-password");
      z = this.zip = inner;
      this.secrets = new Map();
      this.readManifest(z);
    } else if (this.secrets.has("content.xml") || this.secrets.has("styles.xml")) { // a protected macro library alone does not matter
      this.encrypted = true;
      if (!given) throw new OdfError("needs-password");
      // Check the password on the smallest part, before anything big is unpacked.
      let first: string | null = null;
      const size = (name: string) => { const e = z.entry(name)!; return e.end - e.start; };
      for (const name of this.secrets.keys()) if (name.endsWith(".xml") && z.entry(name) && (first === null || size(name) < size(first))) first = name;
      const fits = () => first === null || this.decrypt(z.raw(z.entry(first)!), this.secrets.get(first)!) !== null;
      if (!fits()) {
        const n = this.password.length & 63;
        this.faulty = n >= 52 && n <= 55;
        if (!this.faulty || !fits()) throw new OdfError("wrong-password");
      }
    }
    if (z.entries.some((e) => /^(Basic|Scripts)\//.test(e.name) && !/(\/|script-lc\.xml)$/.test(e.name))) addNote(this.notes, "macros");
  }

  private readManifest(z: Zip): void {
    const m = z.file("META-INF/manifest.xml", 50_000_000);
    if (!m) return;
    for (const f of parseXml(canonical(m.bytes)).root.child("manifest:manifest")?.all("manifest:file-entry") ?? []) {
      const path = f.get("manifest:full-path");
      const e = f.child("manifest:encryption-data");
      if (path === undefined || !e) continue;
      const a = e.child("manifest:algorithm");
      const k = e.child("manifest:key-derivation");
      const n = (name: string, otherwise: number) => whole(k?.get(`loext:${name}`) ?? k?.get(`manifest:${name}`), otherwise);
      this.secrets.set(path, {
        size: whole(f.get("manifest:size"), 0),
        checksum: base64(e.get("manifest:checksum")),
        checksumType: (e.get("manifest:checksum-type") ?? "").toLowerCase(),
        algorithm: (a?.get("manifest:algorithm-name") ?? "").toLowerCase(),
        iv: base64(a?.get("manifest:initialisation-vector")),
        derivation: (k?.get("manifest:key-derivation-name") ?? "").toLowerCase(),
        salt: base64(k?.get("manifest:salt")),
        rounds: whole(k?.get("manifest:iteration-count"), 1024),
        keySize: whole(k?.get("manifest:key-size"), 16),
        passes: n("argon2-iterations", 3), memory: n("argon2-memory", 65536), lanes: n("argon2-lanes", 4),
        startKey: (e.child("manifest:start-key-generation")?.get("manifest:start-key-generation-name") ?? "SHA1").toLowerCase(),
      });
    }
  }

  private key(s: Secret): Uint8Array {
    // A file can ask for hours of work before the first letter. LibreOffice uses 100,000 rounds and 64 MB.
    if (s.rounds < 1 || s.rounds > 5_000_000 || ![16, 24, 32].includes(s.keySize)) throw new OdfError("damaged", "encryption");
    const argon = s.derivation.includes("argon2id");
    if (argon && (s.passes < 1 || s.lanes < 1 || s.lanes > 64 || s.memory < 8 * s.lanes || s.memory > 1_048_576 || s.passes * s.memory > 2_000_000)) throw new OdfError("damaged", "encryption");
    if (!argon && (s.derivation === "" || s.derivation.includes("pgp"))) throw new OdfError("recipient-keys");
    const id = [this.faulty, argon, s.startKey, s.salt, s.rounds, s.keySize, s.passes, s.memory, s.lanes].join("|");
    let key = this.keys.get(id);
    if (!key) {
      const start = s.startKey.includes("sha256") ? sha256(this.password) : sha1(this.password, this.faulty);
      key = argon
        ? argon2id(start, s.salt, { passes: s.passes, kibibytes: s.memory, lanes: s.lanes, length: s.keySize })
        : pbkdf2Sha1(start, s.salt, s.rounds, s.keySize);
      this.keys.set(id, key);
    }
    return key;
  }

  /** A part of the archive, decrypted and in the case of a whole package unpacked; null when the password is wrong. */
  private decrypt(d: Uint8Array, s: Secret): Uint8Array | null {
    const key = this.key(s);
    if (s.algorithm.includes("gcm")) {
      // LibreOffice puts the initialisation vector in front of the data, as XML encryption asks for.
      const body = s.iv.length > 0 && starts(d, ...s.iv) ? d.subarray(s.iv.length) : d;
      if (body.length < 16) return null;
      const plain = new Aes(key).openGcm(body.subarray(0, body.length - 16), s.iv, body.subarray(body.length - 16));
      return plain && this.unpack(plain, s.size);
    }
    let out: Uint8Array;
    if (s.algorithm.includes("aes") && s.iv.length === 16) {
      out = new Aes(key).decryptCbc(d, s.iv);
      const pad = out[out.length - 1] ?? 0;
      if (pad >= 1 && pad <= 16) out = out.subarray(0, out.length - pad);
    } else if (s.algorithm.includes("blowfish")) out = new Blowfish(key).decryptCfb(d, s.iv);
    else throw new OdfError("encryption", s.algorithm.slice(0, 80));
    if (s.checksum.length > 0) {
      const part = s.checksumType.includes("1k") ? out.subarray(0, 1024) : out;
      const sum = s.checksumType.includes("sha256") ? sha256(part) : sha1(part);
      if (sum.length !== s.checksum.length || !starts(sum, ...s.checksum)) return null;
    }
    return out;
  }

  private spend(n: number): void {
    this.budget -= n;
    if (this.budget < 0) throw new OdfError("too-large");
  }

  private unpack(packed: Uint8Array, size: number): Uint8Array | null {
    const u = inflate(packed, size, Math.min(LIMITS.part, this.budget));
    this.spend(u.bytes.length);
    return u.bytes.length > 0 ? u.bytes : null;
  }

  private findKind(): void {
    let type = "";
    if (this.flat) {
      const s = new XmlScanner(this.flat);
      for (let t = s.next(); t !== T_END; t = s.next()) if (t === T_OPEN) { type = s.get("office:mimetype") ?? ""; break; }
    } else {
      const m = this.zip!.file("mimetype", 1000);
      if (m) type = text(m.bytes, 1000);
    }
    const name = type.includes("opendocument") ? type.slice(type.lastIndexOf("opendocument")) : "";
    const kind: OdfKind | null = /spreadsheet/.test(name) ? "sheet" : /presentation/.test(name) ? "slides" : /graphics|drawing/.test(name) ? "drawing" : /text/.test(name) ? "text" : null;
    if (kind) {
      this.kind = kind;
      return;
    }
    if (this.zip && !this.zip.entry("content.xml")) {
      if (["word/document.xml", "xl/workbook.xml", "ppt/presentation.xml"].some((p) => this.zip!.entry(p))) throw new OdfError("new-office");
      if (this.zip.repaired && this.zip.entry("mimetype")) throw new OdfError("damaged");
      throw new OdfError("no-content");
    }
    // No type file: ask the content.
    const c = this.part("content.xml");
    if (!c || c.length === 0) throw new OdfError("damaged");
    const scan = new XmlScanner(c);
    for (let t = scan.next(); t !== T_END; t = scan.next()) {
      if (t !== T_OPEN) continue;
      for (const [tag, k] of [["office:spreadsheet", "sheet"], ["office:presentation", "slides"], ["office:drawing", "drawing"], ["office:text", "text"]] as const) {
        if (scan.named(tag)) {
          this.kind = k;
          return;
        }
      }
    }
    throw new OdfError(this.zip ? "no-content" : "not-odf");
  }

  /** A file of the package, unpacked and decrypted. For a single-file document every XML part is that file. */
  part(path: string): Uint8Array | null {
    if (this.flat) return XML_PARTS.has(path) ? this.flat : null;
    const z = this.zip!;
    const e = z.entry(path);
    if (!e) return null;
    const xml = path.endsWith(".xml");
    const s = this.secrets.get(path);
    const limit = Math.min(LIMITS.part, this.budget);
    let bytes: Uint8Array;
    let complete: boolean;
    if (s) {
      const packed = this.decrypt(z.raw(e), s);
      if (!packed) {
        addNote(this.notes, "part-locked", { name: path.slice(0, 100) });
        return null;
      }
      ({ bytes, complete } = inflate(packed, s.size, limit));
    } else {
      const f = z.file(path, limit);
      if (!f) return null;
      ({ bytes, complete } = f);
    }
    this.spend(bytes.length);
    if (!complete && bytes.length >= limit - 300) throw new OdfError("too-large", path.slice(0, 100));
    if (!complete && !z.repaired && xml) addNote(this.notes, "part-damaged", { name: path.slice(0, 100) });
    return xml ? canonical(bytes) : bytes;
  }

  /** True when the document is one XML file, whose styles and content are the same part. */
  get isFlat(): boolean {
    return this.flat !== null;
  }

  get info(): OdfInfo {
    const i: OdfInfo = { title: "", creator: "", created: "", modified: "", generator: "" };
    // Of a single-file document only the beginning: its body can be large.
    const b = this.flat ? this.flat.subarray(0, 200_000) : this.part("meta.xml");
    if (!b) return i;
    const root: Node = parseXml(b, 0, b.length, 100_000).root;
    const m = (root.child("office:document-meta") ?? root.child("office:document"))?.child("office:meta");
    const t = (n: string) => (m?.child(n)?.words ?? "").trim().slice(0, 500);
    i.title = t("dc:title");
    i.creator = t("dc:creator") || t("meta:initial-creator");
    i.created = t("meta:creation-date");
    i.modified = t("dc:date");
    i.generator = t("meta:generator");
    return i;
  }
}
