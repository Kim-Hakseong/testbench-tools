"use client";

import { useMemo, useState } from "react";
import { byteAt, compareFirmware, repairChecksums, toIntelHex, toSrec, type FirmwareDifference } from "@testbench/bench-core";
import { buttonCls, DropFile, fill, saveBlob } from "@/components/tool/filekit";
import { crc32Of, FIRMWARE_FILES, FORMAT_NAME, hex8, moved, openFirmware, openText, parseAddress, spanOf, type Opened } from "@/components/tool/firmwareFile";
import { useToolText } from "@/components/tool/useToolText";

type Side = "a" | "b";
/** Changes with up to this many equal bytes in between are one row of the list. */
const JOIN = 8;
const PAGE = 100;
const ROWS = 12;
const KIND: Record<FirmwareDifference["kind"], string> = { changed: "Changed", onlyA: "Only in A", onlyB: "Only in B" };
const hex2 = (b: number | null) => (b === null ? "--" : b.toString(16).toUpperCase().padStart(2, "0"));

/** Two builds of a small program: one as Intel HEX, one as S-Record with other line lengths. */
function example(): Record<Side, Opened> {
  const old = Uint8Array.from({ length: 320 }, (_, i) => (i * 37 + (i >> 3) * 11) & 0xff), changed = new Uint8Array(336).fill(0xff);
  changed.set(old);
  changed.set([0x02, 0x01], 0x44); // version 1.2 instead of 1.1
  changed.set([0x10, 0x27, 0x00, 0x00], 0xa8);
  changed.set([0x4f, 0xf0, 0x00, 0x00, 0x70, 0x47, 0x00, 0xbf], 320);
  old.set([0x01, 0x01], 0x44);
  old.set([0xe8, 0x03, 0x00, 0x00], 0xa8);
  const settings = { address: 0x0800f800, data: Uint8Array.of(0xaa, 0x55, 0x01, 0x00) };
  return {
    a: openText("firmware-1.1.hex", toIntelHex([{ address: 0x08000000, data: old }, settings], { startAddress: 0x08000101 })),
    b: openText("firmware-1.2.s19", toSrec([{ address: 0x08000000, data: changed.subarray(0, 328) }], { bytesPerLine: 32, startAddress: 0x08000101, header: "v1.2" })),
  };
}

export function HexCompareTool() {
  const t = useToolText();
  const [opened, setOpened] = useState<Record<Side, Opened | null>>({ a: null, b: null });
  /** Address of a binary as typed; "" takes the start of the other file. */
  const [bases, setBases] = useState<Record<Side, string>>({ a: "", b: "" });
  const [erased, setErased] = useState(true);
  const [selected, setSelected] = useState(0);
  const [shown, setShown] = useState(PAGE);

  const reset = () => { setSelected(0); setShown(PAGE); };
  async function open(side: Side, list: File[]) {
    // Two files at once: the first is A, the second B.
    const got = await Promise.all(list.slice(0, 2).map(openFirmware));
    setOpened((old) => (got.length === 2 ? { a: got[0]!, b: got[1]! } : { ...old, [side]: got[0]! }));
    setBases((old) => (got.length === 2 ? { a: "", b: "" } : { ...old, [side]: "" }));
    reset();
  }
  function repair(side: Side) {
    const o = opened[side];
    if (!o || o.ok || !o.text) return;
    const again = openText(o.name, repairChecksums(o.text).text);
    setOpened((old) => ({ ...old, [side]: again }));
  }

  const file = (side: Side) => { const o = opened[side]; return o?.ok ? o.firmware : null; };
  const A = file("a"), B = file("b");
  const startOf = (side: Side): number | null => {
    const own = side === "a" ? A : B, other = side === "a" ? B : A;
    if (own?.kind !== "bin") return 0;
    if (bases[side].trim() !== "") return parseAddress(bases[side]);
    return other && other.kind !== "bin" ? spanOf(other.segments)!.from : 0;
  };
  const baseA = startOf("a"), baseB = startOf("b");
  const result = useMemo(() => {
    if (!A || !B || baseA === null || baseB === null) return null;
    const a = moved(A.segments, baseA), b = moved(B.segments, baseB);
    return { a, b, ...compareFirmware(a, b, { join: JOIN, missing: erased ? 0xff : null }) };
  }, [A, B, baseA, baseB, erased]);
  const sums = useMemo(() => ({ a: A && crc32Of(A.segments), b: B && crc32Of(B.segments) }), [A, B]);

  const differ = result ? result.changed + result.onlyA + result.onlyB : 0;
  const current = result?.differences[selected];
  const rows = useMemo(() => {
    if (!result || !current) return [];
    const from = Math.floor(current.from / 16) * 16;
    return Array.from({ length: Math.min(ROWS, Math.floor(current.to / 16) - from / 16 + 1) }, (_, r) => {
      const at = from + 16 * r, cells = Array.from({ length: 16 }, (_, i) => [byteAt(result.a, at + i), byteAt(result.b, at + i)] as const);
      return { at, cells };
    });
  }, [result, current]);
  const unequal = ([x, y]: readonly [number | null, number | null]) => (erased ? (x ?? 0xff) !== (y ?? 0xff) : x !== y);

  function saveList() {
    if (!result) return;
    const bytes = (s: typeof result.a, d: FirmwareDifference) => Array.from({ length: Math.min(64, d.to - d.from + 1) }, (_, i) => hex2(byteAt(s, d.from + i))).join(" ") + (d.to - d.from >= 64 ? " ..." : "");
    const lines = result.differences.map((d) => [KIND[d.kind], hex8(d.from), hex8(d.to), d.bytes, bytes(result.a, d), bytes(result.b, d)].join(","));
    saveBlob(new Blob([["Kind,From,To,Bytes different,A,B", ...lines].join("\r\n") + "\r\n"], { type: "text/csv" }), "differences.csv");
  }

  const panel = (side: Side) => {
    const o = opened[side], f = file(side), span = f && spanOf(f.segments), base = side === "a" ? baseA : baseB;
    return (
      <div className="min-w-0">
        <DropFile t={t} small prompt={t(side === "a" ? "File A, for example the old version" : "File B, for example the new version")} accept={`${FIRMWARE_FILES},*/*`} multiple onFiles={(l) => void open(side, l)} />
        {o && (
          <div className={`mt-2 rounded-btn border px-3 py-2 text-sm ${o.ok ? "border-line-soft" : "border-err"}`}>
            <div className="break-all font-mono text-ink">{o.ok ? o.firmware.name : o.name}</div>
            {!o.ok && (
              <p className="mt-1 text-xs text-err" role="alert">
                {o.problem.params.line && <>{t("Line")} {o.problem.params.line}: </>}{fill(t(o.problem.template), o.problem.params)}{" "}
                {o.text && <button type="button" className="text-ink underline underline-offset-2" onClick={() => repair(side)}>{t("Correct all checksums")}</button>}
              </p>
            )}
            {f && span && (
              <>
                <div className="mt-1 font-mono text-xs leading-relaxed text-mute">
                  {FORMAT_NAME[f.kind]} · {f.segments.reduce((n, s) => n + s.data.length, 0).toLocaleString()} {t("bytes")}{f.segments.length > 1 && ` · ${fill(t("{n} segments"), { n: f.segments.length })}`}
                  <br />
                  {hex8(span.from + (base ?? 0))} … {hex8(span.to + (base ?? 0))}
                  {sums[side] && <><br />CRC-32 {sums[side]}</>}
                  {f.startAddress !== null && <><br />{t("entry point")} {hex8(f.startAddress)}</>}
                  {f.header && <><br />S0 “{f.header}”</>}
                </div>
                {f.kind === "bin" && (
                  <label className="mt-2 flex items-center gap-2 text-xs text-mute">
                    {t("Base address (hex)")}
                    <input value={bases[side]} placeholder={hex8(base ?? 0)} spellCheck={false} onChange={(e) => { setBases((old) => ({ ...old, [side]: e.target.value })); reset(); }}
                      className={`w-32 rounded-btn border bg-well px-2 py-1 font-mono text-sm text-ink outline-none ${base === null ? "border-err" : "border-line-strong"}`} />
                  </label>
                )}
                {f.notes.map((n) => <p key={n.template} className="mt-1 text-xs text-err">{fill(t(n.template), n.params)}</p>)}
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{panel("a")}{panel("b")}</div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        {!A && !B && <button type="button" className={buttonCls} onClick={() => { setOpened(example()); setBases({ a: "", b: "" }); reset(); }}>{t("Show an example")}</button>}
        <label className="flex items-center gap-2 text-sm text-body">
          <input type="checkbox" checked={erased} onChange={(e) => { setErased(e.target.checked); reset(); }} />
          {t("Bytes missing in one file count as 0xFF (erased flash)")}
        </label>
      </div>

      {result && (
        <div className="mt-5 border-t border-line-soft pt-4">
          <p className={`text-base font-medium ${differ ? "text-ink" : "text-ok"}`} role="status">
            {differ
              ? fill(t(result.more ? "{n} bytes differ in more than {places} places" : "{n} bytes differ, places: {places}"), { n: differ, places: result.differences.length })
              : t("Same contents: every address holds the same byte.")}
          </p>
          <p className="mt-1 font-mono text-xs text-mute">
            {t("equal")} {result.equal.toLocaleString()} · {t("Changed")} {result.changed.toLocaleString()} · {t("Only in A")} {result.onlyA.toLocaleString()} · {t("Only in B")} {result.onlyB.toLocaleString()}
          </p>
          {A && B && A.startAddress !== B.startAddress && A.kind !== "bin" && B.kind !== "bin" && (
            <p className="mt-1 text-xs text-body">{t("The entry points differ.")}</p>
          )}

          {current && (
            <>
              <div className="mt-4 max-h-72 overflow-auto rounded-btn border border-line-soft">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-line-soft text-xs uppercase tracking-wide text-mute">
                      {["Start", "End", "Bytes different", "Kind"].map((h) => <th key={h} className="px-3 py-2 font-medium">{t(h)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {result.differences.slice(0, shown).map((d, i) => (
                      <tr key={d.from} onClick={() => setSelected(i)} className={`cursor-pointer border-b border-line-soft last:border-0 ${i === selected ? "bg-elevated" : "hover:bg-elevated"}`}>
                        <td className="px-3 py-1.5 font-mono text-[13px]"><button type="button" aria-pressed={i === selected} className="text-ink underline decoration-line-strong underline-offset-2">{hex8(d.from)}</button></td>
                        <td className="px-3 py-1.5 font-mono text-[13px] text-body">{hex8(d.to)}</td>
                        <td className="px-3 py-1.5 font-mono text-[13px] text-body">{d.bytes.toLocaleString()}</td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-body">{t(KIND[d.kind])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {result.differences.length > shown && <button type="button" className={buttonCls} onClick={() => setShown(shown + PAGE)}>{fill(t("Show {n} more"), { n: Math.min(PAGE, result.differences.length - shown) })}</button>}
                <button type="button" className={buttonCls} onClick={saveList}>{t("Save the list as CSV")}</button>
              </div>

              <div className="mt-4 overflow-x-auto rounded-btn border border-line-soft bg-well p-3" tabIndex={0} aria-label={t("Bytes at the selected difference")}>
                <table className="font-mono text-[12px] leading-relaxed">
                  <tbody>
                    {rows.map((r) => (["a", "b"] as const).map((side) => (
                      <tr key={`${r.at}${side}`} className={side === "b" ? "border-b border-line-soft last:border-0" : ""}>
                        <td className="pr-3 text-mute">{side === "a" ? hex8(r.at) : ""}</td>
                        <td className="pr-3 text-mute">{side.toUpperCase()}</td>
                        {r.cells.map((c, i) => {
                          const v = c[side === "a" ? 0 : 1];
                          return <td key={i} className={`px-1 ${unequal(c) ? (side === "a" ? "bg-elevated font-medium text-err" : "bg-elevated font-medium text-ok") : v === null ? "text-mute" : "text-body"}`}>{hex2(v)}</td>;
                        })}
                      </tr>
                    )))}
                  </tbody>
                </table>
              </div>
              {Math.floor(current.to / 16) - Math.floor(current.from / 16) + 1 > ROWS && <p className="mt-1.5 text-xs text-mute">{t("Only the first lines of this difference are shown.")}</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
