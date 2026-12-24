"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RenderOptions } from "@testbench/bench-core/src/odf";
import type { ShownDocument } from "@/workers/odf.worker";
import { CopyButton } from "@/components/CopyButton";
import { odfButton, odfField, type Say } from "@/components/tool/odfClient";
import { OdfFinder } from "@/components/tool/odfFind";

const chip = (on: boolean) =>
  `rounded-btn border px-3 py-1 text-xs transition-colors ${on ? "border-mute bg-elevated text-ink" : "border-line-soft text-mute hover:text-ink"}`;

/** A text document or slides in a frame that runs no scripts and loads nothing. */
export function OdfDocument({ shown, view, setView, busy, say, slides }: {
  shown: ShownDocument;
  view: RenderOptions;
  setView: (v: RenderOptions) => void;
  busy: boolean;
  say: Say;
  slides: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const finder = useRef<OdfFinder | null>(null);
  const [wanted, setWanted] = useState("");
  const [hits, setHits] = useState<{ count: number; now: number } | null>(null);
  const [ready, setReady] = useState(0);

  // The pictures get addresses that only this page knows.
  const { html, addresses } = useMemo(() => {
    const addresses = shown.pictures.map((p) => URL.createObjectURL(p));
    return { html: shown.html.replace(/odf-picture:(\d+)/g, (_, i: string) => addresses[Number(i)] ?? ""), addresses };
  }, [shown]);
  useEffect(() => () => addresses.forEach((a) => URL.revokeObjectURL(a)), [addresses]);

  // Paper and slides shrink to the width there is.
  useEffect(() => {
    const f = frame.current;
    if (!f) return;
    const fit = () => {
      const root = f.contentDocument?.documentElement;
      if (!root) return;
      const wide = slides || view.layout === "page";
      root.style.setProperty("zoom", wide && f.clientWidth > 0 ? String(Math.min(1, Math.max(0.2, (f.clientWidth - 18) / shown.width))) : "1");
    };
    fit();
    const o = new ResizeObserver(fit);
    o.observe(f);
    return () => o.disconnect();
  }, [shown, slides, view.layout, ready]);

  function find(step: number) {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    if (!finder.current || !hits) {
      finder.current ??= new OdfFinder(doc);
      const count = finder.current.find(wanted);
      setHits({ count, now: 0 });
      if (count > 0) finder.current.go(0);
      return;
    }
    if (hits.count === 0) return;
    const now = (hits.now + step + hits.count) % hits.count;
    finder.current.go(now);
    setHits({ ...hits, now });
  }

  function print() {
    const w = frame.current?.contentWindow;
    w?.focus();
    w?.print();
  }

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2">
        {!slides && (
          <div role="group" aria-label={say("Layout")} className="flex gap-1.5">
            {([["page", "Page width"], ["phone", "Screen width"]] as const).map(([layout, label]) => (
              <button key={layout} type="button" disabled={busy} aria-pressed={view.layout === layout} onClick={() => setView({ ...view, layout })} className={chip(view.layout === layout)}>{say(label)}</button>
            ))}
          </div>
        )}
        {shown.changes > 0 && (
          <div role="group" aria-label={say("Tracked changes")} className="flex gap-1.5">
            {([["marked", "Changes marked"], ["accepted", "Final text"]] as const).map(([changes, label]) => (
              <button key={changes} type="button" disabled={busy} aria-pressed={view.changes === changes} onClick={() => setView({ ...view, changes })} className={chip(view.changes === changes)}>{say(label)}</button>
            ))}
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          <CopyButton text={shown.text} label={say("Copy all text")} />
          <button type="button" className={odfButton} onClick={print}>{say("Print")}</button>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <form className="flex min-w-0 flex-1 basis-60 items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); find(1); }}>
          <input type="search" value={wanted} aria-label={say("Search in the document")} placeholder={say("Search")} className={`${odfField} w-full flex-1`}
            onChange={(e) => { setWanted(e.target.value); setHits(null); finder.current?.clear(); }} />
          <button type="submit" className={odfButton} disabled={wanted.trim() === ""} aria-label={say("Next match")}>↓</button>
          <button type="button" className={odfButton} disabled={!hits?.count} onClick={() => find(-1)} aria-label={say("Previous match")}>↑</button>
          <span aria-live="polite" className="min-w-14 whitespace-nowrap font-mono text-xs text-mute">{hits && (hits.count === 0 ? say("Not found") : `${(hits.now + 1).toLocaleString()} / ${hits.count.toLocaleString()}`)}</span>
        </form>
      {(shown.headings.length > 1 || (slides && shown.slides > 1)) && (
        <label className="flex min-w-0 flex-1 basis-60 items-center gap-2 text-xs text-mute">
          <span className="shrink-0">{say(slides ? "Slide" : "Go to heading")}</span>
          <select value="" className={`${odfField} w-full flex-1`} onChange={(e) => frame.current?.contentDocument?.getElementById(e.target.value)?.scrollIntoView({ block: "start" })}>
            <option value="" disabled>—</option>
            {slides
              ? Array.from({ length: Math.min(2000, shown.slides) }, (_, i) => <option key={i} value={`s${i + 1}`}>{i + 1}</option>)
              : shown.headings.map((h) => <option key={h.id} value={h.id}>{`${" ".repeat(Math.min(5, h.level - 1))}${h.title}`}</option>)}
          </select>
        </label>
      )}
      </div>
      {/* No allow-scripts: nothing in the document can run. Same origin, so that this page can search and print it. */}
      <iframe ref={frame} title={say("The document")} srcDoc={html} sandbox="allow-same-origin allow-modals allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer"
        onLoad={() => { finder.current = null; setHits(null); setReady((n) => n + 1); }}
        className="mt-2 h-[75vh] min-h-96 w-full resize-y rounded-btn border border-line-soft bg-white" />
    </div>
  );
}
