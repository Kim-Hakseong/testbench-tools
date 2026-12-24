// Fonts of Publisher files: which ones may stand in for a missing one, and the measures that keep the lines where they were.
//
// `line` is the height of a line in ems, `top` the part of it above the letters' base line. Publisher takes both from the font that the
// file names, so they are used even when another font is drawn. `width` is the mean width of ordinary text against Arial (sans) or Times New
// Roman (serif); it was measured in PDF files made by Publisher. Without a number nothing is known, and the stand-in keeps its own width.

type Kind = "sans" | "serif" | "mono" | "script" | "symbol";
interface FontFacts { kind: Kind; line?: number; top?: number; width?: number; bold?: boolean; instead?: string[]; twin?: string[] }

/** `twin`: the same widths under another name. `instead`: looks alike. */
const FONTS: Record<string, FontFacts> = {
  "arial": { kind: "sans", line: 1.149, top: 0.905, twin: ["Liberation Sans", "Arimo", "Helvetica"] },
  "helvetica": { kind: "sans", line: 1.149, top: 0.905, twin: ["Arial", "Liberation Sans", "Arimo"] },
  "times new roman": { kind: "serif", line: 1.149, top: 0.891, twin: ["Liberation Serif", "Tinos", "Times"] },
  "times": { kind: "serif", line: 1.149, top: 0.891, twin: ["Times New Roman", "Liberation Serif", "Tinos"] },
  "courier new": { kind: "mono", line: 1.133, top: 0.833, twin: ["Liberation Mono", "Cousine", "Courier"] },
  "calibri": { kind: "sans", line: 1.221, top: 0.952, width: 0.95, twin: ["Carlito"] },
  "calibri light": { kind: "sans", line: 1.221, top: 0.952, width: 0.93, instead: ["Calibri", "Carlito"] },
  "cambria": { kind: "serif", line: 1.172, top: 0.95, twin: ["Caladea"] },
  "candara": { kind: "sans", line: 1.221, top: 0.952, instead: ["Calibri", "Carlito"] },
  "corbel": { kind: "sans", line: 1.221, top: 0.952, instead: ["Calibri", "Carlito"] },
  "constantia": { kind: "serif", line: 1.221, top: 0.952, instead: ["Cambria", "Caladea"] },
  "arial narrow": { kind: "sans", line: 1.147, top: 0.936, width: 0.82, twin: ["Liberation Sans Narrow"] },
  "arial black": { kind: "sans", line: 1.41, top: 1.1, width: 1.12, bold: true },
  "arial rounded mt bold": { kind: "sans", line: 1.157, top: 0.946, width: 1.06, bold: true },
  "arial unicode ms": { kind: "sans", line: 1.34, top: 1.069 },
  "verdana": { kind: "sans", line: 1.215, top: 1.005, width: 1.143, twin: ["DejaVu Sans"] },
  "tahoma": { kind: "sans", line: 1.207, top: 1 },
  "trebuchet ms": { kind: "sans", line: 1.161, top: 0.939 },
  "segoe ui": { kind: "sans", line: 1.33, top: 1.079 },
  "georgia": { kind: "serif", line: 1.136, top: 0.917, twin: ["Gelasio"], instead: ["DejaVu Serif Condensed"] },
  "comic sans ms": { kind: "sans", line: 1.393, top: 1.102, instead: ["Comic Neue", "Chalkboard SE", "Comic Relief"] },
  "impact": { kind: "sans", line: 1.22, top: 1.009, width: 0.9, bold: true, instead: ["Anton", "Haettenschweiler", "Liberation Sans Narrow"] },
  "franklin gothic book": { kind: "sans", line: 1.133, top: 0.945, width: 0.963, instead: ["Libre Franklin", "ITC Franklin Gothic"] },
  "franklin gothic medium": { kind: "sans", line: 1.133, top: 0.909, width: 1, bold: true, instead: ["Libre Franklin"] },
  "franklin gothic demi": { kind: "sans", line: 1.133, top: 0.909, width: 0.95, bold: true },
  "franklin gothic heavy": { kind: "sans", line: 1.133, top: 0.909, bold: true },
  "franklin gothic demi cond": { kind: "sans", line: 1.133, top: 0.84, width: 0.83, bold: true },
  "franklin gothic medium cond": { kind: "sans", line: 1.133, top: 0.83, width: 0.84 },
  "garamond": { kind: "serif", line: 1.125, top: 0.862, width: 0.9, instead: ["EB Garamond", "Apple Garamond", "Adobe Garamond Pro"] },
  "adobe garamond pro": { kind: "serif", line: 1.2, width: 0.93, instead: ["Garamond", "EB Garamond"] },
  "gill sans mt": { kind: "sans", line: 1.16, top: 0.918, width: 0.92, twin: ["Gill Sans", "Gill Sans Nova"] },
  "century gothic": { kind: "sans", line: 1.226, top: 1.006, width: 1.08, instead: ["URW Gothic", "Questrial", "Futura"] },
  "rockwell": { kind: "serif", line: 1.17, top: 0.93, width: 1.1, instead: ["Rokkitt", "Roboto Slab"] },
  "rockwell condensed": { kind: "serif", line: 1.18, top: 0.93, width: 0.78 },
  "rockwell extra bold": { kind: "serif", line: 1.17, top: 0.93, width: 1.3, bold: true },
  "elephant": { kind: "serif", line: 1.29, top: 1.02, width: 1.25, bold: true },
  "edwardian script itc": { kind: "script", line: 1.18, top: 0.85, width: 0.64 },
  "palatino linotype": { kind: "serif", line: 1.35, top: 1.05, twin: ["Palatino", "URW Palladio L", "P052"] },
  "book antiqua": { kind: "serif", line: 1.24, top: 0.923, twin: ["Palatino Linotype", "Palatino", "P052"] },
  "bookman old style": { kind: "serif", line: 1.17, twin: ["Bookman", "URW Bookman", "Bookman URW"] },
  "century schoolbook": { kind: "serif", line: 1.2, twin: ["New Century Schoolbook", "C059", "Century Schoolbook L"] },
  "century": { kind: "serif", line: 1.2, instead: ["Century Schoolbook", "C059"] },
  "tw cen mt": { kind: "sans", line: 1.09, top: 0.86, width: 0.9, instead: ["Futura", "Jost"] },
  "wingdings": { kind: "symbol", line: 1.11, top: 0.899 },
  "wingdings 2": { kind: "symbol" }, "wingdings 3": { kind: "symbol" }, "webdings": { kind: "symbol" }, "symbol": { kind: "symbol", line: 1.225, top: 1.005 },
};

const SCRIPT = /script|hand|chancery|callig|brush|cursiv|corsiva|kunstler|vivaldi|mistral|vladimir|palace|lucida handw|segoe print|gabriola|bradley|freestyle|rage|scriptina|papyrus/i;
const SANS = /sans|gothic|grotesk|gill|segoe|maiandra|comic|lucida|bauhaus|berlin|eras|rounded|haettens|agency|bahn|abadi|frutiger|univers|futura|helvet|myriad|roboto|lato|open|univers|congenial|showcard|stencil|compacta|calvin|avenir|tahoma|verdana|corbel|candara|ui$/i;
const MONO = /\bmono\b|courier|consol|typewriter|terminal|fixed/i;
const HEAVY = /bold|black|heavy|demi|extra|ultra|elephant|\bblk\b/i;
const NARROW = /narrow|cond/i;

const STACKS: Record<Kind, string[]> = {
  sans: ["Arial", "Liberation Sans", "Helvetica", "sans-serif"],
  serif: ["Times New Roman", "Liberation Serif", "Times", "serif"],
  mono: ["Courier New", "Liberation Mono", "Courier", "monospace"],
  script: ["Segoe Script", "Snell Roundhand", "Apple Chancery", "Brush Script MT", "URW Chancery L", "Z003", "cursive"],
  symbol: ["Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols", "Noto Sans Symbols 2", "DejaVu Sans", "sans-serif"],
};

export interface FontChoice {
  /** For font-family. */
  css: string;
  /** Draw it bold because the missing font is a heavy one. */
  heavy: boolean;
  /** How much narrower or wider the stand-in has to be drawn. */
  stretch: number;
  /** The font is not on this device, and none with the same measures. */
  missing: boolean;
  line: number | null;
  top: number | null;
  symbol: boolean;
}

const quote = (name: string): string => (/^(sans-serif|serif|monospace|cursive)$/.test(name) ? name : `"${name}"`);
/** Names come from the file, so nothing in them may end the CSS value. */
export const safeName = (name: string): string => name.replace(/^@/, "").replace(/[^\p{L}\p{N} ._+&-]/gu, "").trim().slice(0, 80) || "Times New Roman";

export function chooseFont(raw: string, has: (family: string) => boolean): FontChoice {
  const name = safeName(raw);
  const key = name.toLowerCase();
  const facts: FontFacts = FONTS[key] ?? { kind: /wingd|webd|symbol|dingbat/i.test(name) ? "symbol" : MONO.test(name) ? "mono" : SCRIPT.test(name) ? "script" : SANS.test(name) ? "sans" : "serif" };
  const there = has(name) || (facts.twin ?? []).some(has);
  const close = there ? undefined : (facts.instead ?? []).find(has);
  const narrow = !there && !close && facts.width === undefined && NARROW.test(name);
  const stack = [name, ...(facts.twin ?? []), ...(close ? [close] : narrow && facts.kind === "sans" ? ["Arial Narrow", "Liberation Sans Narrow"] : []), ...STACKS[facts.kind]];
  return {
    css: [...new Set(stack)].map(quote).join(","),
    heavy: !there && !close && (facts.bold ?? (HEAVY.test(name) && !/light/i.test(name))),
    stretch: there || close ? 1 : facts.width ?? (narrow ? 0.82 : 1), missing: !there && facts.kind !== "symbol",
    line: facts.line ?? null, top: facts.top ?? null, symbol: facts.kind === "symbol",
  };
}

/** Pictures instead of letters: Wingdings and Symbol by their place in the font, as signs that every device has. */
const WINGDINGS: Record<number, string> = {
  0x21: "✏", 0x22: "✂", 0x23: "✁", 0x24: "👓", 0x26: "🕮", 0x28: "☎", 0x29: "✆", 0x2a: "✉", 0x2b: "🖃", 0x34: "📄", 0x36: "⌛", 0x37: "⌨", 0x3e: "✇", 0x3f: "✍", 0x41: "✌", 0x43: "👍", 0x44: "👎",
  0x45: "☜", 0x46: "☞", 0x47: "☝", 0x48: "☟", 0x4a: "☺", 0x4b: "😐", 0x4c: "☹", 0x4d: "💣", 0x4e: "☠", 0x51: "✈", 0x52: "☼", 0x54: "❄", 0x56: "✞", 0x58: "✠", 0x59: "✡", 0x5a: "☪", 0x5b: "☯", 0x5e: "♈",
  0x6c: "●", 0x6d: "❍", 0x6e: "■", 0x6f: "□", 0x71: "❑", 0x72: "❒", 0x73: "⬧", 0x74: "⧫", 0x75: "◆", 0x76: "❖", 0x77: "⬥", 0x78: "⌧", 0x7a: "⌘", 0x7b: "❀", 0x7c: "✿", 0x7d: "❝", 0x7e: "❞",
  0x80: "⓪", 0x81: "①", 0x82: "②", 0x83: "③", 0x84: "④", 0x85: "⑤", 0x86: "⑥", 0x87: "⑦", 0x88: "⑧", 0x89: "⑨", 0x8a: "⑩",
  0x9e: "·", 0x9f: "•", 0xa0: "▪", 0xa1: "○", 0xa4: "◉", 0xa5: "◎", 0xa7: "▪", 0xa8: "◻", 0xaa: "✦", 0xab: "★", 0xac: "✶", 0xad: "✴", 0xae: "✹", 0xaf: "✵", 0xb2: "✧", 0xb5: "✪", 0xb6: "✰",
  0xd8: "➢", 0xdc: "➲", 0xdf: "←", 0xe0: "→", 0xe1: "↑", 0xe2: "↓", 0xe8: "➔", 0xef: "⇦", 0xf0: "⇨", 0xf1: "⇧", 0xf2: "⇩", 0xfb: "✗", 0xfc: "✓", 0xfd: "☒", 0xfe: "☑",
};
const SYMBOL: Record<number, string> = {
  0x22: "∀", 0x24: "∃", 0xa3: "≤", 0xa5: "∞", 0xa7: "♣", 0xa8: "♦", 0xa9: "♥", 0xaa: "♠", 0xab: "↔", 0xac: "←", 0xad: "↑", 0xae: "→", 0xaf: "↓", 0xb0: "°", 0xb1: "±", 0xb3: "≥", 0xb4: "×", 0xb7: "•", 0xb8: "÷", 0xb9: "≠", 0xba: "≡", 0xbb: "≈",
  0xd2: "®", 0xd3: "©", 0xd4: "™", 0xd6: "√", 0xde: "⇒", 0xe5: "∑", 0x61: "α", 0x62: "β", 0x67: "γ", 0x64: "δ", 0x70: "π", 0x6d: "μ", 0x77: "ω", 0x57: "Ω", 0x44: "Δ", 0x53: "Σ",
};

/** A letter of a picture font as a sign of Unicode, or null when it is an ordinary letter. */
export function symbolOf(code: number, font: string): string | null {
  const own = code >= 0xf000 && code <= 0xf0ff;
  const low = own ? code & 0xff : code;
  const symbolFont = /wingd|webd|symbol|dingbat/i.test(font);
  if (!own && !(symbolFont && code < 0x100)) return null;
  if (low === 0x20) return " ";
  if (/^symbol/i.test(font)) return SYMBOL[low] ?? (own && low >= 0x20 && low < 0x7f ? String.fromCharCode(low) : "•");
  if (own && !symbolFont && low >= 0x20 && low < 0x7f && font) return String.fromCharCode(low);
  return WINGDINGS[low] ?? SYMBOL[low] ?? "▪";
}
