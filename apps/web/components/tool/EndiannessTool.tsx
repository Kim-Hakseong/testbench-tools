"use client";

import { useEffect, useMemo, useState } from "react";
import {
  bytesToHex,
  numberToBytes,
  parseHex,
  readNumber,
  reverseBytes,
  reverseInGroups,
  swapBytesInWords,
  swapWords,
  type ByteOrder,
  type NumberKind,
} from "@testbench/bench-core";
import { CopyButton } from "@/components/CopyButton";
import { fill } from "@/components/tool/filekit";
import { HexInput } from "@/components/tool/HexInput";
import { ResultCard } from "@/components/tool/ResultCard";
import { useToolText } from "@/components/tool/useToolText";

const SHOWN = 256;
const ORDERS: { id: ByteOrder; name: string; letters: string }[] = [
  { id: "big", name: "Big-endian", letters: "ABCD" },
  { id: "little", name: "Little-endian", letters: "DCBA" },
  { id: "wordSwap", name: "Word swap", letters: "CDAB" },
  { id: "byteSwap", name: "Byte swap", letters: "BADC" },
];
const TYPES = [
  ["uint16", 2, "unsigned"], ["int16", 2, "signed"], ["uint32", 4, "unsigned"], ["int32", 4, "signed"],
  ["uint64", 8, "unsigned"], ["int64", 8, "signed"], ["float32", 4, "float"], ["float64", 8, "float"],
] as const;
const KIND_NAMES: Record<NumberKind, string> = { unsigned: "Unsigned", signed: "Signed", float: "Floating point" };

const labelCls = "text-xs font-medium uppercase tracking-wide text-mute";
const fieldCls = "mt-1.5 w-full rounded-btn border bg-well px-3 py-2 font-mono text-sm text-ink outline-none transition-colors focus:border-mute";

/** "0x123" is one value, 01 23; the parser for byte lists would read 12 03. */
const oneValue = (s: string) => s.replace(/^(\s*(?:0x)?)([0-9a-f](?:[0-9a-f]{2})+\s*)$/i, "$10$2");

export function EndiannessTool() {
  const t = useToolText();
  const [mode, setMode] = useState<"hex" | "number">("hex");
  const [input, setInput] = useState("12 34 56 78");
  const [numberText, setNumberText] = useState("305419896");
  const [type, setType] = useState<(typeof TYPES)[number][0]>("uint32");
  const [debounced, setDebounced] = useState({ input, numberText });
  /** Bytes of one value; 0 leaves it to the number of bytes. */
  const [group, setGroup] = useState(0);
  const [wantedKind, setKind] = useState<NumberKind>("unsigned");

  useEffect(() => {
    const h = setTimeout(() => setDebounced({ input, numberText }), 150);
    return () => clearTimeout(h);
  }, [input, numberText]);

  const parsed = useMemo(() => parseHex(oneValue(debounced.input)), [debounced.input]);
  const [, typeBytes, typeKind] = TYPES.find(([id]) => id === type)!;
  const typed = useMemo(() => numberToBytes(debounced.numberText, typeBytes, typeKind), [debounced.numberText, typeBytes, typeKind]);
  const bytes = mode === "number" ? (typed.ok ? typed.bytes : null) : parsed.ok && parsed.bytes.length > 0 ? parsed.bytes : null;

  // One value of up to 8 bytes: every reading of it. More bytes, or a smaller size chosen: a list of values.
  const n = bytes?.length ?? 0, size = group && group < n ? group : n <= 8 ? n : 4, single = size === n;
  const kind = wantedKind === "float" && size === 2 ? "unsigned" : wantedKind;
  const orders = ORDERS.filter((o) => (o.id === "big" || (o.id === "little" ? size > 1 : size === 4 || size === 8)));
  const kinds: NumberKind[] = single ? (size === 4 || size === 8 ? ["unsigned", "signed", "float"] : ["unsigned", "signed"]) : [kind];
  const count = single ? 1 : Math.floor(n / size);
  const rows = useMemo(() => {
    if (!bytes) return [];
    return single
      ? kinds.map((k) => ({ head: KIND_NAMES[k], cells: orders.map((o) => readNumber(bytes, o.id, k)) }))
      : Array.from({ length: Math.min(count, SHOWN) }, (_, i) => {
          const b = bytes.slice(i * size, (i + 1) * size);
          return { head: bytesToHex(b), cells: orders.map((o) => readNumber(b, o.id, kind)) };
        });
    // orders and kinds follow from the values listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bytes, single, size, kind, count]);
  const letters = (o: (typeof ORDERS)[number]) => (size === 4 ? ` (${o.letters})` : "");

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div className="flex rounded-btn border border-line-strong p-0.5" role="tablist" aria-label={t("Input mode")}>
        {([["hex", "Hex bytes"], ["number", "Number"]] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={mode === key} onClick={() => setMode(key)}
            className={`flex-1 rounded-[6px] px-3 py-1.5 text-sm transition-colors ${mode === key ? "bg-elevated text-ink" : "text-mute hover:text-body"}`}>
            {t(label)}
          </button>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="min-w-0">
          {mode === "hex" ? (
            <HexInput value={input} onChange={setInput} mode="hex" error={parsed.ok ? undefined : parsed.error} label="Value (hex bytes)" />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="endian-number" className={labelCls}>{t("Number")}</label>
                <input id="endian-number" value={numberText} onChange={(e) => setNumberText(e.target.value)} spellCheck={false}
                  aria-invalid={!typed.ok} className={`${fieldCls} ${typed.ok ? "border-line-strong" : "border-err"}`} />
              </div>
              <div>
                <label htmlFor="endian-type" className={labelCls}>{t("Type")}</label>
                <select id="endian-type" value={type} onChange={(e) => setType(e.target.value as typeof type)} className={`${fieldCls} border-line-strong`}>
                  {TYPES.map(([id]) => <option key={id} value={id}>{id}</option>)}
                </select>
              </div>
              {!typed.ok && (
                <p className="col-span-2 font-mono text-xs text-err" role="alert">
                  {typed.reason === "range"
                    ? fill(t("Does not fit in {type}: {min} … {max}"), { type, min: typed.min!, max: typed.max! })
                    : t(typeKind === "float" ? "Enter a number such as -273.15 or 1e-6." : "Enter a whole number, in decimal or as 0x… in hex.")}
                </p>
              )}
            </div>
          )}
          {bytes && (
            <p className="mt-2 font-mono text-xs text-mute">
              {bytes.length} {t("bytes")} ({bytes.length * 8}-bit)
            </p>
          )}
        </div>
        <div className="min-w-0 space-y-2.5">
          {bytes && (
            <>
              <ResultCard label={t("Byte-reversed (full endianness flip)")} value={bytesToHex(reverseBytes(bytes))} size="lg" />
              {n >= 2 && n % 2 === 0 && (
                <ResultCard label={t("Byte swap within 16-bit words (AB CD → BA DC)")} value={bytesToHex(swapBytesInWords(bytes))} />
              )}
              {n >= 4 && n % 4 === 0 && (
                <ResultCard label={t("16-bit word swap within 32-bit (AB CD EF GH → EF GH AB CD)")} value={bytesToHex(swapWords(bytes))} />
              )}
              {n >= 8 && n % 4 === 0 && (
                <ResultCard label={t("Each 32-bit value reversed")} value={bytesToHex(reverseInGroups(bytes, 4))} />
              )}
              {n >= 16 && n % 8 === 0 && (
                <ResultCard label={t("Each 64-bit value reversed")} value={bytesToHex(reverseInGroups(bytes, 8))} />
              )}
              <ResultCard label={t(mode === "number" ? "Bytes (big-endian)" : "Original")} value={bytesToHex(bytes)} />
            </>
          )}
        </div>
      </div>

      {bytes && (
        <div className="mt-5 border-t border-line-soft pt-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="text-sm font-medium text-ink">{t("Read as a number")}</div>
            {n > 2 && mode === "hex" && (
              <div className="flex flex-wrap items-center gap-2">
                <select aria-label={t("Size of one value")} value={size} onChange={(e) => setGroup(Number(e.target.value))}
                  className="rounded-btn border border-line-strong bg-well px-2.5 py-1.5 font-mono text-sm text-ink outline-none focus:border-mute">
                  {[...new Set([2, 4, 8].filter((b) => b < n).concat(n <= 8 ? n : []))].map((b) => <option key={b} value={b}>{b * 8}-bit</option>)}
                </select>
                {!single && <select aria-label={t("Type")} value={kind} onChange={(e) => setKind(e.target.value as NumberKind)}
                  className="rounded-btn border border-line-strong bg-well px-2.5 py-1.5 text-sm text-ink outline-none focus:border-mute">
                  {(["unsigned", "signed", "float"] as const).filter((k) => k !== "float" || size > 2).map((k) => <option key={k} value={k}>{t(KIND_NAMES[k])}</option>)}
                </select>}
                <CopyButton text={[["", ...orders.map((o) => o.name)], ...rows.map((r) => [r.head, ...r.cells])].map((r) => r.join("\t")).join("\n")} />
              </div>
            )}
          </div>
          <div className="mt-3 max-h-96 overflow-auto rounded-btn border border-line-soft">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line-soft text-xs uppercase tracking-wide text-mute">
                  <th className="px-3 py-2 font-medium">{single ? t("Type") : t("Bytes")}</th>
                  {orders.map((o) => <th key={o.id} className="whitespace-nowrap px-3 py-2 font-medium">{t(o.name)}{letters(o)}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-b border-line-soft last:border-0">
                    <td className={`whitespace-nowrap px-3 py-2 text-body ${single ? "" : "font-mono text-[13px]"}`}>{single ? t(r.head) : r.head}</td>
                    {r.cells.map((c, k) => <td key={k} className="whitespace-nowrap px-3 py-2 font-mono text-[13px] text-ink">{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!single && (count > SHOWN || n % size !== 0) && (
            <p className="mt-2 text-xs text-mute">
              {count > SHOWN && fill(t("The first {n} of {all} values."), { n: SHOWN, all: count })}{" "}
              {n % size !== 0 && fill(t("{n} bytes at the end do not make up a whole value."), { n: n % size })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
