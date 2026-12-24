"use client";

import { useCallback, useEffect, useRef, useState } from "react";
// Types only: the reader itself is loaded by the worker.
import type { OdfNote, RenderOptions } from "@testbench/bench-core/src/odf";
import type { OdfOpened, ShownDocument } from "@/workers/odf.worker";
import { HTML_LANG, type SiteLocale } from "@/content/i18n";
import { OdfDocument } from "@/components/tool/OdfDocument";
import { OdfSheets } from "@/components/tool/OdfSheet";
import { odfButton, OdfClient, odfField, OdfFailure } from "@/components/tool/odfClient";
import { useActiveLang } from "@/components/useActiveLang";
import { useToolText } from "@/components/tool/useToolText";

const SAMPLES = { letter: "sample-letter.odt", budget: "sample-budget.ods" };
/** The page says it beside the button. */
const SAMPLE_PASSWORD = "demo";

export function OdfViewerTool({ lang: routeLang = "en" }: { lang?: SiteLocale }) {
  const t = useToolText(routeLang);
  const lang = HTML_LANG[useActiveLang(routeLang)];
  const say = useCallback((template: string, params: Record<string, string | number> = {}) =>
    t(template).replace(/\{(\w+)\}/g, (all, key: string) => {
      const v = params[key];
      return v === undefined ? all : typeof v === "number" ? v.toLocaleString(lang) : v;
    }), [t, lang]);

  const client = useRef<OdfClient | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const opened = useRef(0); // counts the files, so that an answer about an older one is dropped

  const [phase, setPhase] = useState<"idle" | "opening" | "locked" | "ready">("idle");
  const [name, setName] = useState("");
  const [book, setBook] = useState<OdfOpened | null>(null);
  const [document_, setDocument] = useState<ShownDocument | null>(null);
  const [view, setViewState] = useState<RenderOptions>({ layout: "page", changes: "marked" });
  const [notes, setNotes] = useState<OdfNote[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const start = useCallback(() => {
    client.current?.close();
    client.current = new OdfClient(() => {
      setPhase("idle");
      setBook(null);
    });
    return client.current;
  }, []);

  useEffect(() => {
    start();
    return () => client.current?.close();
  }, [start]);

  const fail = useCallback((e: unknown) => {
    setError(e instanceof OdfFailure ? e.message : "This file could not be read. It may be damaged.");
  }, []);

  const read = useCallback(async (question: Promise<OdfOpened>) => {
    const turn = opened.current;
    const c = client.current!;
    try {
      const b = await question;
      if (opened.current !== turn) return;
      setBook(b);
      setDocument(b.document);
      setNotes(c.notes);
      setPassword("");
      setError(null);
      setPhase("ready");
    } catch (e) {
      if (opened.current !== turn) return;
      if (e instanceof OdfFailure && (e.code === "needs-password" || e.code === "wrong-password")) {
        setPhase("locked");
        setError(e.code === "wrong-password" ? e.message : null);
        setTimeout(() => passwordRef.current?.select());
      } else {
        fail(e);
        setPhase("idle");
      }
    }
  }, [fail]);

  const open = useCallback((file: File) => {
    let c = client.current;
    if (!c?.alive || c.busy) c = start();
    opened.current++;
    const layout = window.innerWidth < 860 ? "phone" : "page";
    const next: RenderOptions = { layout, changes: "marked" };
    setViewState(next);
    setPhase("opening");
    setName(file.name);
    setBook(null);
    setDocument(null);
    setNotes([]);
    setError(null);
    setPassword("");
    void read(c.ask<OdfOpened>({ type: "open", file, reader: navigator.language || "en-US", view: next }));
  }, [read, start]);

  async function openSample(file: string) {
    try {
      const res = await fetch(`/samples/${file}`);
      if (!res.ok) throw new Error(String(res.status));
      open(new File([await res.blob()], file));
    } catch {
      setError("The sample file could not be loaded. Check your connection and try again.");
    }
  }

  function unlock(e: React.FormEvent) {
    e.preventDefault();
    setPhase("opening");
    setError(null);
    void read(client.current!.ask<OdfOpened>({ type: "unlock", password }));
  }

  async function setView(next: RenderOptions) {
    const turn = opened.current;
    const c = client.current!;
    setRendering(true);
    try {
      const d = await c.ask<ShownDocument>({ type: "render", view: next });
      if (opened.current !== turn) return;
      setViewState(next);
      setDocument(d);
      setNotes(c.notes);
    } catch (e) {
      if (opened.current === turn) fail(e);
    } finally {
      setRendering(false);
    }
  }

  const ask = useCallback<OdfClient["ask"]>((req) => client.current!.ask(req), []);
  const info = book?.info;
  const facts = book && [
    { text: "OpenDocument Text", sheet: "OpenDocument Spreadsheet", slides: "OpenDocument Presentation", drawing: "OpenDocument Drawing" }[book.kind],
    book.encrypted && t("opened with a password"),
    info?.title, info?.creator,
  ].filter(Boolean).join(" · ");

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files[0];
          if (f) open(f);
        }}
        className={`flex flex-col items-center justify-center rounded-card border border-dashed px-4 text-center transition-colors ${
          phase === "ready" ? "py-4" : "py-8"
        } ${dragOver ? "border-ok bg-elevated" : "border-line-strong"}`}
      >
        <p className="text-sm text-body">{t("Drop an .odt, .ods or .odp file here")}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => inputRef.current?.click()}
            className="rounded-btn bg-ink px-4 py-2 text-sm font-medium text-canvas transition hover:opacity-90 active:scale-[0.98]">
            {t("Choose file")}
          </button>
          <button type="button" onClick={() => void openSample(SAMPLES.letter)} className={odfButton}>{t("Sample letter (.odt)")}</button>
          <button type="button" onClick={() => void openSample(SAMPLES.budget)} className={odfButton}>{say("Sample sheet (.ods, password: {password})", { password: SAMPLE_PASSWORD })}</button>
        </div>
        {/* No `accept`: phones grey out files whose ending they do not know. */}
        <input ref={inputRef} type="file" className="hidden" aria-label={t("Choose file")}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) open(f);
            e.target.value = "";
          }} />
        <p className="mt-3 font-mono text-xs text-ok">{t("Your file never leaves your browser.")}</p>
      </div>

      <div aria-live="polite">
        {phase === "opening" && <p className="mt-4 font-mono text-xs text-mute [overflow-wrap:anywhere]">{say("Reading {name}…", { name })}</p>}
      </div>

      {phase === "locked" && (
        <form onSubmit={unlock} className="mt-4 rounded-btn border border-line-soft p-3">
          <p className="text-sm text-body [overflow-wrap:anywhere]"><span className="font-mono text-ink">{name}</span>: {t("This file is protected with a password.")}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input ref={passwordRef} type={visible ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} aria-label={t("Password")} placeholder={t("Password")}
              autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className={`${odfField} flex-1 basis-48`} />
            <button type="submit" className={odfButton} disabled={password === ""}>{t("Open")}</button>
            <label className="flex items-center gap-1.5 text-xs text-mute"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> {t("Show password")}</label>
          </div>
          <p className="mt-2 text-xs text-mute">{t("The password is used in this browser only. It is not sent or stored.")}</p>
        </form>
      )}
      {error && <p className="mt-4 rounded-btn border border-err/40 px-3 py-2 text-sm text-err" role="alert">{t(error)}</p>}

      {phase === "ready" && book && (
        <section aria-label={t("Opened file")} className="mt-4">
          <p className="font-mono text-xs text-mute [overflow-wrap:anywhere]"><span className="text-ink">{name}</span> · {facts}</p>
          {notes.map((n) => (
            <p key={`${n.code}${n.params.name ?? ""}`} className={`mt-2 text-sm [overflow-wrap:anywhere] ${n.level === "damage" ? "text-warn" : "text-mute"}`}>{say(n.template, n.params)}</p>
          ))}
          {book.kind === "sheet"
            ? <OdfSheets key={opened.current} book={book} file={name} ask={ask} say={say} fail={fail} />
            : document_ && <OdfDocument key={opened.current} shown={document_} view={view} setView={(v) => void setView(v)} busy={rendering} say={say} slides={book.kind !== "text"} />}
        </section>
      )}
    </div>
  );
}
