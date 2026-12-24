// Small things that .msg and winmail.dat share. Pure TS, no DOM.

const TYPES: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", txt: "text/plain",
  csv: "text/csv", html: "text/html", htm: "text/html", msg: "application/vnd.ms-outlook", eml: "message/rfc822", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", zip: "application/zip", ics: "text/calendar",
};

/** Outlook often leaves out the type of a file, so its ending is all there is. */
export const mimeOfName = (name: string): string => TYPES[/\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? ""] ?? "application/octet-stream";

/** A Windows time (100 ns since 1601) as milliseconds since 1970. Null for none, and for years no mail has. */
export function fileTime(low: number, high: number): number | null {
  if (low === 0 && high === 0) return null;
  const ms = Math.round((high * 4294967296 + low) / 10_000 - 11_644_473_600_000);
  return ms > -2_208_988_800_000 && ms < 32_503_680_000_000 ? ms : null;
}

/** The Windows code page of a language ([MS-LCID]). */
export function codepageOfLocale(locale: number): number | null {
  const language = locale & 0x3ff;
  if (language === 0) return null;
  if (language === 0x04) return [0x0404, 0x0c04, 0x1404].includes(locale) ? 950 : 936;
  if (language === 0x1a) return [0x0c1a, 0x1c1a].includes(locale) ? 1251 : 1250;
  const pages: [number, number[]][] = [
    [932, [0x11]], [949, [0x12]], [874, [0x1e]], [1251, [0x02, 0x19, 0x22, 0x23, 0x2f]], [1250, [0x05, 0x0e, 0x15, 0x18, 0x1b, 0x1c, 0x24]],
    [1253, [0x08]], [1254, [0x1f]], [1255, [0x0d]], [1256, [0x01, 0x20, 0x29]], [1257, [0x25, 0x26, 0x27]], [1258, [0x2a]],
  ];
  return pages.find(([, languages]) => languages.includes(language))?.[0] ?? 1252;
}
