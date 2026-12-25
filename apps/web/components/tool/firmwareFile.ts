// Opening a firmware file for the converter and the comparison.

import { crcWide, cropSegments, firmwareKind, parseFirmwareText, segmentsToBin, WIDE_CRC_PRESETS, type FirmwareImage, type MemSegment } from "@testbench/bench-core";
import type { Problem } from "@/components/tool/filekit";

export interface Firmware {
  name: string;
  kind: "ihex" | "srec" | "bin";
  segments: MemSegment[];
  startAddress: number | null;
  startIsSegmented: boolean;
  header: string;
  /** Things to know that do not stop the work. */
  notes: Problem[];
}

export type Opened = { ok: true; firmware: Firmware } | { ok: false; name: string; problem: Problem; /** Set where wrong checksums are the fault. */ text?: string };

export const FORMAT_NAME = { ihex: "Intel HEX", srec: "S-Record", bin: "BIN" } as const;
export const FIRMWARE_FILES = ".hex,.ihex,.ihx,.h86,.srec,.s19,.s28,.s37,.sx,.mot,.mhx,.bin,.rom,.img,.eep";
export const hex8 = (n: number) => `0x${n.toString(16).toUpperCase().padStart(8, "0")}`;
/** Above this a binary with its gaps filled would not fit into the tab. */
export const MAX_BIN = 256 * 1024 * 1024;

export const bareName = (name: string) => name.replace(/\.(hex|ihex|ihx|h86|srec|s19|s28|s37|sx|mot|mhx|bin|rom|img|eep)$/i, "") || "firmware";

/** A hex address of up to 32 bits, with or without 0x. */
export function parseAddress(s: string): number | null {
  const raw = s.trim().replace(/^0x/i, "").replace(/[\s_]/g, "");
  return /^[0-9a-f]{1,8}$/i.test(raw) ? parseInt(raw, 16) : null;
}

export function openText(name: string, text: string): Opened {
  const r = parseFirmwareText(text);
  let image: FirmwareImage;
  const notes: Problem[] = [];
  if (r.ok) image = r.image;
  else if (r.partial && r.partial.segments.length) {
    image = r.partial;
    notes.push({ template: "The end-of-file record is missing. The file may be cut off.", params: {} });
  } else {
    const wrongSum = r.template.startsWith("Checksum mismatch");
    return { ok: false, name, problem: { template: r.template, params: { ...r.params, line: String(r.line) } }, ...(wrongSum ? { text } : {}) };
  }
  if (!image.segments.length) return { ok: false, name, problem: { template: "There is no data in this file.", params: {} } };
  if (image.conflicts) notes.push({ template: "{n} bytes are given twice with different values. The later record counts.", params: { n: image.conflicts } });
  if (image.countMismatch) notes.push({ template: "The file says it has {said} data records, but it has {found}. Lines may be missing.", params: { ...image.countMismatch } });
  return {
    ok: true,
    firmware: {
      name, kind: image.format, segments: image.segments, notes,
      // S9 with address 0 is what linkers write when there is no entry point.
      startAddress: image.format === "srec" && image.startAddress === 0 ? null : image.startAddress,
      startIsSegmented: !!image.startIsSegmented,
      header: image.header ?? "",
    },
  };
}

export async function openFirmware(file: File): Promise<Opened> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { ok: false, name: file.name, problem: { template: "The browser could not read this file. It may have been moved or changed since you chose it.", params: {} } };
  }
  if (!bytes.length) return { ok: false, name: file.name, problem: { template: "There is no data in this file.", params: {} } };
  const kind = firmwareKind(bytes);
  if (kind !== "bin") return openText(file.name, new TextDecoder("utf-8").decode(bytes));
  // A .hex file may hold anything, for example a plain list of bytes in text.
  const notes = /\.(hex|ihex|ihx|h86|srec|s19|s28|s37|sx|mot|mhx)$/i.test(file.name) ? [{ template: "This is no Intel HEX or S-Record file, so its bytes are used as they are.", params: {} }] : [];
  return { ok: true, firmware: { name: file.name, kind, segments: [{ address: 0, data: bytes }], startAddress: null, startIsSegmented: false, header: "", notes } };
}

export const moved = (segments: MemSegment[], by: number): MemSegment[] => (by ? segments.map((s) => ({ address: s.address + by, data: s.data })) : segments);
export const spanOf = (segments: MemSegment[]): { from: number; to: number } | null => {
  const last = segments[segments.length - 1];
  return last ? { from: segments[0]!.address, to: last.address + last.data.length - 1 } : null;
};

const CRC32 = WIDE_CRC_PRESETS.find((p) => p.name === "CRC-32")!;
/** CRC-32 of the binary the segments make, or null if that is too large. */
export function crc32Of(segments: MemSegment[], fill = 0xff): string | null {
  const span = spanOf(segments);
  if (!span || span.to - span.from >= MAX_BIN / 4) return null;
  return `0x${crcWide(segmentsToBin(cropSegments(segments, span.from, span.to), fill).data, CRC32).toString(16).toUpperCase().padStart(8, "0")}`;
}
