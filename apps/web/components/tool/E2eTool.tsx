"use client";

import { useMemo, useState } from "react";
import {
  bytesToHex, e2eCheck, e2eCrcInput, e2eFields, e2eFits, e2eHints, e2eProfile, e2eProtect, E2E_PROFILES, maxCounter, parseHex,
  type E2eConfig, type E2eField, type E2eIdMode, type E2eProfile,
} from "@testbench/bench-core";
import { CopyButton } from "@/components/CopyButton";
import { buttonCls, fieldCls, fill, type Params } from "@/components/tool/filekit";
import { useToolText } from "@/components/tool/useToolText";

const LIST = "01 02 03 04 05 06 07 08 09 0A 0B 0C 0D 0E 0F 10";
const MODES: Record<E2eIdMode, string> = {
  both: "both bytes (BOTH)", alternating: "low and high byte in turn (ALT)", low: "low byte only (LOW)", nibble: "low byte, and a nibble in the message (NIBBLE)",
};
const TINT: Record<E2eField["name"], string> = { CRC: "#bbf7d0", Counter: "#bae6fd", "Data ID": "#fde68a", "Data ID nibble": "#fde68a", Length: "#ddd6fe" };
const labelCls = "block text-xs font-medium uppercase tracking-wide text-mute";
const hex = (n: number, digits = 2) => n.toString(16).toUpperCase().padStart(digits, "0");
const number = (s: string): number | null => {
  const t = s.trim();
  if (/^0x[0-9a-f]{1,8}$/i.test(t)) return parseInt(t, 16);
  return /^\d{1,10}$/.test(t) ? Number(t) : null;
};

/** The message, with the bytes of the header marked. */
function Bytes({ message, fields, label, t }: { message: Uint8Array; fields: E2eField[]; label: string; t: (s: string) => string }) {
  return (
    <div>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1 font-mono text-sm">
        {Array.from(message, (b, i) => {
          const f = fields.find((x) => i >= x.at && i < x.at + x.length);
          return (
            <span key={i} title={`${i}${f ? ` · ${fields.filter((x) => i >= x.at && i < x.at + x.length).map((x) => t(x.name)).join(" / ")}` : ""}`}
              className={`rounded-[4px] px-1.5 py-0.5 ${f ? "" : "bg-well text-body"}`} style={f ? { backgroundColor: TINT[f.name], color: "#1c1917" } : undefined}>{hex(b)}</span>
          );
        })}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-mute">
        {fields.map((f) => <span key={f.name}><span aria-hidden="true" className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ backgroundColor: TINT[f.name] }} />{t(f.name)}</span>)}
      </p>
    </div>
  );
}

export function E2eTool() {
  const t = useToolText();
  const say = (template: string, params: Params = {}) => fill(t(template), params);
  const [check, setCheck] = useState(false);
  const [profile, setProfile] = useState<E2eProfile>("5");
  const [id, setId] = useState("0x1234");
  const [ids, setIds] = useState(LIST);
  const [idMode, setIdMode] = useState<E2eIdMode>("both");
  const [offset, setOffset] = useState("0");
  const [counter, setCounter] = useState("0");
  const [text, setText] = useState("00 00 00 00 00 00 00 00");

  const info = e2eProfile(profile), usesList = info.idBits === 8;
  const parsed = useMemo(() => parseHex(text), [text]);
  const dataId = number(id), offsetNumber = number(offset), counterNumber = number(counter);
  const list = useMemo(() => { const r = parseHex(ids); return r.ok && r.bytes.length === 16 ? [...r.bytes] : null; }, [ids]);
  const idOk = usesList ? list !== null : dataId !== null && dataId < 2 ** info.idBits;
  const counterOk = counterNumber !== null && counterNumber <= maxCounter(profile);
  const mode = info.idModes.includes(idMode) ? idMode : "both";
  const config: E2eConfig | null = idOk && offsetNumber !== null ? { profile, dataId: dataId ?? 0, dataIdList: list ?? [], idMode: mode, offset: offsetNumber } : null;
  const message = parsed.ok ? parsed.bytes : null;
  const fits = config !== null && message !== null && e2eFits(config, message.length);

  const sent = !check && fits && counterOk ? e2eProtect(config!, message!, counterNumber!) : null;
  const seen = check && fits ? e2eCheck(config!, message!) : null;
  const hints = seen && !seen.ok ? e2eHints(config!, message!) : [];
  const shown = sent ?? (seen ? message! : null);
  const input = shown ? e2eCrcInput(config!, shown) : null;
  const fields = config ? e2eFields(config) : [];
  const digits = info.idBits / 4;

  const hintText = (h: (typeof hints)[number]) => {
    switch (h.kind) {
      case "id-swapped": return say("It fits with the bytes of the data ID swapped: {id}.", { id: `0x${hex(h.dataId, digits)}` });
      case "id-mode": return say("It fits with another data ID mode: {mode}.", { mode: t(MODES[h.idMode]) });
      case "crc-swapped": return t("It fits with the bytes of the CRC in reverse order.");
      case "profile": return say("It fits profile {n}.", { n: h.profile });
      case "id-fits": return say("Only data ID {id} would fit this message.", { id: `0x${hex(h.dataId, digits)}` });
    }
  };

  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div role="tablist" aria-label={t("Direction")} className="inline-flex rounded-btn border border-line-strong p-0.5">
        {([[false, "Protect a message"], [true, "Check a message"]] as const).map(([v, label]) => (
          <button key={label} type="button" role="tab" aria-selected={check === v}
            onClick={() => { if (v && sent) setText(bytesToHex(sent)); setCheck(v); }}
            className={`rounded-[6px] px-3 py-1.5 text-sm transition-colors ${check === v ? "bg-elevated text-ink" : "text-mute hover:text-body"}`}>{t(label)}</button>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="min-w-0">
          <span className={labelCls}>{t("Profile")}</span>
          <select value={profile} onChange={(e) => { const p = e.target.value as E2eProfile; setProfile(p); if ((number(id) ?? 0) >= 2 ** e2eProfile(p).idBits) setId("0x1234"); }} className={`${fieldCls} mt-1.5 w-full`}>
            {E2E_PROFILES.map((p) => <option key={p.id} value={p.id}>{say("Profile {n}", { n: p.id })}</option>)}
          </select>
        </label>
        {!usesList && (
          <label className="min-w-0">
            <span className={labelCls}>{t("Data ID")}</span>
            <input type="text" value={id} onChange={(e) => setId(e.target.value)} spellCheck={false} autoComplete="off" className={`${fieldCls} mt-1.5 w-full font-mono ${idOk ? "" : "border-err"}`} />
          </label>
        )}
        <label className="min-w-0">
          <span className={labelCls}>{t("Offset (bytes)")}</span>
          <input type="text" inputMode="numeric" value={offset} onChange={(e) => setOffset(e.target.value)} className={`${fieldCls} mt-1.5 w-full font-mono ${offsetNumber !== null ? "" : "border-err"}`} />
        </label>
        {!check && (
          <div className="min-w-0">
            <label htmlFor="e2e-counter" className={labelCls}>{t("Counter")}</label>
            <div className="mt-1.5 flex gap-1.5">
              <input id="e2e-counter" type="text" inputMode="numeric" value={counter} onChange={(e) => setCounter(e.target.value)} className={`${fieldCls} w-full font-mono ${counterOk ? "" : "border-err"}`} />
              <button type="button" className={buttonCls} disabled={!counterOk} onClick={() => setCounter(String(counterNumber! >= maxCounter(profile) ? 0 : counterNumber! + 1))}>+1</button>
            </div>
          </div>
        )}
        {info.idModes.length > 0 && (
          <label className="col-span-2 min-w-0 sm:col-span-4">
            <span className={labelCls}>{t("Data ID mode")}</span>
            <select value={mode} onChange={(e) => setIdMode(e.target.value as E2eIdMode)} className={`${fieldCls} mt-1.5 w-full sm:w-auto`}>
              {info.idModes.map((m) => <option key={m} value={m}>{t(MODES[m])}</option>)}
            </select>
          </label>
        )}
        {usesList && (
          <label className="col-span-2 min-w-0 sm:col-span-4">
            <span className={labelCls}>{t("Data ID list, 16 bytes for counter 0 to 15")}</span>
            <input type="text" value={ids} onChange={(e) => setIds(e.target.value)} spellCheck={false} autoComplete="off" className={`${fieldCls} mt-1.5 w-full font-mono ${idOk ? "" : "border-err"}`} />
          </label>
        )}
      </div>

      <label className="mt-4 block">
        <span className={labelCls}>{t(check ? "Received message (hex)" : "Message with room for the header (hex)")}</span>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} spellCheck={false}
          className={`mt-1.5 w-full resize-y rounded-btn border bg-well px-3 py-2.5 font-mono text-sm text-ink outline-none transition-colors focus:border-mute ${parsed.ok ? "border-line-strong" : "border-err"}`} />
      </label>

      <div aria-live="polite" className="mt-2">
        {!parsed.ok && <p className="text-sm text-err">{t("The message must be bytes in hexadecimal.")}</p>}
        {!idOk && <p className="text-sm text-err">{usesList ? t("The list must have exactly 16 bytes.") : say("The data ID of this profile goes up to {max}. Write 0x in front of a hexadecimal one.", { max: `0x${hex(2 ** info.idBits - 1, digits)}` })}</p>}
        {!check && !counterOk && <p className="text-sm text-err">{say("The counter of this profile goes from 0 to {max}.", { max: maxCounter(profile) })}</p>}
        {config && message && !fits && <p className="text-sm text-err">{say("The message is too short: this profile needs {n} bytes for its header, after the offset.", { n: info.header })}</p>}
      </div>

      {shown && input && (
        <div className="mt-3 space-y-4">
          {sent && (
            <div className="rounded-btn border border-line-soft bg-elevated p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-sm font-medium text-ink">{t("Protected message")}</h2>
                <CopyButton text={bytesToHex(sent)} label={t("Copy")} />
              </div>
              <Bytes message={sent} fields={fields} label={t("Protected message")} t={t} />
            </div>
          )}
          {seen && (
            <div className={`rounded-btn border p-3 ${seen.ok ? "border-ok/50" : "border-err/50"}`}>
              <p className={`text-sm font-medium ${seen.ok ? "text-ok" : "text-err"}`}>
                {seen.ok ? say("The message is right. Counter: {n}", { n: String(seen.counter) }) : t("The message is not right.")}
              </p>
              {!seen.ok && (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-body">
                  {seen.crcFound.some((b, i) => b !== seen.crcExpected[i]) && <li>{say("CRC: received {a}, calculated {b}", { a: seen.crcFound.map((b) => hex(b)).join(" "), b: seen.crcExpected.map((b) => hex(b)).join(" ") })}</li>}
                  {!seen.lengthOk && <li>{say("Length: the header says {a}, the message has {b} bytes", { a: String(seen.lengthFound), b: String(message!.length) })}</li>}
                  {!seen.idOk && <li>{say("Data ID: the message holds {a}", { a: `0x${hex(seen.idFound!, info.idBits === 32 ? 8 : 1)}` })}</li>}
                  {hints.map((h, i) => <li key={i} className="font-medium text-ink">{hintText(h)}</li>)}
                </ul>
              )}
              <div className="mt-3"><Bytes message={message!} fields={fields} label={t("Received message")} t={t} /></div>
            </div>
          )}
          <div>
            <h2 className="text-sm font-medium text-ink">{t("What the CRC runs over")}</h2>
            <p className="mt-1 break-words font-mono text-xs leading-relaxed text-body">
              {input.before.length > 0 && <><span className="rounded-[3px] px-1" style={{ backgroundColor: TINT["Data ID"], color: "#1c1917" }}>{input.before.map((b) => hex(b)).join(" ")}</span> </>}
              {bytesToHex(input.message)}
              {input.after.length > 0 && <> <span className="rounded-[3px] px-1" style={{ backgroundColor: TINT["Data ID"], color: "#1c1917" }}>{input.after.map((b) => hex(b)).join(" ")}</span></>}
            </p>
            <p className="mt-1 text-xs text-mute">{info.crcName}. {t("The marked bytes come from the data ID and are not sent.")}</p>
          </div>
        </div>
      )}
    </div>
  );
}
