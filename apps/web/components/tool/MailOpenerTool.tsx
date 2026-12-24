"use client";

import { useCallback, useEffect, useRef, useState } from "react";
// Types only: the reader itself is loaded by the worker.
import type { MailFileKind, MailRequest, MailResponse, SavedFile, ShownFile, ShownMail } from "@/workers/mail.worker";
import { HTML_LANG, type SiteLocale } from "@/content/i18n";
import { useActiveLang } from "@/components/useActiveLang";
import { useToolText } from "@/components/tool/useToolText";

const SAMPLE = "/samples/sample-winmail.dat";
/** Mail files open in a second or two. One that takes a minute was made to block its reader. */
const TIME_LIMIT = 60_000;
const SHOWN_PEOPLE = 30;

const buttonCls =
  "rounded-btn border border-line-strong px-3 py-1.5 text-sm text-body transition-colors hover:border-mute hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";
const headCls = "font-mono text-[11px] uppercase tracking-wide text-mute";

type Params = Record<string, string | number>;
type Person = ShownMail["from"][number];
type View = "html" | "plain" | "headers";

const fill = (template: string, params: Params) =>
  template.replace(/\{(\w+)\}/g, (all, key: string) => {
    const v = params[key];
    return v === undefined ? all : typeof v === "number" ? v.toLocaleString() : v;
  });

const size = (n: number, lang: string) => {
  const [value, unit] = n < 1000 ? [n, "byte"] : n < 1e6 ? [n / 1e3, "kilobyte"] : [n / 1e6, "megabyte"];
  return new Intl.NumberFormat(lang, { style: "unit", unit, unitDisplay: unit === "byte" ? "long" : "short", maximumFractionDigits: value < 10 && unit !== "byte" ? 1 : 0 }).format(value);
};

class WorkerError extends Error {}

/** The worker with the reader. It is started with the page, so that a file also opens after the connection is cut. */
class MailClient {
  /** False once it was stopped: the next file needs a new one. */
  alive = true;
  private readonly worker = new Worker(new URL("../../workers/mail.worker.ts", import.meta.url));
  private readonly waiting = new Map<number, { resolve: (r: never) => void; reject: (e: Error) => void; timer: number }>();
  private next = 0;

  constructor() {
    this.worker.onmessage = (e: MessageEvent<MailResponse>) => {
      const w = this.waiting.get(e.data.id);
      if (!w) return;
      this.waiting.delete(e.data.id);
      clearTimeout(w.timer);
      if (e.data.kind === "result") w.resolve(e.data.result as never);
      else w.reject(new WorkerError(e.data.template));
    };
    this.worker.onerror = (e) => {
      e.preventDefault();
      this.stop();
      this.fail("This file could not be read. It may be damaged.");
    };
  }

  private fail(template: string) {
    for (const w of this.waiting.values()) {
      clearTimeout(w.timer);
      w.reject(new WorkerError(template));
    }
    this.waiting.clear();
  }

  send<T extends ShownMail | SavedFile>(req: MailRequest): Promise<T> {
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.stop();
        this.fail("This file takes too long to read, so it was stopped. It may be damaged.");
      }, TIME_LIMIT);
      this.waiting.set(id, { resolve, reject, timer });
      this.worker.postMessage({ id, req });
    });
  }

  get busy() {
    return this.waiting.size > 0;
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

function save({ blob, name }: SavedFile) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function MailOpenerTool({ lang: routeLang = "en" }: { lang?: SiteLocale }) {
  const t = useToolText(routeLang);
  const lang = HTML_LANG[useActiveLang(routeLang)];
  const say = (template: string, params: Params = {}) => fill(t(template), params);

  const client = useRef<MailClient | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const opened = useRef(0); // counts the files, so that an answer about an older one is dropped

  const [phase, setPhase] = useState<"idle" | "opening" | "ready">("idle");
  const [name, setName] = useState("");
  const [mail, setMail] = useState<ShownMail | null>(null);
  const [path, setPath] = useState<number[]>([]);
  const [view, setView] = useState<View>("html");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    client.current = new MailClient();
    return () => client.current?.close();
  }, []);

  const fail = useCallback((e: unknown) => {
    setError(e instanceof WorkerError ? e.message : "This file could not be read. It may be damaged.");
  }, []);

  const present = (m: ShownMail, at: number[]) => {
    setMail(m);
    setPath(at);
    setView(m.html !== null ? "html" : "plain");
    setSaved(null);
    setPhase("ready");
  };

  const open = useCallback(async (file: File) => {
    let c = client.current;
    if (!c?.alive || c.busy) {
      c?.close();
      c = client.current = new MailClient();
    }
    const turn = ++opened.current;
    const current = () => opened.current === turn;
    setPhase("opening");
    setName(file.name);
    setMail(null);
    setError(null);
    try {
      const m = await c.send<ShownMail>({ type: "open", file });
      if (current()) present(m, []);
    } catch (e) {
      if (!current()) return;
      fail(e);
      setPhase("idle");
    }
  }, [fail]);

  async function openSample() {
    try {
      const res = await fetch(SAMPLE);
      if (!res.ok) throw new Error(String(res.status));
      await open(new File([await res.blob()], "winmail.dat"));
    } catch {
      setError("The sample file could not be loaded. Check your connection and try again.");
    }
  }

  async function go(to: number[]) {
    const c = client.current;
    if (!c) return;
    setError(null);
    const turn = opened.current;
    try {
      const m = await c.send<ShownMail>({ type: "show", path: to });
      if (opened.current !== turn) return;
      moved.current = true;
      present(m, to);
    } catch (e) {
      if (opened.current === turn) fail(e);
    }
  }

  // The button that was pressed is gone after a move between messages, so the focus goes to the new subject.
  useEffect(() => {
    if (moved.current) headingRef.current?.focus();
    moved.current = false;
  }, [path]);

  async function saveFile(kind: MailFileKind, index: number) {
    const c = client.current;
    if (!c) return;
    setSaved(null);
    setError(null);
    const turn = opened.current;
    try {
      const file = await c.send<SavedFile>({ type: "file", path, kind, index });
      if (opened.current !== turn) return;
      save(file);
      setSaved(file.name);
    } catch (e) {
      if (opened.current === turn) fail(e);
    }
  }

  const person = (p: Person) => {
    // Inside a company Outlook keeps "/O=…/CN=…" for an address. That is of no use to a reader.
    const address = p.address.startsWith("/") ? "" : p.address;
    return p.name && address && p.name !== address ? `${p.name} <${address}>` : p.name || address;
  };
  const people = (list: Person[]) =>
    list.slice(0, SHOWN_PEOPLE).map(person).filter(Boolean).join(", ") +
    (list.length > SHOWN_PEOPLE ? ` ${say("and {n} more", { n: list.length - SHOWN_PEOPLE })}` : "");
  const dateLine = (m: ShownMail) =>
    m.date === null
      ? m.dateText ?? ""
      : new Date(m.date).toLocaleString(lang, {
          year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short", timeZone: m.zoneKnown ? undefined : "UTC",
        });

  const line = (label: string, value: string) =>
    value !== "" && (
      <div className="flex flex-col gap-x-3 sm:flex-row">
        <dt className="shrink-0 text-mute sm:w-20">{label}</dt>
        <dd className="min-w-0 text-body [overflow-wrap:anywhere]">{value}</dd>
      </div>
    );

  const fileRow = (kind: MailFileKind, f: ShownFile, i: number, action?: React.ReactNode, title?: string) => (
    <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-sm text-ink [overflow-wrap:anywhere]">{title ?? f.name}</p>
        <p className="font-mono text-[11px] text-mute">{size(f.size, lang)}</p>
        {f.runs && <p className="mt-0.5 text-xs text-warn">{t("This file can start a program. Open it only if you trust the sender.")}</p>}
      </div>
      {action}
      <button type="button" className={buttonCls} onClick={() => void saveFile(kind, i)} aria-label={say("Save {name}", { name: f.name })}>{t("Save")}</button>
    </li>
  );

  const format = mail && { tnef: "winmail.dat (TNEF)", msg: "Outlook .msg", eml: ".eml" }[mail.source];
  const listCls = "mt-2 divide-y divide-line-soft rounded-btn border border-line-soft";
  const views: [View, string, boolean][] = mail
    ? [["html", t("Formatted"), mail.html !== null], ["plain", t("Plain text"), mail.plain !== null], ["headers", t("Header lines"), mail.headers !== ""]]
    : [];
  const available = views.filter(([, , there]) => there);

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
        <p className="text-sm text-body">{t("Drop a winmail.dat, .msg or .eml file here")}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => inputRef.current?.click()}
            className="rounded-btn bg-ink px-4 py-2 text-sm font-medium text-canvas transition hover:opacity-90 active:scale-[0.98]">
            {t("Choose file")}
          </button>
          <button type="button" onClick={() => void openSample()} className={buttonCls}>{t("Open a sample winmail.dat")}</button>
        </div>
        {/* No `accept`: phones grey out files whose ending they do not know, and .dat is one of them. */}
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

      {phase === "ready" && mail && (
        <article aria-label={t("Opened mail")} className="mt-4">
          <p className="font-mono text-xs text-mute [overflow-wrap:anywhere]"><span className="text-ink">{name}</span> · {format}</p>
          {path.length > 0 && (
            <button type="button" className={`${buttonCls} mt-3`} onClick={() => void go(path.slice(0, -1))}>← {t("Back to the mail around it")}</button>
          )}

          <h2 ref={headingRef} tabIndex={-1} className="mt-3 text-lg font-medium text-ink outline-none [overflow-wrap:anywhere]">{mail.subject || t("(no subject)")}</h2>
          <dl className="mt-2 space-y-1 text-sm">
            {line(t("From"), people(mail.from))}
            {line(t("To"), people(mail.to))}
            {line(t("Cc"), people(mail.cc))}
            {line(t("Bcc"), people(mail.bcc))}
            {line(t("Date"), dateLine(mail))}
          </dl>
          {mail.signed && (
            <p className="mt-3 rounded-btn border border-line-soft px-3 py-2 text-sm text-body [overflow-wrap:anywhere]">
              {t("This mail has a digital signature (S/MIME). It was not checked here.")}{" "}
              {mail.signer && say("The certificate names {name}, issued by {issuer}.", {
                name: [mail.signer.name, mail.signer.email].filter(Boolean).join(", ") || "—", issuer: mail.signer.issuer || "—",
              })}
            </p>
          )}
          {mail.notes.map((n, i) => (
            <p key={i} className={`mt-2 text-sm [overflow-wrap:anywhere] ${n.level === "damage" ? "text-warn" : "text-mute"}`}>{say(n.template, n.params)}</p>
          ))}

          {mail.files.length > 0 && (
            <section className="mt-4">
              <h3 className={headCls}>{t("Attachments")} ({(mail.files.length).toLocaleString(lang)})</h3>
              <ul className={listCls}>{mail.files.map((f, i) => fileRow("files", f, i))}</ul>
            </section>
          )}
          {mail.messages.length > 0 && (
            <section className="mt-4">
              <h3 className={headCls}>{t("Attached messages")} ({mail.messages.length.toLocaleString(lang)})</h3>
              <ul className={listCls}>
                {mail.messages.map((m, i) => {
                  const title = m.subject || t("(no subject)");
                  const read = (
                    <button type="button" className={buttonCls} onClick={() => void go([...path, i])} aria-label={say("Read {name}", { name: title })}>{t("Read")}</button>
                  );
                  return m.file ? fileRow("messages", m.file, i, read, title) : (
                    <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="text-sm text-ink [overflow-wrap:anywhere]">{title}</p>
                        {m.from && <p className="text-xs text-mute [overflow-wrap:anywhere]">{person(m.from)}</p>}
                      </div>
                      {read}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {mail.pictures.length > 0 && (
            <details className="mt-4">
              <summary className={`cursor-pointer ${headCls}`}>{t("Pictures in the text")} ({mail.pictures.length.toLocaleString(lang)})</summary>
              <ul className={listCls}>{mail.pictures.map((f, i) => fileRow("pictures", f, i))}</ul>
            </details>
          )}
          {mail.unlisted > 0 && <p className="mt-2 text-sm text-warn">{say("{n} more files are not listed.", { n: mail.unlisted })}</p>}
          <div aria-live="polite">{saved && <p className="mt-2 text-sm text-ok [overflow-wrap:anywhere]">{say("{name} is ready.", { name: saved })}</p>}</div>

          <section className="mt-5" aria-label={t("Text of the mail")}>
            {available.length > 1 && (
              <div role="group" aria-label={t("Show the mail as")} className="flex flex-wrap gap-1.5">
                {available.map(([v, label]) => (
                  <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
                    className={`rounded-btn border px-3 py-1 text-xs transition-colors ${view === v ? "border-mute bg-elevated text-ink" : "border-line-soft text-mute hover:text-ink"}`}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            {view === "html" && mail.blocked > 0 && (
              <p className="mt-2 text-sm text-mute [overflow-wrap:anywhere]">
                {say("{n} remote parts, such as pictures, were not loaded. The sender does not learn that you opened this mail.", { n: mail.blocked })}
                {mail.hosts.length > 0 && ` (${mail.hosts.slice(0, 5).join(", ")}${mail.hosts.length > 5 ? ", …" : ""})`}
              </p>
            )}
            {mail.cut && <p className="mt-2 text-sm text-warn">{t("This text is very long. Only the beginning is shown.")}</p>}
            {view === "html" && mail.html !== null ? (
              // Scripts, forms and this site's data are out of reach in here; the document itself forbids every request.
              // A click on a link opens a new tab, which is an ordinary page again.
              <iframe key={path.join()} title={t("Text of the mail")} srcDoc={mail.html} sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer"
                className="mt-2 h-[32rem] w-full resize-y rounded-btn border border-line-soft bg-white" />
            ) : view === "headers" ? (
              <pre tabIndex={0} aria-label={t("Header lines")} className="mt-2 max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-btn border border-line-soft bg-well p-3 font-mono text-[12px] leading-relaxed text-body [overflow-wrap:anywhere]">{mail.headers}</pre>
            ) : mail.plain?.trim() ? (
              <pre tabIndex={0} aria-label={t("Text of the mail")} dir="auto" className="mt-2 max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-btn border border-line-soft bg-well p-3 font-sans text-sm leading-relaxed text-body [overflow-wrap:anywhere]">{mail.plain}</pre>
            ) : (
              <p className="mt-2 text-sm text-mute">
                {mail.source === "tnef" ? t("This winmail.dat holds no text. The text is in the mail it came with.") : t("This mail has no text.")}
              </p>
            )}
          </section>
        </article>
      )}
    </div>
  );
}
