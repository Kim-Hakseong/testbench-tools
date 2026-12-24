"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
// Types only: the reader itself is loaded by the worker.
import type { PubResponse, ShownPicture, ShownPub } from "@/workers/pub.worker";
import { HTML_LANG, type SiteLocale } from "@/content/i18n";
import { useActiveLang } from "@/components/useActiveLang";
import { useToolText } from "@/components/tool/useToolText";

const SAMPLE = "/samples/sample-flyer.pub";
/** Publications open in a second. One that takes half a minute was made to block its reader. */
const TIME_LIMIT = 30_000;
const ZOOMS = [100, 150, 200, 300];
const DAMAGED = "This file could not be read. It may be damaged.";

const buttonCls =
  "rounded-btn border border-line-strong px-3 py-1.5 text-sm text-body transition-colors hover:border-mute hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";
const headCls = "font-mono text-[11px] uppercase tracking-wide text-mute";

type Params = Record<string, string | number>;
const fill = (template: string, params: Params, lang: string) =>
  template.replace(/\{(\w+)\}/g, (all, key: string) => {
    const v = params[key];
    return v === undefined ? all : typeof v === "number" ? v.toLocaleString(lang) : v;
  });

const size = (n: number, lang: string) => {
  const [value, unit] = n < 1000 ? [n, "byte"] : n < 1e6 ? [n / 1e3, "kilobyte"] : [n / 1e6, "megabyte"];
  return new Intl.NumberFormat(lang, { style: "unit", unit, unitDisplay: unit === "byte" ? "long" : "short", maximumFractionDigits: value < 10 && unit !== "byte" ? 1 : 0 }).format(value);
};

/** The worker with the reader. It is started with the page and kept, so that files also open after the connection is cut. */
class PubClient {
  private worker = this.start();
  /** Ends the work on a file. The worker goes with it, because it cannot be interrupted. */
  private stop: (() => void) | null = null;

  private start() {
    return new Worker(new URL("../../workers/pub.worker.ts", import.meta.url));
  }

  open(file: File): Promise<ShownPub> {
    this.stop?.();
    const { worker } = this;
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.stop?.();
        reject(new Error("This file takes too long to read, so it was stopped. It may be damaged."));
      }, TIME_LIMIT);
      const finish = () => { clearTimeout(timer); this.stop = null; };
      this.stop = () => {
        finish();
        worker.terminate();
        this.worker = this.start();
      };
      worker.onmessage = (e: MessageEvent<PubResponse>) => {
        finish();
        if (e.data.kind === "error") reject(new Error(e.data.template));
        else resolve(e.data.result);
      };
      worker.onerror = (e) => {
        e.preventDefault();
        this.stop?.();
        reject(new Error(DAMAGED));
      };
      worker.postMessage({ id: 0, file });
    });
  }

  close() {
    this.stop?.();
    this.worker.terminate();
  }
}

/** The pages with the addresses of their pictures. The SVG is made by our own writer, which escapes everything that comes from the file. */
interface Opened extends ShownPub {
  urls: string[];
  thumbs: (string | null)[];
}
function prepare(pub: ShownPub): Opened {
  const urls = pub.images.map((b) => URL.createObjectURL(b));
  return {
    ...pub, urls, thumbs: pub.pictures.map((p) => (p.shown ? URL.createObjectURL(p.blob) : null)),
    pages: pub.pages.map((p) => ({ ...p, svg: p.svg.replace(/pub-image:(\d+)/g, (_, n: string) => urls[Number(n)] ?? "") })),
  };
}
function release(o: Opened | null) {
  for (const u of [...(o?.urls ?? []), ...(o?.thumbs ?? [])]) if (u) URL.revokeObjectURL(u);
}

const PRINT_ID = "pub-print";
function clearPrint() {
  document.getElementById(PRINT_ID)?.remove();
  document.getElementById(`${PRINT_ID}-style`)?.remove();
}

function save({ blob, name }: Pick<ShownPicture, "blob" | "name">) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function PubViewerTool({ lang: routeLang = "en" }: { lang?: SiteLocale }) {
  const t = useToolText(routeLang);
  const lang = HTML_LANG[useActiveLang(routeLang)];
  const say = (template: string, params: Params = {}) => fill(t(template), params, lang);

  const client = useRef<PubClient | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const opened = useRef(0); // counts the files, so that an answer about an older one is dropped

  const [phase, setPhase] = useState<"idle" | "opening" | "ready">("idle");
  const [name, setName] = useState("");
  const [pub, setPub] = useState<Opened | null>(null);
  const [zoom, setZoom] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    client.current = new PubClient();
    return () => {
      client.current?.close();
      clearPrint();
    };
  }, []);

  // The addresses of the pictures end when the pages that show them are gone.
  useEffect(() => () => release(pub), [pub]);

  const open = useCallback(async (file: File) => {
    const turn = ++opened.current;
    setPhase("opening");
    setName(file.name);
    setError(null);
    setDone(null);
    clearPrint();
    setPub(null);
    try {
      const r = await client.current!.open(file);
      if (opened.current !== turn) return;
      setPub(prepare(r));
      setZoom(0);
      setPhase("ready");
    } catch (e) {
      if (opened.current !== turn) return;
      setError(e instanceof Error ? e.message : DAMAGED);
      setPhase("idle");
    }
  }, []);

  async function openSample() {
    try {
      const res = await fetch(SAMPLE);
      if (!res.ok) throw new Error(String(res.status));
      await open(new File([await res.blob()], "sample-flyer.pub"));
    } catch {
      setError("The sample file could not be loaded. Check your connection and try again.");
    }
  }

  const base = name.replace(/\.pub$/i, "") || "publication";

  /** A copy of the pages that only the printer sees, on paper of their own size. */
  async function print() {
    if (!pub) return;
    setPrinting(true);
    clearPrint();
    const { width: w, height: h } = pub;
    const style = document.createElement("style");
    style.id = `${PRINT_ID}-style`;
    style.textContent = `@page{size:${w}in ${h}in;margin:0}#${PRINT_ID}{display:none}@media print{html,body{margin:0!important;padding:0!important;background:#fff!important;min-height:0!important;height:auto!important}body>*{display:none!important}body>#${PRINT_ID}{display:block!important}#${PRINT_ID} svg{display:block;width:${w}in;height:${h - 0.01}in;overflow:hidden;break-after:page;break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}#${PRINT_ID} svg:last-child{break-after:auto}}`;
    const copy = document.createElement("div");
    copy.id = PRINT_ID;
    // Names inside a drawing may exist once in a document, and those of the hidden copy on the screen would not count.
    copy.innerHTML = pub.pages.map((p) => p.svg.replace(/((?:id="|url\(#|href="#))p(\d+-)/g, "$1q$2")).join("");
    document.head.append(style);
    document.body.append(copy);
    await Promise.all(pub.urls.map((u) => { const i = new Image(); i.src = u; return i.decode().catch(() => undefined); }));
    const title = document.title;
    const restore = () => { document.title = title; };
    window.addEventListener("afterprint", restore, { once: true });
    document.title = base; // the name that the browser offers for the PDF
    setPrinting(false);
    window.print();
    setTimeout(restore, 60_000);
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(pub!.text);
      setDone(say("The text is copied."));
    } catch {
      saveText();
    }
  }
  function saveText() {
    save({ name: `${base}.txt`, blob: new Blob(["﻿", pub!.text.replace(/\n/g, "\r\n")], { type: "text/plain" }) });
    setDone(say("{name} is ready.", { name: `${base}.txt` }));
  }

  const pages = useMemo(() => pub?.pages.map((p) => (
    <figure key={p.number} className="mt-4 first:mt-0" style={{ contentVisibility: "auto", containIntrinsicSize: `auto ${Math.round((800 * pub.height) / pub.width)}px` }}>
      <div className="overflow-hidden border border-line-soft bg-white shadow-sm [&>svg]:block [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: p.svg }} />
      <figcaption className="mt-1 text-center font-mono text-[11px] text-mute">{p.number.toLocaleString(lang)}</figcaption>
    </figure>
  )), [pub, lang]);

  const inches = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 2 });
  const paper = pub && (lang === "en" ? `${inches(pub.width)} × ${inches(pub.height)} in` : `${inches(pub.width * 2.54)} × ${inches(pub.height * 2.54)} cm`);

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files[0];
          if (f) void open(f);
        }}
        className={`flex flex-col items-center justify-center rounded-card border border-dashed px-4 text-center transition-colors ${
          phase === "ready" ? "py-4" : "py-8"
        } ${dragOver ? "border-ok bg-elevated" : "border-line-strong"}`}
      >
        <p className="text-sm text-body">{t("Drop a .pub file here")}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => inputRef.current?.click()}
            className="rounded-btn bg-ink px-4 py-2 text-sm font-medium text-canvas transition hover:opacity-90 active:scale-[0.98]">
            {t("Choose file")}
          </button>
          <button type="button" onClick={() => void openSample()} className={buttonCls}>{t("Open a sample .pub")}</button>
        </div>
        {/* No `accept`: phones grey out files whose ending they do not know, and .pub is one of them. */}
        <input ref={inputRef} type="file" className="hidden" aria-label={t("Choose file")}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void open(f);
            e.target.value = "";
          }} />
        <p className="mt-3 font-mono text-xs text-ok">{t("Your file never leaves your browser.")}</p>
      </div>

      <div aria-live="polite">
        {phase === "opening" && <p className="mt-4 font-mono text-xs text-mute [overflow-wrap:anywhere]">{say("Reading {name}…", { name })}</p>}
      </div>
      {error && <p className="mt-4 rounded-btn border border-err/40 px-3 py-2 text-sm text-err" role="alert">{t(error)}</p>}

      {phase === "ready" && pub && (
        <article aria-label={t("Opened publication")} className="mt-4">
          <p className="font-mono text-xs text-mute [overflow-wrap:anywhere]">
            <span className="text-ink">{name}</span> · {pub.pages.length === 1 ? t("1 page") : say("{n} pages", { n: pub.pages.length })} · {paper}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => void print()} disabled={printing}
              className="rounded-btn bg-ink px-4 py-1.5 text-sm font-medium text-canvas transition hover:opacity-90 disabled:opacity-40">
              {t("Print or save as PDF")}
            </button>
            {pub.text && <button type="button" className={buttonCls} onClick={() => void copyText()}>{t("Copy all text")}</button>}
            {pub.text && <button type="button" className={buttonCls} onClick={saveText}>{t("Save text")}</button>}
          </div>
          <p className="mt-2 text-xs text-mute">{t("For a PDF, choose “Save as PDF” as the printer in the window that opens.")}</p>
          <div aria-live="polite">{done && <p className="mt-2 text-sm text-ok [overflow-wrap:anywhere]">{done}</p>}</div>

          {pub.missingFonts.length > 0 && (
            <p className="mt-3 text-sm text-mute [overflow-wrap:anywhere]">
              {say("Not on this device: {fonts}. Similar fonts stand in for them, so letters look different and lines can break elsewhere.", { fonts: pub.missingFonts.slice(0, 12).join(", ") + (pub.missingFonts.length > 12 ? ", …" : "") })}
            </p>
          )}
          {pub.notes.map((n) => (
            <p key={n.code} className={`mt-2 text-sm ${n.code === "damaged" || n.code === "blank" ? "text-warn" : "text-mute"}`}>{say(n.template, n.params)}</p>
          ))}

          {pub.pictures.length > 0 && (
            <details className="mt-4">
              <summary className={`cursor-pointer ${headCls}`}>{t("Pictures in this file")} ({pub.pictures.length.toLocaleString(lang)})</summary>
              <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {pub.pictures.map((p, i) => (
                  <li key={i} className="flex min-w-0 flex-col rounded-btn border border-line-soft p-2">
                    <div className="flex h-24 items-center justify-center rounded bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a blob of this page, nothing to optimise */}
                      {pub.thumbs[i] ? <img src={pub.thumbs[i]!} alt={say("Picture {n}", { n: i + 1 })} className="max-h-24 max-w-full object-contain" /> : <span className="font-mono text-xs text-mute">TIFF</span>}
                    </div>
                    <p className="mt-1.5 font-mono text-[11px] text-mute">{p.width > 0 ? `${p.width} × ${p.height} · ` : ""}{size(p.blob.size, lang)}</p>
                    <button type="button" className={`${buttonCls} mt-1.5`} aria-label={say("Save {name}", { name: p.name })} onClick={() => { save({ ...p, name: `${base}-${p.name}` }); setDone(say("{name} is ready.", { name: `${base}-${p.name}` })); }}>{t("Save")}</button>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <section className="mt-4" aria-label={t("Pages")}>
            <div className="mb-2 flex items-center justify-end gap-1.5">
              <button type="button" className={buttonCls} aria-label={t("Smaller")} disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}>−</button>
              <span className="w-12 text-center font-mono text-xs text-mute" aria-live="polite">{ZOOMS[zoom]} %</span>
              <button type="button" className={buttonCls} aria-label={t("Larger")} disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)}>+</button>
            </div>
            <div tabIndex={0} role="group" aria-label={t("Pages")} className="max-h-[85vh] overflow-auto rounded-btn border border-line-soft bg-well p-2 sm:p-4">
              <div style={{ width: `${ZOOMS[zoom]}%` }}>{pages}</div>
            </div>
          </section>
        </article>
      )}
    </div>
  );
}
