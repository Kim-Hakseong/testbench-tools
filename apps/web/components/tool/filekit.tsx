"use client";

// Shared parts of the tools that open a file: the drop area, the page's half of
// the conversation with a worker, and saving a result.

import { useRef, useState } from "react";
import type { WorkerMessage } from "@/lib/worker-serve";

export const buttonCls =
  "rounded-btn border border-line-strong px-3 py-1.5 text-sm text-body transition-colors hover:border-mute hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";
export const primaryCls =
  "rounded-btn bg-ink px-4 py-2 text-sm font-medium text-canvas transition hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40";
export const fieldCls =
  "min-w-0 rounded-btn border border-line-strong bg-well px-2.5 py-1.5 text-sm text-ink outline-none transition-colors focus:border-mute";

export type Params = Record<string, string | number>;

/** Puts values into a translated sentence: "Row {n}" and { n: 5 }. */
export function fill(template: string, params: Params = {}): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) => {
    const v = params[key];
    return v === undefined ? all : typeof v === "number" ? v.toLocaleString() : v;
  });
}

export interface Problem { template: string; params: Params }

export class WorkerError extends Error implements Problem {
  constructor(readonly template: string, readonly params: Params) {
    super(template);
  }
}

export const DAMAGED: Problem = { template: "This file could not be read. It may be damaged.", params: {} };

export const problemOf = (e: unknown): Problem => (e instanceof WorkerError ? { template: e.template, params: e.params } : DAMAGED);

/** One worker per open file: closing the file is ending the worker. */
export class WorkerClient<Req> {
  private readonly worker: Worker;
  private readonly waiting = new Map<number, { resolve: (r: never) => void; reject: (e: Error) => void; progress?: (done: number) => void }>();
  private next = 0;

  constructor(make: () => Worker) {
    this.worker = make();
    this.worker.onmessage = (e: MessageEvent<WorkerMessage>) => {
      const msg = e.data;
      const w = this.waiting.get(msg.id);
      if (!w) return;
      if (msg.kind === "progress") return w.progress?.(msg.done);
      this.waiting.delete(msg.id);
      if (msg.kind === "result") w.resolve(msg.result as never);
      else w.reject(new WorkerError(msg.template, msg.params));
    };
    this.worker.onerror = (e) => {
      e.preventDefault();
      for (const w of this.waiting.values()) w.reject(new WorkerError(DAMAGED.template, {}));
      this.waiting.clear();
    };
  }

  send<T>(req: Req, progress?: (done: number) => void): Promise<T> {
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve, reject, progress });
      this.worker.postMessage({ id, req });
    });
  }

  close() {
    this.worker.terminate();
    this.waiting.clear();
  }
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[/\\:*?"<>|\u0000-\u001f]/g, "_").replace(/^\./, "_.") || "_";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function DropFile({ t, prompt, accept, multiple = false, small = false, onFiles, children }: {
  t: (english: string) => string;
  /** Already translated. */
  prompt: string;
  accept: string;
  multiple?: boolean;
  /** Once a file is open, the area takes less room. */
  small?: boolean;
  onFiles: (files: File[]) => void;
  /** More buttons beside "Choose file". */
  children?: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const give = (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); give(e.dataTransfer.files); }}
      className={`flex flex-col items-center justify-center rounded-card border border-dashed px-4 text-center transition-colors ${
        small ? "py-4" : "py-8"
      } ${over ? "border-ok bg-elevated" : "border-line-strong"}`}
    >
      <p className="text-sm text-body">{prompt}</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => input.current?.click()} className={primaryCls}>{t("Choose file")}</button>
        {children}
      </div>
      <input ref={input} type="file" accept={accept} multiple={multiple} className="hidden" aria-label={t("Choose file")}
        onChange={(e) => { give(e.target.files); e.target.value = ""; }} />
      <p className="mt-3 font-mono text-xs text-ok">{t("Your file never leaves your browser.")}</p>
    </div>
  );
}
