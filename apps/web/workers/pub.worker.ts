/// <reference lib="webworker" />
// Publisher worker: reads the file, breaks its texts into lines with the fonts
// of this device and draws the pages as SVG. The page only shows the result. A
// worker that runs too long is ended by the page.
import { canvasMeasurer, openPub, PubError, renderPub, type PubNote } from "@testbench/bench-core/src/pub";

export interface ShownPicture {
  name: string;
  blob: Blob;
  /** Pixels, or 0 for a drawing. */
  width: number;
  height: number;
  /** The browser can show it. */
  shown: boolean;
}

export interface ShownPub {
  /** Inches. */
  width: number;
  height: number;
  /** Pictures inside are named "pub-image:N"; `images[N]` is the picture. */
  pages: { number: number; svg: string }[];
  images: Blob[];
  pictures: ShownPicture[];
  text: string;
  missingFonts: string[];
  notes: PubNote[];
}

export type PubResponse =
  | { id: number; kind: "result"; result: ShownPub }
  | { id: number; kind: "error"; template: string };

/** More than any publication we have seen; the largest was 20 MB. */
const MAX_FILE = 500_000_000;

self.onmessage = async (e: MessageEvent<{ id: number; file: File }>) => {
  const { id, file } = e.data;
  const refuse = (template: string) => self.postMessage({ id, kind: "error", template } satisfies PubResponse);
  try {
    if (typeof OffscreenCanvas === "undefined") return refuse("This browser is too old for this page. Please update it, or use a current Chrome, Edge, Firefox or Safari.");
    if (file.size > MAX_FILE) return refuse("This file is too large for the memory of this browser.");
    const r = renderPub(openPub(new Uint8Array(await file.arrayBuffer())), canvasMeasurer());
    const result: ShownPub = {
      width: r.width, height: r.height, pages: r.pages.map(({ number, svg }) => ({ number, svg })),
      images: r.images.map((i) => new Blob([i.data as BlobPart], { type: i.mime })),
      pictures: r.pictures.map((p) => ({ name: p.name, width: p.width, height: p.height, shown: p.mime !== "image/tiff", blob: new Blob([p.data as BlobPart], { type: p.mime }) })),
      text: r.text, missingFonts: r.missingFonts, notes: r.notes,
    };
    self.postMessage({ id, kind: "result", result } satisfies PubResponse);
  } catch (error) {
    refuse(error instanceof PubError
      ? error.template
      : error instanceof DOMException
        ? "The browser could not read this file. It may have been moved or changed since you chose it."
        : error instanceof RangeError
          ? "This file is too large for the memory of this browser."
          : "This file could not be read. It may be damaged.");
  }
};
