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

// ---------------------------------------------------------------------------
// Made-up Outlook messages. A folder is an object, a stream is bytes.

type Tree = { [name: string]: Tree | Uint8Array };
const joined = (parts: Uint8Array[]): Uint8Array => Uint8Array.from(parts.flatMap((p) => [...p]));

/** A compound file with sectors of 512 bytes and no small ones (cutoff 0). */
function compound(tree: Tree): Uint8Array {
  const entries: { name: string; type: number; right: number; child: number; data: Uint8Array | null }[] = [{ name: "Root Entry", type: 5, right: -1, child: -1, data: null }];
  const add = (t: Tree): number => {
    let first = -1, last = -1;
    for (const [name, v] of Object.entries(t)) {
      const id = entries.push({ name, type: v instanceof Uint8Array ? 2 : 1, right: -1, child: -1, data: v instanceof Uint8Array ? v : null }) - 1;
      if (last < 0) first = id; else entries[last]!.right = id;
      last = id;
      if (!(v instanceof Uint8Array)) entries[id]!.child = add(v);
    }
    return first;
  };
  entries[0]!.child = add(tree);
  const sectors: Uint8Array[] = [], fat: number[] = [];
  const store = (b: Uint8Array): number => {
    if (b.length === 0) return 0xfffffffe;
    const start = sectors.length, n = Math.ceil(b.length / 512);
    for (let i = 0; i < n; i++) {
      const s = new Uint8Array(512);
      s.set(b.subarray(i * 512, i * 512 + 512));
      sectors.push(s);
      fat.push(i === n - 1 ? 0xfffffffe : start + i + 1);
    }
    return start;
  };
  const directory = new Uint8Array(Math.ceil(entries.length / 4) * 512), d = new DataView(directory.buffer);
  entries.forEach((e, i) => {
    const at = i * 128;
    [...e.name].forEach((c, k) => d.setUint16(at + k * 2, c.charCodeAt(0), true));
    d.setUint16(at + 64, e.name.length * 2 + 2, true);
    directory[at + 66] = e.type;
    d.setInt32(at + 68, -1, true);
    d.setInt32(at + 72, e.right, true);
    d.setInt32(at + 76, e.child, true);
    d.setUint32(at + 116, e.data ? store(e.data) : 0xfffffffe, true);
    d.setUint32(at + 120, e.data?.length ?? 0, true);
  });
  const directoryAt = store(directory), tables = Math.ceil((fat.length + 8) / 128), tableAt = sectors.length;
  for (let i = 0; i < tables; i++) fat.push(0xfffffffd);
  const table = new Uint8Array(tables * 512).fill(0xff), t = new DataView(table.buffer);
  fat.forEach((v, i) => t.setUint32(i * 4, v, true));
  const head = new Uint8Array(512).fill(0xff, 76), h = new DataView(head.buffer);
  head.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  for (const [at, v] of [[24, 0x3e], [26, 3], [28, 0xfffe], [30, 9], [32, 6]] as const) h.setUint16(at, v, true);
  for (const [at, v] of [[44, tables], [48, directoryAt], [56, 0], [60, 0xfffffffe], [68, 0xfffffffe]] as const) h.setUint32(at, v, true);
  for (let i = 0; i < tables; i++) h.setUint32(76 + i * 4, tableAt + i, true);
  return joined([head, ...sectors, table]);
}

const wide = (s: string): Uint8Array => new Uint8Array(Uint16Array.from(s, (c) => c.charCodeAt(0)).buffer);
/** Properties: a text is Unicode, bytes stay bytes, a number is a 32-bit value. "1000001E" sets the type as well. */
function bag(props: Record<string, string | number | Uint8Array>, header: number, more: Tree = {}): Tree {
  const out: Tree = {}, fixed: Uint8Array[] = [new Uint8Array(header)];
  for (const [id, v] of Object.entries(props)) {
    if (typeof v === "number") {
      const p = new Uint8Array(16), view = new DataView(p.buffer);
      view.setUint32(0, parseInt(id, 16) * 65536 + 3, true);
      view.setUint32(8, v, true);
      fixed.push(p);
    } else out[`__substg1.0_${id}${id.length === 8 ? "" : typeof v === "string" ? "001F" : "0102"}`] = typeof v === "string" ? wide(v) : v;
  }
  return { "__properties_version1.0": joined(fixed), ...out, ...more };
}
const attached = (name: string, type: string, data: Uint8Array, cid = ""): Tree => bag({ "3707": name, "370E": type, "3701": data, "3705": 1, ...(cid ? { "3712": cid } : {}) }, 8);
const msg = (props: Record<string, string | number | Uint8Array>, attachments: Tree[] = []): MailMessage =>
  openMail(compound(bag(props, 32, Object.fromEntries(attachments.map((a, i) => [`__attach_version1.0_#0000000${i}`, a])))), "x.msg");
/** RTF stored without compression, as in PidTagRtfCompressed. */
function rtf(s: string): Uint8Array {
  const body = latin1(s), head = new DataView(new ArrayBuffer(16));
  [body.length + 12, body.length, 0x414c454d, 0].forEach((v, i) => head.setUint32(i * 4, v, true));
  return joined([new Uint8Array(head.buffer), body]);
}
const names = (list: { name: string }[]): string[] => list.map((f) => f.name);
const GIF = latin1("GIF89a\x01\0\x01\0"), PDF = latin1("%PDF-1.4\n");
/** ASN.1 with short or two-byte lengths. */
const der = (tag: number, ...parts: Uint8Array[]): Uint8Array => {
  const b = joined(parts);
  return joined([Uint8Array.from(b.length < 128 ? [tag, b.length] : [tag, 0x82, b.length >> 8, b.length & 255]), b]);
};
const oid = (last: number): Uint8Array => Uint8Array.from([6, 9, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 1, 7, last]);
const signed = (content: Uint8Array): Uint8Array => der(0x30, oid(2), der(0xa0, der(0x30, der(2, Uint8Array.of(1)), der(0x31), der(0x30, oid(1), der(0xa0, der(4, content))), der(0x31))));
const ENCRYPTED = der(0x30, oid(3), der(0xa0, der(0x30, der(2, Uint8Array.of(0)))));
const OFFER = "Content-Type: multipart/mixed; boundary=x\r\nFrom: a@b.example\r\n\r\n--x\r\nContent-Type: text/plain\r\n\r\nThe offer.\r\n--x\r\nContent-Type: application/pdf; name=\"offer.pdf\"\r\n\r\n%PDF-1.4\r\n--x--\r\n";

describe("attachments that say they belong to the text", () => {
  const gmail = (html: string) => eml(`From: a@b.example\nSubject: Contract\nContent-Type: multipart/mixed; boundary=x\n\n--x\nContent-Type: text/html\n\n${html}\n--x\nContent-Type: application/pdf; name="contract.pdf"\nContent-Disposition: attachment; filename="contract.pdf"\nContent-ID: <f_1>\n\n%PDF-1.4\n--x\nContent-Type: image/gif; name="logo.gif"\nContent-ID: <logo>\n\nGIF89a\n--x--\n`);
  const sorted = (m: MailMessage) => [names(m.files), names(m.pictures)];

  it("are files unless the text shows them", () => {
    expect(sorted(gmail("<p>see <img src='cid:LOGO'></p>"))).toEqual([["contract.pdf"], ["logo.gif"]]);
    expect(sorted(gmail("<div style=\"background:url(cid:logo)\">x</div>"))).toEqual([["contract.pdf"], ["logo.gif"]]);
    expect(sorted(gmail("<p>nothing</p>"))).toEqual([["contract.pdf", "logo.gif"], []]);
    expect(sorted(gmail("<a href='cid:logo'>x</a><object data='cid:logo'></object>"))).toEqual([["contract.pdf", "logo.gif"], []]);
    expect(sorted(gmail("<img src='cid:f_1'><img src='cid:logo'>"))).toEqual([["contract.pdf"], ["logo.gif"]]); // no browser draws a PDF here
    expect(mailDocument(gmail("<img src='cid:f_1'><img src='cid:gone'>")).missing).toBe(1);
  });
  it("in a .msg, too", () => {
    const files = [attached("logo.gif", "image/gif", GIF, "logo"), attached("photo.gif", "image/gif", GIF, "p2"), attached("plan.pdf", "application/pdf", PDF, "p3")];
    expect(sorted(msg({ "0037": "S", "1013": bytes("<p><img src=\"cid:logo\"></p>") }, files))).toEqual([["photo.gif", "plan.pdf"], ["logo.gif"]]);
    expect(sorted(msg({ "0037": "S", "1000": "text only" }, files))[1]).toEqual([]);
  });
});

describe("Outlook messages made for these tests", () => {
  it("open a message inside, with its text and files", () => {
    const inner = bag({ "0037": "Inner", "1000": "Eleven thousand" }, 24, { "__attach_version1.0_#00000000": attached("a.pdf", "application/pdf", PDF, "x1") });
    const m = msg({ "0037": "Outer", "1000": "see below" }, [bag({ "3705": 5, "3001": "Inner" }, 8, { "__substg1.0_3701000D": inner })]);
    expect([m.messages[0]!.subject, m.messages[0]!.plain, names(m.messages[0]!.files)]).toEqual(["Inner", "Eleven thousand", ["a.pdf"]]);
  });
  it("give the files of a signed mail, with or without a text beside it", () => {
    const whole = bytes(OFFER), clear = bytes(`Content-Type: multipart/signed; boundary=s\r\nFrom: a@b.example\r\n\r\n--s\r\n${OFFER}\r\n--s\r\nContent-Type: application/pkcs7-signature; name=smime.p7s\r\n\r\nx\r\n--s--\r\n`);
    for (const body of [{}, { "1000": "The offer." }, { "1009": rtf("{\\rtf1\\ansi The offer.}") }] as Record<string, string | Uint8Array>[]) {
      expect(names(msg({ "0037": "S", ...body }, [attached("smime.p7m", "application/pkcs7-mime", signed(whole))]).files)).toEqual(["offer.pdf"]);
      expect(names(msg({ "0037": "S", ...body }, [attached("smime.p7m", "multipart/signed", clear)]).files)[0]).toBe("offer.pdf");
    }
    // A signed document that somebody attached is a file, not the mail.
    expect(names(msg({ "0037": "S", "1000": "see attached" }, [attached("contract.pdf.p7m", "application/pkcs7-mime", signed(PDF))]).files)).toEqual(["contract.pdf.p7m"]);
  });
  it("say that a mail is encrypted; beside a text it stays a file", () => {
    const file = attached("smime.p7m", "application/pkcs7-mime", ENCRYPTED);
    expect(() => msg({ "0037": "Secret" }, [file])).toThrow(expect.objectContaining({ code: "encrypted" }));
    expect(names(msg({ "0037": "Secret", "1000": "This mail is encrypted." }, [file]).files)).toEqual(["smime.p7m"]);
  });
  it("with a body in RTF only neither crash nor hang, and keep their letters", () => {
    const text = (s: string) => msg({ "0037": "S", "1009": rtf(s) }).plain;
    expect(text("{\\rtf1\\ansi before \\u-70000 ? after}")).toMatch(/^before . ?after$/s);
    expect(text("{\\rtf1\\ansi\\ansicpg9999999999 caf\\'e9}")).toBe("café");
    expect(text(`{\\rtf1\\ansi a${" ".repeat(200_000)}b}`)).toHaveLength(200_002);
    expect(text("{\\rtf1\\ansi{\\fonttbl{\\f0\\fcharset204 A;}{\\f1\\fcharset128 B;}}\\f0 \\'cf\\'f0\\'e8 \\f1 \\'93\\'fa\\'96\\'7b}")).toBe("При 日本");
    expect(text("{\\rtf1\\ansi smile \\u-10179?\\u-8704? end}")).toBe("smile 😀 end");
  }, 5000);
  it("read 8-bit text that is said to be UTF-16", () => expect(msg({ "0037001E": latin1("Gr\xfc\xdfe"), "1000001E": latin1("caf\xe9"), "3FFD": 1200 })).toMatchObject({ subject: "Grüße", plain: "café" }));
  it("say what of an appointment or a contact is not shown", () => {
    expect([codes(msg({ "0037": "S", "001A": "IPM.Appointment" })), codes(msg({ "0037": "S", "001A": "IPM.Contact" })), codes(msg({ "0037": "S", "001A": "IPM.Note" }))]).toEqual([["calendar"], ["item"], []]);
  });
});

it("opens a signed mail that is attached, and keeps an encrypted one with its subject", () => {
  const p7m = (b: Uint8Array) => `Content-Type: application/pkcs7-mime; name=smime.p7m\nContent-Transfer-Encoding: base64\n\n${Buffer.from(b).toString("base64")}`;
  const m = eml(`From: a@b.example\nSubject: Fwd\nContent-Type: multipart/mixed; boundary=o\n\n--o\nContent-Type: message/rfc822\n\nFrom: c@d.example\nSubject: Signed\n${p7m(signed(bytes(OFFER)))}\n--o\nContent-Type: message/rfc822\n\nFrom: c@d.example\nSubject: Secret\n${p7m(ENCRYPTED)}\n--o--\n`);
  expect(m.messages.map((x) => [x.subject, x.plain?.trim() ?? null, names(x.files), x.original !== null])).toEqual([["Signed", "The offer.", ["offer.pdf"], true], ["Secret", null, ["smime.p7m"], true]]);
});

describe("wrong labels", () => {
  it("UTF-8 is read as UTF-8 under every Western, Central European, Cyrillic or Greek name, and in bare headers", () => {
    for (const label of ["us-ascii", "iso-8859-1", "iso-8859-2", "iso-8859-15", "windows-1250", "windows-1251", "koi8-r", "windows-1253"]) expect(decodeText(bytes("Grüße, žluťoučký"), label) ?? decodeForDisplay(bytes("Grüße, žluťoučký"), label).text, label).toBe("Grüße, žluťoučký");
    const m = openMail(bytes("From: Jörg Müller <j@b.example>\r\nSubject: Grüße, 회의 자료\r\nContent-Type: text/plain\r\n\r\nПривет\r\n"), "x.eml");
    expect([m.subject, m.from[0]!.name, m.plain]).toEqual(["Grüße, 회의 자료", "Jörg Müller", "Привет\n"]);
  });
  it("but real 8-bit text is not taken for UTF-8", () => {
    expect(decodeText(latin1("\xd0\xb0"), "windows-1251")).toBe("Р°");
    expect(decodeText(latin1("\xc5\xa3"), "koi8-r")).toBe("её");
    expect(decodeText(latin1("\xc2\xa1\xc2\xa1\xc2\xa1\xc2\xa1"), "windows-874")).toBe("ยกยกยกยก");
  });
  it("signs of Windows under the names of ISO", () => {
    const signs = latin1("\x9325 \x80\x94 \x96 \x85");
    for (const label of ["iso-8859-1", "iso-8859-2", "iso-8859-7", "iso-8859-9", "iso-8859-13", "iso-8859-15"]) expect(decodeText(signs, label), label).toBe(label === "iso-8859-13" || label === "iso-8859-7" ? "“25 €” – …" : "“25 €” – …");
    expect(decodeText(latin1("\x8alechta \x9e"), "iso-8859-2")).toBe("Šlechta ž");
    expect(decodeText(latin1("\xa4 \xbd"), "iso-8859-15")).toBe("€ œ");
  });
  it("Japanese with the signs of row 13, in all three encodings", () => {
    expect(decodeText(latin1("\x1b$B-!-j|b\x1b(B 5"), "iso-2022-jp")).toBe("①㈱髙 5");
    expect(decodeText(latin1("\x87\x40\x87\x8a\xfb\xfc"), "shift_jis")).toBe("①㈱髙");
    expect(decodeText(latin1("\xad\xa1\xad\xea\xfc\xe2"), "euc-jp")).toBe("①㈱髙");
  });
  it("one damaged byte does not empty a UTF-8 text", () => expect(decodeForDisplay(bytes("日本語のメール").subarray(0, 20), "utf-8").text).toMatch(/^日本語のメー/));
});

it("decodes uuencoded files, also in the base64 form", () => {
  const part = (encoding: string, text: string) => eml(`From: a@b.example\nContent-Type: application/octet-stream; name=a.txt\nContent-Transfer-Encoding: ${encoding}\n\n${text}\n`).files[0]!.data;
  expect(new TextDecoder().decode(part("x-uuencode", "begin 644 a.txt\n#0V%T\n`\nend"))).toBe("Cat");
  expect(new TextDecoder().decode(part("uuencode", "begin-base64 644 a.txt\nQ2F0\n===="))).toBe("Cat");
});

it("a document signed twice keeps its own name", () => expect(names(openMail(signed(signed(PDF)), "contract.pdf.p7m.p7m").files)).toEqual(["contract.pdf"]));

it("names that only differ for JavaScript, and names Windows keeps for itself", () => {
  expect(uniqueNames(["λόγος.txt", "ΛΌΓΟΣ.TXT"])[1]).toBe("ΛΌΓΟΣ (2).TXT");
  expect(["COM¹.txt", "con .txt", "CONIN$"].map(safeFileName)).toEqual(["_COM¹.txt", "_con .txt", "_CONIN$"]);
  expect(["a.xll", "a.jnlp", "a.settingcontent-ms", "a.py", "a.docx", "a.txt"].map(canRun)).toEqual([true, true, true, true, false, false]);
});
