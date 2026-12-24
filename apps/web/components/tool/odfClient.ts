import type { OdfNote } from "@testbench/bench-core/src/odf";
import type { OdfRequest, OdfResponse } from "@/workers/odf.worker";

/** Files open in a few seconds. One that takes a minute was made to block its reader. */
const TIME_LIMIT = 60_000;
/** Searching and exporting millions of cells may take longer. */
const LONG_LIMIT = 300_000;

export class OdfFailure extends Error {
  constructor(readonly code: string, template: string) {
    super(template);
  }
}

export type OdfAsk = <T>(req: OdfRequest) => Promise<T>;

/** The worker with the reader. It is started with the page, so that a file also opens after the connection is cut. */
export class OdfClient {
  /** False once it was stopped: the next file needs a new one. */
  alive = true;
  notes: OdfNote[] = [];
  private readonly worker = new Worker(new URL("../../workers/odf.worker.ts", import.meta.url));
  private readonly waiting = new Map<number, { resolve: (r: never) => void; reject: (e: Error) => void; timer: number; since: number; type: OdfRequest["type"] }>();
  private next = 0;

  /** `lost`: the worker is gone, and with it the open file. */
  constructor(private readonly lost: () => void) {
    this.worker.onmessage = (e: MessageEvent<OdfResponse>) => {
      const w = this.waiting.get(e.data.id);
      if (!w) return;
      this.waiting.delete(e.data.id);
      clearTimeout(w.timer);
      if (e.data.kind === "error") w.reject(new OdfFailure(e.data.code, e.data.template));
      else {
        this.notes = e.data.notes;
        w.resolve(e.data.result as never);
      }
    };
    this.worker.onerror = (e) => {
      e.preventDefault();
      this.fail("This file could not be read. It may be damaged.");
    };
  }

  private fail(template: string) {
    this.stop();
    for (const w of this.waiting.values()) {
      clearTimeout(w.timer);
      w.reject(new OdfFailure("stopped", template));
    }
    this.waiting.clear();
    this.lost();
  }

  ask: OdfAsk = <T,>(req: OdfRequest) => {
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      const limit = req.type === "csv" || req.type === "find" || req.type === "copy" ? LONG_LIMIT : TIME_LIMIT;
      const timer = window.setTimeout(() => this.fail("This file takes too long to read, so it was stopped. It may be damaged."), limit);
      this.waiting.set(id, { resolve, reject, timer, since: Date.now(), type: req.type });
      this.worker.postMessage({ id, req });
    });
  };

  /**
   * At work on something long, so that another file is quicker in a new worker. Not for every small question:
   * a new worker has to be loaded, and the connection may be cut by now. A search stops by itself.
   */
  get busy() {
    for (const w of this.waiting.values()) if (w.type !== "find" && Date.now() - w.since > 1000) return true;
    return false;
  }

  private stop() {
    this.alive = false;
    this.worker.terminate();
  }

  close() {
    this.stop();
    for (const w of this.waiting.values()) clearTimeout(w.timer);
    this.waiting.clear();
  }
}

export const odfButton =
  "rounded-btn border border-line-strong px-3 py-1.5 text-sm text-body transition-colors hover:border-mute hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";
export const odfField =
  "min-w-0 rounded-btn border border-line-strong bg-well px-2.5 py-1.5 text-sm text-ink outline-none transition-colors focus:border-mute";

export type Say = (template: string, params?: Record<string, string | number>) => string;

/** Prints a document that holds no scripts from a frame that nobody sees. */
export function printHtml(html: string): void {
  const f = document.createElement("iframe");
  f.setAttribute("sandbox", "allow-same-origin allow-modals");
  f.setAttribute("aria-hidden", "true");
  f.style.cssText = "position:fixed;left:-10000px;top:0;width:1000px;height:800px;border:0";
  f.srcdoc = html;
  f.onload = () => {
    const w = f.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
    // Phones print after print() has returned, so the frame stays for a while.
    setTimeout(() => f.remove(), 120_000);
  };
  document.body.append(f);
}
