"use client";

import { useEffect, useMemo, useState } from "react";
import {
  cropSegments,
  hexDumpLines,
  mergeSegments,
  repairChecksums,
  segmentsToBin,
  toCArray,
  toIntelHex,
  toSrec,
} from "@testbench/bench-core";
import { buttonCls, DropFile, fill, primaryCls, saveBlob } from "@/components/tool/filekit";
import {
  bareName, crc32Of, FIRMWARE_FILES, FORMAT_NAME, hex8, MAX_BIN, moved, openFirmware, openText, parseAddress, spanOf,
  type Firmware, type Opened,
} from "@/components/tool/firmwareFile";
import { useToolText } from "@/components/tool/useToolText";

type Format = "bin" | "ihex" | "srec" | "c";
interface Source { id: number; opened: Opened; /** Address of a binary, as typed. */ base: string }

const labelCls = "text-xs font-medium uppercase tracking-wide text-mute";
const fieldCls =
  "mt-1.5 w-full rounded-btn border bg-well px-3 py-2 font-mono text-sm text-ink outline-none transition-colors focus:border-mute";
const border = (ok: boolean) => (ok ? "border-line-strong" : "border-err");
/** Bytes of a hex dump, and lines of text, in the preview. */
const PREVIEW = 512, PREVIEW_LINES = 40;
const SHOWN_SEGMENTS = 50;
let nextId = 1;

export function HexSrecBinTool() {
  const t = useToolText();
  const [files, setFiles] = useState<Source[]>([]);
  const [text, setText] = useState("");
  const [pasted, setPasted] = useState<Source | null>(null);
  const [wanted, setWanted] = useState<Format | null>(null);
  const [fillText, setFill] = useState("FF");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [start, setStart] = useState("");
  const [perLine, setPerLine] = useState(16);
  const [srecBytes, setSrecBytes] = useState(0);

  useEffect(() => {
    const h = setTimeout(() => setPasted(text.trim() === "" ? null : { id: 0, opened: openText("", text), base: "0" }), 200);
    return () => clearTimeout(h);
  }, [text]);

  async function open(list: File[]) {
    const opened = await Promise.all(list.map(openFirmware));
    setFiles((old) => [...old, ...opened.map((o) => ({ id: nextId++, opened: o, base: o.ok && o.firmware.kind === "bin" ? "08000000" : "0" }))]);
  }
  function repair(s: Source) {
    if (s.opened.ok || !s.opened.text) return;
    const fixed = repairChecksums(s.opened.text).text;
    if (s.id === 0) return setText(fixed);
    const again = openText(s.opened.name, fixed);
    setFiles((old) => old.map((x) => (x.id === s.id ? { ...x, opened: again } : x)));
  }

  const sources = useMemo(() => (pasted ? [...files, pasted] : files), [files, pasted]);
  const good = sources.filter((s): s is Source & { opened: { ok: true; firmware: Firmware } } => s.opened.ok);
  const basesOk = good.every((s) => s.opened.firmware.kind !== "bin" || parseAddress(s.base) !== null);

  const all = useMemo(() => {
    const parts = good.flatMap((s) => moved(s.opened.firmware.segments, s.opened.firmware.kind === "bin" ? parseAddress(s.base) ?? 0 : 0));
    return mergeSegments(parts);
    // `good` is derived from sources.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources]);
  const whole = spanOf(all.segments);
  const fromV = from.trim() === "" ? whole?.from ?? 0 : parseAddress(from), toV = to.trim() === "" ? whole?.to ?? 0 : parseAddress(to);
  const startV = start.trim() === "" ? null : parseAddress(start), fillV = /^\s*(0x)?[0-9a-f]{1,2}\s*$/i.test(fillText) ? parseInt(fillText.replace(/0x/i, ""), 16) : null;
  const rangeOk = fromV !== null && toV !== null && fromV <= toV;

  const out = useMemo(() => {
    if (!rangeOk) return [];
    const part = cropSegments(all.segments, fromV, toV);
    return part.length && startV !== null ? moved(part, startV - part[0]!.address) : part;
  }, [all, rangeOk, fromV, toV, startV]);
  const span = spanOf(out);
  const tooHigh = !!span && span.to > 0xffffffff;
  const entry = good.map((s) => s.opened.firmware).find((f) => f.startAddress !== null);
  const shift = span && startV !== null && rangeOk ? span.from - cropSegments(all.segments, fromV, toV)[0]!.address : 0;
  const entryAt = entry ? (entry.startIsSegmented && !shift ? entry.startAddress! : entry.startAddress! + shift) : null;
  const entryOk = entryAt !== null && entryAt >= 0 && entryAt <= 0xffffffff && !(shift && entry!.startIsSegmented);

  const format: Format = wanted ?? (good.length && good.every((s) => s.opened.firmware.kind === "bin") ? "ihex" : "bin");
  const size = span ? span.to - span.from + 1 : 0;
  const tooBig = format === "bin" && size > MAX_BIN;
  const optionsOk = basesOk && rangeOk && !tooHigh && (start.trim() === "" || startV !== null) && fillV !== null;
  const name = good[0]?.opened.firmware.name ? bareName(good[0].opened.firmware.name) : "firmware";
  const crc = useMemo(() => (out.length ? crc32Of(out, fillV ?? 0xff) : null), [out, fillV]);

  const write = (segments: typeof out): Uint8Array | string => {
    const options = { bytesPerLine: perLine, startAddress: entryOk ? entryAt : null, startIsSegmented: !!entry?.startIsSegmented };
    if (format === "bin") return segmentsToBin(segments, fillV ?? 0xff).data;
    if (format === "ihex") return toIntelHex(segments, options);
    if (format === "srec") return toSrec(segments, { ...options, header: name, ...(srecBytes ? { addressBytes: srecBytes as 2 | 3 | 4 } : {}) });
    return toCArray(segments, name, perLine);
  };
  const preview = useMemo(() => {
    if (!span || !optionsOk) return "";
    const cut = (lines: string[], more: boolean) => lines.slice(0, PREVIEW_LINES).join("\n") + (more || lines.length > PREVIEW_LINES ? "\n…" : "");
    if (format === "bin") return cut(hexDumpLines(segmentsToBin(cropSegments(out, span.from, span.from + PREVIEW - 1), fillV ?? 0xff).data, span.from), size > PREVIEW);
    if (size <= 1 << 17) return cut((write(out) as string).trimEnd().split("\n"), false);
    // Large: the first records only. A C array states its length in the first line, so there is nothing to show of it.
    return format === "c" ? "" : cut((write(cropSegments(out, span.from, span.from + 64 * PREVIEW - 1)) as string).split("\n"), true);
    // write() depends on the values listed here only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out, format, perLine, srecBytes, fillV, optionsOk, name, entryAt]);
  const EXT: Record<Format, string> = { bin: "bin", ihex: "hex", srec: "s19", c: "c" };
  const save = (segments: typeof out, suffix = "") => saveBlob(new Blob([write(segments) as BlobPart], { type: format === "bin" ? "application/octet-stream" : "text/plain" }), `${name}${suffix}.${EXT[format]}`);

  const hexField = (id: string, label: string, value: string, set: (s: string) => void, ok: boolean, placeholder = "") => (
    <div>
      <label htmlFor={id} className={labelCls}>{t(label)}</label>
      <input id={id} value={value} onChange={(e) => set(e.target.value)} spellCheck={false} placeholder={placeholder} aria-invalid={!ok} className={`${fieldCls} ${border(ok)}`} />
    </div>
  );

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <DropFile t={t} prompt={t("Drop .hex, .s19 or .bin files here. Several files are merged.")} accept={`${FIRMWARE_FILES},text/plain`} multiple small={files.length > 0} onFiles={(f) => void open(f)} />
      <div className="mt-4">
        <label htmlFor="fw-text" className={labelCls}>{t("Or paste Intel HEX or S-Record text")}</label>
        <textarea id="fw-text" value={text} rows={files.length ? 2 : 4} spellCheck={false} onChange={(e) => setText(e.target.value)}
          placeholder={":10010000214601360121470136007EFE09D2190140\n:00000001FF"}
          className={`${fieldCls} resize-y text-xs ${border(!pasted || pasted.opened.ok)}`} />
      </div>

      {sources.length > 0 && (
        <ul className="mt-3 space-y-2">
          {sources.map((s) => {
            const f = s.opened.ok ? s.opened.firmware : null, title = (s.opened.ok ? s.opened.firmware.name : s.opened.name) || t("Pasted text");
            return (
              <li key={s.id} className={`rounded-btn border px-3 py-2 text-sm ${f ? "border-line-soft" : "border-err"}`}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="min-w-0 break-all font-mono text-ink">{title}</span>
                  {f && <span className="font-mono text-xs text-mute">{FORMAT_NAME[f.kind]} · {f.segments.reduce((n, x) => n + x.data.length, 0).toLocaleString()} {t("bytes")}{f.header && ` · “${f.header}”`}</span>}
                  {f?.kind === "bin" && (
                    <label className="flex items-center gap-2 text-xs text-mute">
                      {t("Base address (hex)")}
                      <input value={s.base} spellCheck={false} onChange={(e) => setFiles((old) => old.map((x) => (x.id === s.id ? { ...x, base: e.target.value } : x)))}
                        className={`w-28 rounded-btn border bg-well px-2 py-1 font-mono text-sm text-ink outline-none ${border(parseAddress(s.base) !== null)}`} />
                    </label>
                  )}
                  <button type="button" className={`${buttonCls} ml-auto`} onClick={() => (s.id === 0 ? setText("") : setFiles((old) => old.filter((x) => x.id !== s.id)))}>{t("Remove")}</button>
                </div>
                {!s.opened.ok && (
                  <p className="mt-1.5 text-xs text-err" role="alert">
                    {s.opened.problem.params.line && <>{t("Line")} {s.opened.problem.params.line}: </>}{fill(t(s.opened.problem.template), s.opened.problem.params)}{" "}
                    {s.opened.text && <button type="button" className="text-ink underline underline-offset-2" onClick={() => repair(s)}>{t("Correct all checksums")}</button>}
                  </p>
                )}
                {f?.notes.map((n) => <p key={n.template} className="mt-1.5 text-xs text-err" role="status">{fill(t(n.template), n.params)}</p>)}
              </li>
            );
          })}
        </ul>
      )}

      {good.length > 0 && (
        <>
          {all.conflicts > 0 && good.length > 1 && <p className="mt-2 text-xs text-err" role="status">{fill(t("The files overlap: {n} bytes have different values. The file further down counts."), { n: all.conflicts })}</p>}
          <div className="mt-4 max-h-72 overflow-auto rounded-btn border border-line-soft">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line-soft text-xs uppercase tracking-wide text-mute">
                  {["Segment", "Start", "End", "Bytes"].map((h) => <th key={h} className="px-3 py-2 font-medium">{t(h)}</th>)}
                  <th className="px-3 py-2" aria-label={t("Save only this")} />
                </tr>
              </thead>
              <tbody>
                {out.slice(0, SHOWN_SEGMENTS).map((s, i) => (
                  <tr key={i} className="border-b border-line-soft font-mono text-[13px] last:border-0">
                    <td className="px-3 py-2 text-mute">{i + 1}</td>
                    <td className="px-3 py-2 text-ink">{hex8(s.address)}</td>
                    <td className="px-3 py-2 text-body">{hex8(s.address + s.data.length - 1)}</td>
                    <td className="px-3 py-2 text-body">{s.data.length.toLocaleString()}</td>
                    <td className="px-3 py-1 text-right">
                      {out.length > 1 && optionsOk && <button type="button" className="font-sans text-xs text-ink underline underline-offset-2" onClick={() => save([s], `_${hex8(s.address).slice(2)}`)}>{t("Save only this")}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {out.length > SHOWN_SEGMENTS && <p className="mt-1.5 text-xs text-mute">{fill(t("{n} more segments"), { n: out.length - SHOWN_SEGMENTS })}</p>}

          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <div>
              <label htmlFor="fw-format" className={labelCls}>{t("Output format")}</label>
              <select id="fw-format" value={format} onChange={(e) => setWanted(e.target.value as Format)} className={`${fieldCls} border-line-strong`}>
                <option value="bin">BIN</option>
                <option value="ihex">Intel HEX</option>
                <option value="srec">S-Record (S19, S37)</option>
                <option value="c">{t("C array")}</option>
              </select>
            </div>
            {format === "bin" ? hexField("fw-fill", "Fill gaps with (hex)", fillText, setFill, fillV !== null) : (
              <div>
                <label htmlFor="fw-line" className={labelCls}>{t("Bytes per line")}</label>
                <select id="fw-line" value={perLine} onChange={(e) => setPerLine(Number(e.target.value))} className={`${fieldCls} border-line-strong`}>
                  {[8, 16, 32, 64].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
            )}
            {format === "srec" && (
              <div>
                <label htmlFor="fw-srec" className={labelCls}>{t("Record type")}</label>
                <select id="fw-srec" value={srecBytes} onChange={(e) => setSrecBytes(Number(e.target.value))} className={`${fieldCls} border-line-strong`}>
                  <option value={0}>{t("Automatic")}</option>
                  <option value={2}>S1 (16-bit)</option>
                  <option value={3}>S2 (24-bit)</option>
                  <option value={4}>S3 (32-bit)</option>
                </select>
              </div>
            )}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {hexField("fw-from", "From address (hex)", from, setFrom, rangeOk, whole ? hex8(whole.from) : "")}
            {hexField("fw-to", "To address (hex)", to, setTo, rangeOk, whole ? hex8(whole.to) : "")}
            {hexField("fw-start", "Move start to (hex)", start, setStart, start.trim() === "" || (startV !== null && !tooHigh), t("unchanged"))}
          </div>

          {!out.length && rangeOk && <p className="mt-3 text-sm text-err" role="status">{t("There is no data between these addresses.")}</p>}
          {span && (
            <>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button type="button" disabled={!optionsOk || tooBig} onClick={() => save(out)} className={primaryCls}>
                  {t("Save as")} .{EXT[format]}
                </button>
                <span className="font-mono text-xs text-mute">
                  {hex8(span.from)} … {hex8(span.to)} · {size.toLocaleString()} {t("bytes")}
                  {crc && ` · CRC-32 ${crc}`}
                  {entryOk && ` · ${t("entry point")} ${hex8(entryAt!)}`}
                </span>
              </div>
              {tooBig && <p className="mt-2 text-sm text-err" role="alert">{fill(t("With the gaps filled this binary would have {mb} MB. Limit the addresses, or save the segments one by one."), { mb: Math.round(size / 1048576) })}</p>}
              {preview && !tooBig && (
                <pre aria-label={t("Preview")} tabIndex={0} className="mt-3 max-h-64 overflow-auto rounded-btn border border-line-soft bg-well p-3 font-mono text-[12px] leading-relaxed text-body">{preview}</pre>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
