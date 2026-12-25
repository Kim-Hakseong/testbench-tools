"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  bytesToHex,
  crcAsC,
  crcLabel,
  CrcStream,
  crcWide,
  crcWideBytes,
  parseHex,
  unreversedPoly,
  WIDE_CRC_PRESETS,
  wideCrcName,
  type HexParseError,
  type WideCrcParams,
} from "@testbench/bench-core";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { buttonCls, fill } from "@/components/tool/filekit";
import { HexInput, type InputMode } from "@/components/tool/HexInput";
import { ResultCard } from "@/components/tool/ResultCard";
import { useToolText } from "@/components/tool/useToolText";

const PIECE = 8 * 1024 * 1024;
const CHECK = new TextEncoder().encode("123456789");
const bitLength = (v: bigint) => (v === 0n ? 0 : v.toString(2).length);
const hexOf = (n: bigint) => n.toString(16).toUpperCase().padStart(2, "0");

/** A hex field of up to 65 bits: a polynomial may be written with its leading 1. */
function parseHexField(s: string): bigint | null {
  const raw = s.trim().replace(/^0x/i, "").replace(/[\s_]/g, "");
  return /^[0-9a-fA-F]{1,17}$/.test(raw) ? BigInt(`0x${raw}`) : null;
}

/**
 * Fully parameterized CRC panel: width / poly / init / reflect / xorout, for text
 * or a file. Without `start` it opens with the §9.1 worked example: CRC-8, poly
 * 0xD5, init 0xFF → 0x7C. With it, with that model and a Modbus request.
 */
export function CustomCrcTool({ start }: { start?: string }) {
  const t = useToolText();
  const first: WideCrcParams = WIDE_CRC_PRESETS.find((p) => p.name === start) ?? { width: 8, poly: 0xd5n, init: 0xffn, refin: false, refout: false, xorout: 0n };
  const [input, setInput] = useState(start ? "01 03 00 00 00 0A" : "123456789");
  const [mode, setMode] = useState<InputMode>(start ? "hex" : "ascii");
  const [debounced, setDebounced] = useState(input);
  const [file, setFile] = useState<File | null>(null);
  const [fileCrc, setFileCrc] = useState<{ key: string; value: bigint } | "failed" | null>(null);
  const [read, setRead] = useState(0);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [width, setWidth] = useState(first.width);
  const [poly, setPoly] = useState(hexOf(first.poly));
  const [init, setInit] = useState(hexOf(first.init));
  const [xorout, setXorout] = useState(hexOf(first.xorout));
  const [refin, setRefin] = useState(first.refin);
  const [refout, setRefout] = useState(first.refout);
  const [table, setTable] = useState(false);

  useEffect(() => {
    const h = setTimeout(() => setDebounced(input), 150);
    return () => clearTimeout(h);
  }, [input]);

  const { bytes, error } = useMemo((): { bytes: Uint8Array | null; error?: HexParseError } => {
    if (mode === "ascii") return { bytes: new TextEncoder().encode(debounced) };
    const r = parseHex(debounced);
    return r.ok ? { bytes: r.bytes } : { bytes: null, error: r.error };
  }, [debounced, mode]);

  const widthOk = Number.isInteger(width) && width >= 1 && width <= 64;
  const typed = parseHexField(poly), initV = parseHexField(init), xoroutV = parseHexField(xorout);
  const fits = (v: bigint | null): v is bigint => v !== null && widthOk && bitLength(v) <= width;
  // x^N, which every polynomial of width N has, is usually left out; some documents write it.
  const leading = typed !== null && widthOk && bitLength(typed) === width + 1;
  const polyV = leading ? typed - (1n << BigInt(width)) : typed;
  const polyOk = fits(polyV), initOk = fits(initV), xoroutOk = fits(xoroutV);
  const params: WideCrcParams | null = polyOk && initOk && xoroutOk ? { width, poly: polyV, init: initV, refin, refout, xorout: xoroutV } : null;
  const name = params && wideCrcName(params);
  const normal = polyOk ? unreversedPoly(polyV, width) : null;
  const show = (v: bigint) => "0x" + v.toString(16).toUpperCase().padStart(Math.ceil(width / 4), "0");
  const key = params ? [width, params.poly, params.init, refin, refout, params.xorout].join() : "";

  useEffect(() => {
    if (!file || !params) return;
    let gone = false;
    setRead(0);
    setFileCrc(null);
    void (async () => {
      try {
        const crc = new CrcStream(params);
        for (let at = 0; at < file.size && !gone; at += PIECE) {
          crc.update(new Uint8Array(await file.slice(at, at + PIECE).arrayBuffer()));
          if (!gone) setRead(Math.min(file.size, at + PIECE));
        }
        if (!gone) setFileCrc({ key, value: crc.value() });
      } catch {
        if (!gone) setFileCrc("failed");
      }
    })();
    return () => { gone = true; };
    // `key` stands for `params`, which is a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, key]);

  const value = !params ? null : !file ? bytes && crcWide(bytes, params) : fileCrc && fileCrc !== "failed" && fileCrc.key === key ? fileCrc.value : null;
  const size = file ? file.size : bytes?.length ?? 0;

  function loadPreset(wanted: string) {
    const p = WIDE_CRC_PRESETS.find((x) => x.name === wanted);
    if (!p) return;
    setWidth(p.width);
    setPoly(hexOf(p.poly));
    setInit(hexOf(p.init));
    setXorout(hexOf(p.xorout));
    setRefin(p.refin);
    setRefout(p.refout);
  }

  const labelCls = "text-xs font-medium uppercase tracking-wide text-mute";
  const fieldCls = "mt-1.5 w-full rounded-btn border bg-well px-3 py-2 font-mono text-sm text-ink outline-none transition-colors focus:border-mute";
  const hexField = (id: string, label: string, text: string, set: (s: string) => void, ok: boolean) => (
    <div>
      <label htmlFor={id} className={labelCls}>{t(label)}</label>
      <input id={id} value={text} onChange={(e) => set(e.target.value)} spellCheck={false} aria-invalid={!ok}
        className={`${fieldCls} ${ok ? "border-line-strong" : "border-err"}`} />
    </div>
  );

  return (
    <div
      className={`rounded-card border bg-surface p-4 sm:p-5 ${over ? "border-ok" : "border-line-strong"}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); setFile(f); } }}
    >
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="min-w-0">
          {file ? (
            <div>
              <div className={labelCls}>{t("Input")}</div>
              <div className="mt-2 flex items-center justify-between gap-3 rounded-btn border border-line-strong bg-well px-3 py-2.5">
                <span className="min-w-0 truncate font-mono text-sm text-ink">{file.name}</span>
                <button type="button" onClick={() => setFile(null)} className={buttonCls}>{t("Remove")}</button>
              </div>
            </div>
          ) : (
            <HexInput value={input} onChange={setInput} mode={mode} onModeChange={setMode} error={error} />
          )}
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => picker.current?.click()} className={buttonCls}>{t("Choose file")}</button>
            <span className="font-mono text-xs text-ok">{t("Your file never leaves your browser.")}</span>
            <input ref={picker} type="file" className="hidden" aria-label={t("Choose file")}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) setFile(f); e.target.value = ""; }} />
          </div>

          <div className="mt-4">
            <label htmlFor="load-preset" className={labelCls}>{t("Load preset")}</label>
            <select id="load-preset" value={name ?? ""} onChange={(e) => loadPreset(e.target.value)} className={`${fieldCls} border-line-strong`}>
              <option value="">{t("— choose a known model —")}</option>
              {WIDE_CRC_PRESETS.map((p) => (
                <option key={p.name} value={p.name}>{crcLabel(p.name)}</option>
              ))}
            </select>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="crc-width" className={labelCls}>{t("Width (1–64)")}</label>
              <input id="crc-width" type="number" min={1} max={64} value={Number.isNaN(width) ? "" : width}
                onChange={(e) => setWidth(e.target.value === "" ? NaN : Number(e.target.value))}
                aria-invalid={!widthOk} className={`${fieldCls} ${widthOk ? "border-line-strong" : "border-err"}`} />
            </div>
            {hexField("crc-poly", "Polynomial (hex)", poly, setPoly, polyOk)}
            {hexField("crc-init", "Init (hex)", init, setInit, initOk)}
            {hexField("crc-xorout", "XorOut (hex)", xorout, setXorout, xoroutOk)}
          </div>
          {leading && params && (
            <p className="mt-2 text-xs text-mute">{fill(t("The leading 1 (x^{n}) is implied: calculated with {poly}."), { n: String(width), poly: show(params.poly) })}</p>
          )}
          {normal !== null && polyV !== null && (
            <p className="mt-2 text-xs text-body" role="status">
              {fill(t("{typed} is {normal} with its bits reversed. This field takes the normal form."), { typed: show(polyV), normal: show(normal) })}{" "}
              <button type="button" className="text-ink underline underline-offset-2" onClick={() => { setPoly(hexOf(normal)); setRefin(true); setRefout(true); }}>
                {fill(t("Use {poly} with RefIn and RefOut"), { poly: show(normal) })}
              </button>
            </p>
          )}

          <div className="mt-3 flex gap-5">
            <label className="flex items-center gap-2 text-sm text-body">
              <input type="checkbox" checked={refin} onChange={(e) => setRefin(e.target.checked)} />
              RefIn
            </label>
            <label className="flex items-center gap-2 text-sm text-body">
              <input type="checkbox" checked={refout} onChange={(e) => setRefout(e.target.checked)} />
              RefOut
            </label>
          </div>
        </div>

        <div className="min-w-0 space-y-2.5">
          {value !== null && params ? (
            <>
              <ResultCard label={name ? crcLabel(name) : `CRC-${width} ${t("result")}`} value={show(value)} size="lg" />
              <ResultCard label={t("Bytes (little-endian)")} value={bytesToHex(crcWideBytes(value, width).le)} />
              <ResultCard label={t("Bytes (big-endian)")} value={bytesToHex(crcWideBytes(value, width).be)} />
              <ResultCard label={t("Decimal")} value={String(value)} />
              <ResultCard label={t("Check value (CRC of 123456789)")} value={show(crcWide(CHECK, params))} />
              <p className="pt-1 font-mono text-xs text-mute">{size.toLocaleString()} {t("bytes in")}</p>
            </>
          ) : (
            <p className="text-sm text-mute" role="status">
              {!params ? t("Fix the highlighted parameters to see results.")
                : !file ? t("Fix the input to see results.")
                : fileCrc === "failed" ? t("The browser could not read this file. It may have been moved or changed since you chose it.")
                : fill(t("Reading the file: {done} %"), { done: file.size ? Math.floor((100 * read) / file.size) : 0 })}
            </p>
          )}
        </div>
      </div>

      {params && (
        <details className="mt-5 border-t border-line-soft pt-4">
          <summary className="cursor-pointer text-sm font-medium text-ink">{t("C code for these parameters")}</summary>
          <label className="my-3 flex items-center gap-2 text-sm text-body">
            <input type="checkbox" checked={table} onChange={(e) => setTable(e.target.checked)} />
            {t("With a lookup table of 256 entries (faster, needs more flash)")}
          </label>
          <CodeSnippet language="C" code={crcAsC(params, table)} />
        </details>
      )}
    </div>
  );
}
