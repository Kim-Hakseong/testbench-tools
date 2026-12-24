import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canRun, MAIL_TEMPLATES, MailError, mailDocument, openMail, safeFileName, uniqueNames, type MailAddress, type MailFile, type MailMessage } from "./mail";
import { decodeWords, parseAddresses, parseDate, parseParams } from "./mailheader";
import { decodeForDisplay, decodeQuotedPrintable, decodeText } from "./mailtext";
import { decompressRtf, htmlFromRtf, textFromRtf } from "./mailrtf";

// The golden mails belong to the private repository of our app and are not published. Where they are missing, their tests are skipped.
const GOLDEN = new URL("../vectors/mail.json", import.meta.url);
const golden = existsSync(GOLDEN);
const vectors = (golden ? JSON.parse(readFileSync(GOLDEN, "utf8")) : { files: {} }) as { files: Record<string, Want> };
const load = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../vectors/mail/${name}`, import.meta.url)));
/** The sample that the page offers. */
const sample = (): Uint8Array => new Uint8Array(readFileSync(new URL("../../../apps/web/public/samples/sample-winmail.dat", import.meta.url)));
const SAMPLE_FILES = ["PO-2026-031 signed.pdf", "Delivery schedule Q2.csv", "Price list 2026.txt"];
const MIXED = "Subject: =?UTF-8?B?w4RuZGVydW5n?=\r\nFrom: A <a@example.com>\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/html\r\n\r\n<p>Hi <img src=\"https://example.com/p.gif\"></p>\r\n--b\r\nContent-Type: text/csv; name=a.csv\r\nContent-Transfer-Encoding: base64\r\n\r\nYSxiCjEsMgo=\r\n--b--\r\n";
const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
const latin1 = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));
const sha = (b: Uint8Array | string): string => createHash("sha256").update(b).digest("hex");
const eml = (s: string): MailMessage => openMail(bytes(s.replace(/\n/g, "\r\n")), "x.eml");
const person = (a: MailAddress): string => (a.name ? `${a.name} <${a.address}>` : a.address);
const people = (list: MailAddress[]): string => list.map(person).join(", ");
const files = (list: MailFile[]) => list.map((f) => ({ name: f.name, size: f.data.length, sha256: sha(f.data) }));
const codes = (m: MailMessage): string[] => m.notes.map((n) => n.code);
const html = (body: string, pictures: MailFile[] = []) => mailDocument({ html: body, pictures });
/** The document without its fixed head. */
const shown = (body: string, pictures: MailFile[] = []): string => html(body, pictures).html.split("</style></head><body>")[1]!.replace(/<\/body><\/html>$/, "");

interface Want {
  error?: string;
  subject?: string;
  from?: string;
  to?: string;
  cc?: string;
  date?: string;
  plain?: string;
  plainSha256?: string;
  html?: string | null;
  files?: { name: string; size: number; sha256: string }[];
  pictures?: { name: string; size: number; sha256: string }[];
  messages?: Want[];
  blocked?: number;
  hosts?: string[];
  signer?: { name: string; email: string; issuer: string };
}

function check(m: MailMessage, want: Want): void {
  expect(m.subject).toBe(want.subject);
  if (want.from !== undefined) expect([people(m.from), m.from[0]!.address]).toContain(want.from);
  if (want.to !== undefined) expect(people(m.to)).toBe(want.to);
  if (want.cc !== undefined) expect(people(m.cc)).toBe(want.cc);
  if (want.date !== undefined) expect(m.date).toBe(Date.parse(want.date));
  if (want.plain !== undefined) expect(m.plain).toBe(want.plain);
  if (want.plainSha256 !== undefined) expect([sha(m.plain!), sha(m.plain!.replace(/\n/g, "\r\n")), sha(m.plain!.trimEnd())]).toContain(want.plainSha256);
  if (want.html !== undefined) expect(m.html).toBe(want.html);
  if (want.files) expect(files(m.files)).toEqual(want.files);
  if (want.pictures) expect(files(m.pictures)).toEqual(want.pictures);
  if (want.messages) {
    expect(m.messages.length).toBe(want.messages.length);
    want.messages.forEach((w, i) => check(m.messages[i]!, w));
  }
  if (want.blocked !== undefined) expect(mailDocument(m).blocked).toBe(want.blocked);
  if (want.hosts) expect(mailDocument(m).hosts).toEqual(want.hosts);
  if (want.signer) {
    expect(m.signed).toBe(true);
    expect(m.signer).toMatchObject(want.signer);
  }
}

describe.skipIf(!golden)("golden files", () => {
  for (const [name, want] of Object.entries(vectors.files)) {
    it(name, () => {
      if (want.error) expect(() => openMail(load(name), name)).toThrow(expect.objectContaining({ code: want.error }));
      else check(openMail(load(name), name), want);
    });
  }

  it("says what is missing from a damaged or cut winmail.dat", () => {
    expect(codes(openMail(load("syn_bad_checksum.tnef"), ""))).toEqual(["checksum"]);
    expect(codes(openMail(load("syn_truncated.tnef"), ""))).toEqual(["cut-short", "no-data"]);
    expect(codes(openMail(load("syn_meeting.tnef"), ""))).toContain("calendar");
    expect(codes(openMail(load("syn_rtf_only.tnef"), ""))).toEqual(["rtf-body"]);
  });

  it("reads .msg in old code pages, with a body in RTF, and names what it cannot save", () => {
    const old = openMail(load("ansi_japanese.msg"), "");
    expect([old.subject, old.plain]).toEqual(["日本語のタイトル", "本文です。\n"]);
    expect(openMail(load("rtf_html.msg"), "").html).toBe('<p>Hello<img src="http://tracker.invalid/p.gif"></p>');
    expect(openMail(load("rtf_text.msg"), "").plain).toBe("First line\nSecond line");
    expect(codes(openMail(load("attach_byref.msg"), ""))).toEqual(["linked"]);
    expect(codes(openMail(load("attach_storage.msg"), ""))).toEqual(["ole"]);
  });

  it("keeps an attached .msg as a file too", () => {
    const m = openMail(load("syn_attached_msg.tnef"), "");
    expect(openMail(m.messages[0]!.original!.data, "x.msg").subject).toBe("3분기 실적 검토");
  });

  it("does not change the bytes it is given", () => {
    for (const name of Object.keys(vectors.files)) {
      const data = load(name), copy = data.slice();
      try {
        mailDocument(openMail(data, name));
      } catch { /* the encrypted one */ }
      expect(sha(data)).toBe(sha(copy));
    }
  });
});

describe("the published sample", () => {
  it("opens with its text and its three files", () => {
    const data = sample(), copy = data.slice(), m = openMail(data, "winmail.dat");
    expect([m.source, m.subject]).toEqual(["tnef", "Purchase order PO-2026-031 (winmail.dat)"]);
    expect(m.plain).toContain("the signed order, the delivery schedule and the price list.");
    expect(m.files.map((f) => f.name)).toEqual(SAMPLE_FILES);
    expect(new TextDecoder().decode(m.files[1]!.data)).toContain("2026-03-14,Support,300.00");
    expect(sha(data)).toBe(sha(copy));
  });

  it("reads an .eml with a picture from the internet and a file", () => {
    const m = openMail(bytes(MIXED), "x.eml");
    expect([m.subject, m.files.map((f) => f.name), mailDocument(m).hosts]).toEqual(["Änderung", ["a.csv"], ["example.com"]]);
  });
});

describe("what is not a mail", () => {
  const code = (data: Uint8Array, name: string) => {
    try {
      openMail(data, name);
    } catch (e) {
      return e instanceof MailError ? e.code : e;
    }
    return null;
  };
  it("is refused with a reason", () => {
    expect(code(bytes("Saved game\nlevel=3\nscore=1200\n"), "save.dat")).toBe("not-winmail");
    expect(code(bytes("%PDF-1.4\n1 0 obj\n<</Type: x>>"), "a.pdf")).toBe("not-mail");
    expect(code(new Uint8Array(0), "winmail.dat")).toBe("not-winmail");
    // The first eight bytes of a compound file, then nothing.
    expect(code(Uint8Array.from({ length: 700 }, (_, i) => [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1][i] ?? 0), "a.msg")).toBe("damaged");
  });
});

describe("internet mail", () => {
  it("reads a file whose lines end in CR CR LF", () => {
    const m = openMail(bytes("From: a@x.de\nSubject: Hallo\n  Welt\nContent-Type: multipart/mixed; boundary=b\n\n--b\nContent-Type: text/plain\n\nOne.\n\nTwo.\n--b\nContent-Type: text/csv; name=a.csv\n\na;b\n--b--\n".replace(/\n/g, "\r\r\n")), "x.eml");
    expect([m.subject, m.plain, m.files.map((f) => f.name)]).toEqual(["Hallo  Welt", "One.\n\nTwo.", ["a.csv"]]);
    // A CR alone still ends a line, and two of them still end the header.
    const old = openMail(bytes("From: a@x.de\rSubject: x\r\rtext"), "x.eml");
    expect([old.subject, old.plain]).toEqual(["x", "text"]);
  });

  it("keeps the first part when it has no header lines", () => {
    // RFC 2046 §5.1: a part may begin with the empty line. Reading on to the next empty line loses its first paragraph.
    const m = eml('Subject: x\nContent-Type: multipart/mixed; boundary=b\n\n--b\n\nFirst paragraph.\n\nSecond paragraph.\n--b\nContent-Type: text/plain\n\nFooter.\n--b--\n');
    expect(m.plain).toBe("First paragraph.\n\nSecond paragraph.\nFooter.");
  });

  it("does not take the beginning of an inner boundary for its own", () => {
    const m = eml('Subject: x\nContent-Type: multipart/mixed; boundary="b"\n\n--b\nContent-Type: multipart/alternative; boundary="b-alt"\n\n--b-alt\nContent-Type: text/plain\n\nplain\n--b-alt\nContent-Type: text/html\n\n<b>rich</b>\n--b-alt--\n--b--\n');
    expect([m.plain, m.html]).toEqual(["plain", "<b>rich</b>"]);
  });

  it("shows text that stands below a file, and an invitation as a file", () => {
    const m = eml("Subject: x\nContent-Type: multipart/mixed; boundary=b\n\n--b\nContent-Type: text/plain\n\nabove\n--b\nContent-Type: application/pdf; name=a.pdf\n\nx\n--b\nContent-Type: text/plain\n\nbelow\n--b\nContent-Type: text/calendar\n\nBEGIN:VCALENDAR\n--b--\n");
    expect(m.plain).toBe("above\nbelow");
    expect(m.files.map((f) => f.name)).toEqual(["a.pdf", "part-1.4.ics"]);
  });

  it("opens a winmail.dat inside an .eml in its place", () => {
    const data = btoa(String.fromCharCode(...sample()));
    const m = eml(`Subject: outer\nContent-Type: multipart/mixed; boundary=b\n\n--b\n\nouter text\n--b\nContent-Type: application/ms-tnef; name="winmail.dat"\nContent-Transfer-Encoding: base64\n\n${data}\n--b--\n`);
    expect([m.subject, m.plain]).toEqual(["outer", "outer text"]);
    expect(m.files.map((f) => f.name)).toEqual(SAMPLE_FILES);
    expect(codes(m)).toEqual(["winmail"]);
  });

  it("opens messages inside messages up to 16 deep and keeps the rest as a file", () => {
    let s = "Subject: end\n\nx";
    for (let i = 0; i < 40; i++) s = `Subject: ${i}\nContent-Type: message/rfc822\n\n${s}`;
    let m = eml(s), depth = 0;
    for (; m.messages[0]; m = m.messages[0]) depth++;
    expect([depth, m.files.length, codes(m)]).toEqual([16, 1, ["too-deep"]]);
  });
});

describe("header lines", () => {
  it("decodes encoded words, joined where a character was cut in half", () => {
    expect(decodeWords("=?utf-8?Q?Gr=C3=BC=C3=9Fe?= aus =?iso-8859-1?q?K=F6ln?=").text).toBe("Grüße aus Köln");
    expect(decodeWords("=?utf-8?B?ww==?= =?utf-8?B?vA==?=").text).toBe("ü");
    expect(decodeWords("=?ISO-2022-JP?B?GyRCJUYlOSVIGyhC?= =?ISO-2022-JP?B?GyRCJUYlOSVIGyhC?=").text).toBe("テストテスト");
    expect(decodeWords("=?nonsense?B?AAAA?= x")).toEqual({ text: "=?nonsense?B?AAAA?= x", failures: 1 });
  });
  it("reads address lists with commas in names, comments and groups", () => {
    expect(people(parseAddresses('"Meier, Anna" <a@x.de>, b@x.de (Ben), Team: c@x.de, d@x.de;'))).toBe("Meier, Anna <a@x.de>, Ben <b@x.de>, c@x.de, d@x.de");
    expect(parseAddresses("undisclosed-recipients:;")).toEqual([]);
  });
  it("reads dates as mailers write them", () => {
    expect(parseDate("Tue, 03 Mar 2026 14:05:07 +0900 (KST)")).toEqual({ ms: Date.UTC(2026, 2, 3, 5, 5, 7), zoneKnown: true });
    expect(parseDate("3 Mar 26 14:05 MEZ")).toEqual({ ms: Date.UTC(2026, 2, 3, 13, 5), zoneKnown: true });
    expect(parseDate("Tue, 3 Mar 2026 14:05:07 -0000")!.zoneKnown).toBe(false);
    expect(parseDate("yesterday")).toBeNull();
  });
  it("puts split and percent-coded file names together", () => {
    expect(parseParams("attachment; filename*0*=utf-8''%C3%9Cber; filename*1*=sicht%20; filename*2=\"2026.pdf\"").params.get("filename")).toBe("Übersicht 2026.pdf");
    expect(parseParams('text/plain; name="a;b.txt"; charset=utf-8').params.get("name")).toBe("a;b.txt");
  });
});

describe("letters", () => {
  const cases: [string, string, string][] = [
    ["windows-1252", "\x80 Gr\xfc\xdfe", "€ Grüße"], ["iso-8859-2", "\xb1\xe6\xea", "ąćę"], ["windows-1251", "\xcf\xf0\xe8\xe2\xe5\xf2", "Привет"], ["koi8-r", "\xf0\xd2\xc9", "При"],
    ["cp850", "M\x81ller", "Müller"], ["ibm437", "\x9c\xe1", "£ß"], ["cp852", "\x88", "ł"], ["shift_jis", "\x93\xfa\x96\x7b", "日本"], ["iso-2022-jp", "\x1b$BF|K\\\x1b(B", "日本"], ["euc-jp", "\xc6\xfc\xcb\xdc", "日本"],
    ["ks_c_5601-1987", "\xc7\xd1\xb1\xdb", "한글"], ["iso-2022-kr", "\x1b$)C\x0eGQ1[\x0f ok", "한글 ok"], ["gb2312", "\xd6\xd0\xce\xc4", "中文"], ["hz-gb-2312", "~{VPND~} ok", "中文 ok"], ["big5", "\xa4\xa4\xa4\xe5", "中文"],
    ["utf-7", "Gr+APwA3w-e, 1 +- 1", "Grüße, 1 + 1"], ["utf-16le", "\xfc\x00", "ü"], ["windows-1255", "\xf9\xec\xe5\xed", "שלום"], ["windows-1256", "\xe3\xd1\xcd\xc8\xc7", "مرحبا"], ["windows-874", "\xa1", "ก"],
  ];
  it.each(cases)("%s", (charset, raw, text) => expect(decodeText(latin1(raw), charset)).toBe(text));

  it("does not take German without a label for Korean", () => {
    // "Än" is also a pair of the Korean code page.
    expect(decodeForDisplay(latin1("\xc4nderung und \xd6ffnung f\xfcr M\xfcller"), null)).toEqual({ text: "Änderung und Öffnung für Müller", charset: "windows-1252", guessed: true });
    expect(decodeForDisplay(latin1("\xbe\xc8\xb3\xe7\xc7\xcf\xbc\xbc\xbf\xe4"), null).text).toBe("안녕하세요");
  });
  it("reads Western text that is called UTF-8, but keeps the label for a few broken bytes", () => {
    expect(decodeForDisplay(latin1("Fr\xf6sche m\xfcssen"), "utf-8").text).toBe("Frösche müssen");
    expect(decodeForDisplay(new Uint8Array([...bytes("Grüße, Jürgen "), 0xff]), "utf-8")).toEqual({ text: "Grüße, Jürgen \ufffd", charset: "utf-8", guessed: true });
  });
  it("reads Korean without a label even when it is a single syllable", () => {
    const read = (raw: string) => decodeForDisplay(latin1(raw), null).text;
    expect(read("\xb1\xe8")).toBe("김");
    expect(read("PC\xb9\xe6")).toBe("PC방");
    // Two Western letters in a row are not Korean.
    expect([read("SITUA\xc7\xc3O"), read("Gr\xf6\xdfe"), read("\xa1\xbfQu\xe9?"), read("20\xb0C")]).toEqual(["SITUAÇÃO", "Größe", "¡¿Qué?", "20°C"]);
    expect(openMail(latin1("Subject: \xb1\xe8\r\n\r\nx"), "x.eml").subject).toBe("김");
  });
  it("reads UTF-8 that is called Western", () => expect(decodeText(bytes("Grüße"), "iso-8859-1")).toBe("Grüße"));
  it("drops soft line breaks and blanks at the end of a line", () => {
    expect(new TextDecoder().decode(decodeQuotedPrintable(bytes("a=\r\nb =3D  \r\nc=")))).toBe("ab =\r\nc=");
  });
});

describe("rich text", () => {
  const stored = (rtf: string): Uint8Array => {
    const body = latin1(rtf), out = new Uint8Array(16 + body.length), view = new DataView(out.buffer);
    view.setUint32(0, body.length + 12, true);
    view.setUint32(4, body.length, true);
    view.setUint32(8, 0x414c454d, true);
    out.set(body, 16);
    return out;
  };
  it("unpacks the example of [MS-OXRTFCP]", () => {
    const packed = "2d0000002b0000004c5a4675f1c5c7a703000a007263706731323542320af32068656c090020627705b06c647d0a800fa0";
    const out = decompressRtf(Uint8Array.from(packed.match(/../g)!, (h) => parseInt(h, 16)))!;
    expect([new TextDecoder().decode(out.rtf), out.intact]).toEqual(["{\\rtf1\\ansi\\ansicpg1252\\pard hello world}\r\n", true]);
  });
  it("takes out the HTML that Outlook hid, in the letters of each font", () => {
    const rtf = "{\\rtf1\\ansi\\ansicpg1252\\fromhtml1{\\fonttbl{\\f0\\fcharset0 A;}{\\f1\\fcharset204 B;}}{\\*\\htmltag64 <p>}\\htmlrtf {\\htmlrtf0 \\f1\\'cf\\'f0\\f0\\'fc \\u8364 ?{\\*\\htmltag72 </p>}\\htmlrtf }\\htmlrtf0}";
    expect(htmlFromRtf(decompressRtf(stored(rtf))!.rtf)).toBe("<p>Прü €</p>");
  });
  it("gives the words of ordinary RTF, with characters outside the first plane", () => {
    expect(textFromRtf(latin1("{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}Gr\\'fc\\'dfe\\par \\u-10179 ?\\u-8704 ?{\\*\\x y}\\par}"))).toBe("Grüße\n😀");
  });
});

describe("HTML of strangers", () => {
  const picture: MailFile = { name: "a.png", type: "image/png", cid: "Logo@x", data: new Uint8Array([1, 2, 3]) };

  it("has a policy that forbids every request, before anything else", () => {
    expect(html("x").html).toMatch(/^<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">/);
  });

  const nothingLeft = /<(script|iframe|object|embed|form|input|button|link|meta|base|svg|math|video|audio|source|template)|\son\w+=|javascript:|vbscript:|https?:\/\/evil|\/\/evil|@import|url\((?!"data:)/i;
  const attacks: [string, string][] = [
    ["script", "<script>alert(1)</script>x"], ["script in capitals", "<ScRiPt src=//evil/x></sCrIpT >x"], ["script that never ends", "x<script>alert(1)"],
    ["event handler", '<img src=x onerror=alert(1)><p onclick="alert(1)">x</p>'], ["handler after a slash", "<img/src=x/onerror=alert(1)>"], ["handler with odd blanks", "<img\fsrc=x\nonerror\t=\talert(1)>"],
    ["javascript link", '<a href="javascript:alert(1)">x</a>'], ["javascript link in disguise", '<a href=" &#106;ava&#x09;script&colon;alert(1)">x</a>'], ["data link", '<a href="data:text/html,<script>alert(1)</script>">x</a>'],
    ["remote picture", '<img src="https://evil/p.gif">'], ["remote picture without a scheme", "<img src=//evil/p>"], ["remote picture with backslashes", "<img src='\\\\evil\\p'>"], ["picture behind a quoted >", '<img alt=">" src="https://evil/p.gif">'],
    ["srcset", '<img srcset="https://evil/1 1x, https://evil/2 2x">'], ["background", '<table background="https://evil/b"><tr><td background=//evil/c>x</table>'],
    ["style attribute", "<p style=\"background:url('https://evil/x')\">x</p>"], ["style in disguise", '<p style="background:\\75\\72 l(https://evil/x)">x</p>'], ["style with a comment", '<p style="background:url(/**/https://evil/x)">x</p>'], ["image-set", '<p style="background:image-set(&quot;https://evil/x&quot; 1x)">x</p>'],
    ["style element", "<style>@import 'https://evil/a.css'; b{background:url(https://evil/b)} @font-face{src:url(//evil/f)}</style>"], ["style that closes itself", "<style>a{}</style ><img src=https://evil/p>"], ["style with markup", '<style>a{content:"</p><img src=https://evil/x>"}</style>'],
    ["style sheet", '<link rel="stylesheet" href="https://evil/a.css">'], ["refresh", '<meta http-equiv="refresh" content="0;url=https://evil/">'], ["base", '<base href="https://evil/"><img src="x">'],
    ["form", '<form action="https://evil/"><input name=a><button>x</button></form>'], ["frame", '<iframe src="https://evil/"></iframe><iframe srcdoc="<script>alert(1)</script>"></iframe>'], ["object", '<object data="https://evil/x"><embed src="https://evil/y"></object>'],
    ["svg", '<svg><script>alert(1)</script><image href="https://evil/x"/><use href="https://evil/y#a"/></svg>'], ["svg style", "<svg><style><img src=x onerror=alert(1)></style></svg>"], ["math", '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)></style></mglyph></table></mtext></math>'],
    ["comment tricks", "<!--><img src=https://evil/p onerror=alert(1)>--><!-- x --!><img src=//evil/q>"], ["conditional comment", '<!--[if mso]><img src="https://evil/p"><![endif]-->'], ["title", "<title><img src=https://evil/p></title>"], ["noscript", '<noscript><p title="</noscript><img src=https://evil/p onerror=alert(1)>">'],
    ["video", '<video src="https://evil/v" poster="https://evil/p"><source src="https://evil/s"></video>'], ["vml", '<v:shape><v:imagedata src="https://evil/p"/></v:shape>'], ["open tag", '<p>x</p><img src="https://evil/p'], ["null byte", "<scr\0ipt>alert(1)</script>"],
  ];
  it.each(attacks)("%s", (_, body) => {
    const all = shown(body);
    for (const [, css] of all.matchAll(/<style>([\s\S]*?)<\/style>/g)) expect(css).not.toMatch(/<|url\(|@import|image-set/i);
    const out = all.replace(/<style>[\s\S]*?<\/style>/g, "");
    expect(out).not.toMatch(nothingLeft);
    // Quotes are closed: nothing of the input can end an attribute early.
    expect(out.replace(/<[a-z/][^<>"]*("[^"<>]*"[^<>"]*)*>/g, "")).not.toMatch(/[<>]/);
  });

  it("ends a tag with a missing quote at its sign, and keeps the text", () => {
    expect(shown('<font color="red>Hello</font> <font color="blue">you</font>')).toBe('<font color="red">Hello</font> <font color="blue">you</font>');
    expect(shown("<p title='x>one</p><p>two</p>")).toBe('<p title="x">one</p><p>two</p>');
    expect(shown('<p title="a > b">x</p>')).toBe('<p title="a &gt; b">x</p>');
    // What the missing quote sets free is read like everything else.
    expect(shown('<b title="><img src=https://evil/p>x</b><i title="">y</i>')).not.toContain("evil");
  });

  it("counts what it left out and names where it was", () => {
    const d = html('<link rel=stylesheet href="https://a.test/x"><img src="http://b.test/1"><img src="//b.test/2"><p style="background:url(https://c.test/3)">x</p><a href="https://d.test/">x</a>');
    expect([d.blocked, d.hosts]).toEqual([4, ["a.test", "b.test", "c.test"]]);
  });

  it("puts in the pictures that the mail carries, whatever the case of their name", () => {
    expect(shown('<img src="cid:logo%40X" width=9>', [picture])).toBe('<img src="data:image/png;base64,AQID" width="9">');
    expect(shown('<p style="background:url(cid:Logo@x)">', [picture])).toContain("url(&quot;data:image/png;base64,AQID&quot;)");
    expect(html('<img src="cid:other">', [picture]).missing).toBe(1);
  });

  it("does not repeat a picture until the memory is full", () => {
    const big = { ...picture, data: new Uint8Array(3_000_000) };
    const d = html('<img src="cid:logo@x">'.repeat(1000), [big]);
    expect(d.cut).toBe(true);
    expect(d.html.length).toBeLessThan(60_000_000);
  });

  it("keeps ordinary mail as it is", () => {
    expect(shown('<html><body bgcolor="#eee"><p style="color:red">Gr&uuml;&szlig;e &amp; 1 < 2 <b>x</b><br><a href="https://a.test/?a=1&amp;b=2">y</a><o:p>&nbsp;</o:p></p></body></html>')).toBe(
      '<body bgcolor="#eee"><p style="color:red">Gr&uuml;&szlig;e &amp; 1 &lt; 2 <b>x</b><br><a href="https://a.test/?a=1&amp;b=2" title="https://a.test/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer nofollow">y</a>&nbsp;</p>',
    );
  });
});

describe("names of files", () => {
  it("are no paths and no tricks", () => {
    expect(safeFileName("../../etc/passwd")).toBe("_.._etc_passwd");
    expect(safeFileName("C:\\Windows\\a.txt")).toBe("C__Windows_a.txt");
    expect(safeFileName("invoice\u202Efdp.exe")).toBe("invoicefdp.exe");
    expect(safeFileName("a\r\nb\0.txt")).toBe("ab.txt");
    expect(safeFileName("  ... ")).toBe("attachment");
    expect(safeFileName("CON.txt")).toBe("_CON.txt");
    expect(safeFileName("Übersicht 견적서 😀.pdf")).toBe("Übersicht 견적서 😀.pdf");
    const long = safeFileName(`${"견".repeat(300)}.pdf`);
    expect([new TextEncoder().encode(long).length <= 200, long.endsWith("견.pdf")]).toEqual([true, true]);
  });
  it("are different from each other", () => {
    expect(uniqueNames(["image001.png", "IMAGE001.png", "image001.png", "image001 (2).png"])).toEqual(["image001.png", "IMAGE001 (2).png", "image001 (3).png", "image001 (2) (2).png"]);
  });
  it("warn of programs", () => expect(["a.pdf.EXE", "a.docm", "a.pdf"].map(canRun)).toEqual([true, true, false]));
});

describe("files made to hang a reader", () => {
  const H = "From: a@b.c\nSubject: x\n";
  const cases: Record<string, string> = {
    "openings of encoded words": `Subject: ${"=?a?q?x".repeat(200_000)}\n\nz`, "words with blanks": `Subject: ${"=?a?q? ".repeat(200_000)}?=\n\nz`, "groups in groups": `From: a@b\nTo: ${"a:".repeat(300_000)}\n\nz`,
    "100,000 parts": `${H}Content-Type: multipart/mixed; boundary=b\n\n${"--b\n\nx\n".repeat(100_000)}--b--`, "a boundary of dashes": `${H}Content-Type: multipart/mixed; boundary="${"-".repeat(20_000)}"\n\n${"-".repeat(2_000_000)}`,
    "blanks inside a header line": `Subject: x${" ".repeat(400_000)}x\n\nz`, "blanks inside an address": `${H}Content-Type: text/html\n\n<a href="x${" ".repeat(400_000)}x">`,
    "a file name of dots": `${H}Content-Type: application/pdf; name="x${".".repeat(400_000)}x"\n\nz`,
    "attributes without end": `${H}Content-Type: text/html\n\n<img ${'a="1" '.repeat(300_000)}`, "quotes that miss each other": `${H}Content-Type: text/html\n\n${'<a b=">"'.repeat(200_000)}`,
        "open tags": `${H}Content-Type: text/html\n\n${'<a b="'.repeat(200_000)}`, "open comments": `${H}Content-Type: text/html\n\n${"<!--".repeat(300_000)}`, "open url(": `${H}Content-Type: text/html\n\n<p style="${"url(".repeat(300_000)}">x`, "tables in tables": `${H}Content-Type: text/html\n\n${"<table><tr><td>".repeat(50_000)}`,
  };
  it.each(Object.entries(cases))("%s", (_, body) => {
    const start = performance.now();
    const m = eml(body);
    mailDocument(m);
    uniqueNames(m.files.map((f) => f.name));
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it("damaged copies give a MailError or a mail, nothing else", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    const mails: [string, Uint8Array][] = [["winmail.dat", sample()], ["x.eml", bytes(MIXED)], ...Object.keys(vectors.files).map((n): [string, Uint8Array] => [n, load(n)])];
    for (const [name, data] of mails) {
      for (let i = 0; i < 60; i++) {
        const copy = data.slice(0, i % 3 === 0 ? rnd(data.length) : data.length);
        for (let k = 0; k < 8 && copy.length > 0; k++) copy[rnd(copy.length)] = rnd(256);
        try {
          mailDocument(openMail(copy, name));
        } catch (e) {
          expect(e).toBeInstanceOf(MailError);
        }
      }
    }
  });
});

it("has no two templates that are the same", () => expect(new Set(MAIL_TEMPLATES).size).toBe(MAIL_TEMPLATES.length));
