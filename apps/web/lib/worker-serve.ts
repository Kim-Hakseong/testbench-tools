/// <reference lib="webworker" />
// The worker's half of the conversation; the page's half is WorkerClient in
// components/tool/filekit.tsx.

type Params = Record<string, string | number>;

export type WorkerMessage =
  | { id: number; kind: "result"; result: unknown }
  | { id: number; kind: "progress"; done: number }
  | { id: number; kind: "error"; template: string; params: Params };

/**
 * Answers every request with what `run` returns. An error that carries a
 * `template` is meant for the reader and is passed on; any other one is not.
 */
export function serve<Req>(run: (req: Req, progress: (done: number) => void) => unknown | Promise<unknown>): void {
  self.onmessage = async (e: MessageEvent<{ id: number; req: Req }>) => {
    const { id, req } = e.data;
    const post = (m: WorkerMessage) => self.postMessage(m);
    try {
      post({ id, kind: "result", result: await run(req, (done) => post({ id, kind: "progress", done })) });
    } catch (error) {
      const known = error as { template?: unknown; params?: Params };
      if (typeof known?.template === "string") post({ id, kind: "error", template: known.template, params: known.params ?? {} });
      else if (error instanceof DOMException) post({ id, kind: "error", template: "The browser could not read this file. It may have been moved or changed since you chose it.", params: {} });
      else post({ id, kind: "error", template: "This file could not be read. It may be damaged.", params: {} });
    }
  };
}
