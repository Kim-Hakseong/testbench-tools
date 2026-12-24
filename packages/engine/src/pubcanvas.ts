// Measures text with a canvas. The one part of the Publisher reader that needs a browser; it also works in a worker.

import type { PubMeasurer } from "./publayout";

interface Context {
  font: string;
  measureText(text: string): { width: number; fontBoundingBoxAscent?: number; fontBoundingBoxDescent?: number; actualBoundingBoxLeft: number; actualBoundingBoxRight: number; actualBoundingBoxAscent: number; actualBoundingBoxDescent: number };
}
declare const OffscreenCanvas: (new (w: number, h: number) => { getContext(kind: "2d"): Context | null }) | undefined;

const SIZE = 100;
const PROBE = "mmmmmmmmmmlliWQ@#é";

/** Null where the browser has no canvas outside of a page. */
export function canvasMeasurer(): PubMeasurer {
  const context = typeof OffscreenCanvas === "undefined" ? null : new OffscreenCanvas(8, 8).getContext("2d");
  if (!context) throw new Error("no canvas");
  if ("textRendering" in context) (context as { textRendering: string }).textRendering = "geometricPrecision";
  let current = "";
  const set = (font: string): void => {
    if (font === current) return;
    current = font;
    const [style, family] = font.split("|") as [string, string];
    context.font = `${style}${SIZE}px ${family}`;
  };
  const known = new Map<string, boolean>();
  return {
    width(text, font) {
      set(font);
      return context.measureText(text).width / SIZE;
    },
    height(font) {
      set(font);
      const m = context.measureText("x");
      return { ascent: (m.fontBoundingBoxAscent ?? 0.9 * SIZE) / SIZE, descent: (m.fontBoundingBoxDescent ?? 0.22 * SIZE) / SIZE };
    },
    ink(text, font) {
      set(font);
      const m = context.measureText(text);
      return { left: m.actualBoundingBoxLeft / SIZE, right: m.actualBoundingBoxRight / SIZE, ascent: m.actualBoundingBoxAscent / SIZE, descent: m.actualBoundingBoxDescent / SIZE };
    },
    has(family) {
      let there = known.get(family);
      if (there === undefined) {
        // A font that is missing leaves both general fonts as they are.
        const width = (stack: string): number => {
          set(`|${stack}`);
          return context.measureText(PROBE).width;
        };
        there = width(`"${family}",monospace`) !== width("monospace") || width(`"${family}",serif`) !== width("serif");
        known.set(family, there);
      }
      return there;
    },
  };
}
