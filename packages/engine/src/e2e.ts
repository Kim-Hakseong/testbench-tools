// AUTOSAR end-to-end protection (E2E): the header with CRC, counter and length
// that profiles 1 to 44 put into a message. Pure TS.
//
// Written from the AUTOSAR document "E2E Protocol Specification" (FO, R22-11)
// and checked with its protocol examples and with the open-source library
// autosar-e2e (see e2e.test.ts).

import { crc, type CrcParams } from "./checksum";

export type E2eProfile = "1" | "2" | "4" | "5" | "6" | "7" | "8" | "11" | "22" | "44";
export type E2eIdMode = "both" | "alternating" | "low" | "nibble";

export interface E2eConfig {
  profile: E2eProfile;
  /** One number, or for profiles 2 and 22 a list of 16 bytes. */
  dataId: number;
  dataIdList: number[];
  /** Profiles 1 and 11: which part of the data ID goes into the CRC. */
  idMode: E2eIdMode;
  /** Where the header starts, in bytes. */
  offset: number;
}

export interface E2eField { name: "CRC" | "Counter" | "Data ID" | "Data ID nibble" | "Length"; at: number; length: number; /** Only half a byte. */ half?: "low" | "high" }

export interface E2eProfileInfo {
  id: E2eProfile;
  crcName: string;
  /** Bytes the header takes from the message. */
  header: number;
  crcBytes: number;
  counterBits: number;
  idBits: number;
  idModes: E2eIdMode[];
}

const P: Record<E2eProfile, E2eProfileInfo> = {
  "1": { id: "1", crcName: "CRC-8, polynomial 0x1D", header: 2, crcBytes: 1, counterBits: 4, idBits: 16, idModes: ["both", "alternating", "low", "nibble"] },
  "2": { id: "2", crcName: "CRC-8, polynomial 0x2F", header: 2, crcBytes: 1, counterBits: 4, idBits: 8, idModes: [] },
  "4": { id: "4", crcName: "CRC-32, polynomial 0xF4ACFB13", header: 12, crcBytes: 4, counterBits: 16, idBits: 32, idModes: [] },
  "5": { id: "5", crcName: "CRC-16, polynomial 0x1021", header: 3, crcBytes: 2, counterBits: 8, idBits: 16, idModes: [] },
  "6": { id: "6", crcName: "CRC-16, polynomial 0x1021", header: 5, crcBytes: 2, counterBits: 8, idBits: 16, idModes: [] },
  "7": { id: "7", crcName: "CRC-64, polynomial 0x42F0E1EBA9EA3693", header: 20, crcBytes: 8, counterBits: 32, idBits: 32, idModes: [] },
  "8": { id: "8", crcName: "CRC-32, polynomial 0xF4ACFB13", header: 16, crcBytes: 4, counterBits: 32, idBits: 32, idModes: [] },
  "11": { id: "11", crcName: "CRC-8, polynomial 0x1D", header: 2, crcBytes: 1, counterBits: 4, idBits: 16, idModes: ["both", "nibble"] },
  "22": { id: "22", crcName: "CRC-8, polynomial 0x2F", header: 2, crcBytes: 1, counterBits: 4, idBits: 8, idModes: [] },
  "44": { id: "44", crcName: "CRC-32, polynomial 0xF4ACFB13", header: 12, crcBytes: 4, counterBits: 16, idBits: 32, idModes: [] },
};

export const E2E_PROFILES: readonly E2eProfileInfo[] = ["1", "2", "4", "5", "6", "7", "8", "11", "22", "44"].map((p) => P[p as E2eProfile]);
export const e2eProfile = (p: E2eProfile): E2eProfileInfo => P[p];

/** Largest counter value. Profiles 1 and 11 never send 15. */
export const maxCounter = (p: E2eProfile): number => (p === "1" || p === "11" ? 14 : 2 ** P[p].counterBits - 1);

/** The fields of the header in the message. */
export function e2eFields(c: E2eConfig): E2eField[] {
  const o = c.offset;
  switch (c.profile) {
    case "1":
    case "11": return [
      { name: "CRC", at: o, length: 1 }, { name: "Counter", at: o + 1, length: 1, half: "low" },
      ...(c.idMode === "nibble" ? [{ name: "Data ID nibble", at: o + 1, length: 1, half: "high" } as const] : []),
    ];
    case "2":
    case "22": return [{ name: "CRC", at: o, length: 1 }, { name: "Counter", at: o + 1, length: 1, half: "low" }];
    case "4":
    case "44": return [{ name: "Length", at: o, length: 2 }, { name: "Counter", at: o + 2, length: 2 }, { name: "Data ID", at: o + 4, length: 4 }, { name: "CRC", at: o + 8, length: 4 }];
    case "5": return [{ name: "CRC", at: o, length: 2 }, { name: "Counter", at: o + 2, length: 1 }];
    case "6": return [{ name: "CRC", at: o, length: 2 }, { name: "Length", at: o + 2, length: 2 }, { name: "Counter", at: o + 4, length: 1 }];
    case "7": return [{ name: "CRC", at: o, length: 8 }, { name: "Length", at: o + 8, length: 4 }, { name: "Counter", at: o + 12, length: 4 }, { name: "Data ID", at: o + 16, length: 4 }];
    case "8": return [{ name: "CRC", at: o, length: 4 }, { name: "Length", at: o + 4, length: 4 }, { name: "Counter", at: o + 8, length: 4 }, { name: "Data ID", at: o + 12, length: 4 }];
  }
}

const J1850: CrcParams = { width: 8, poly: 0x1d, init: 0, refin: false, refout: false, xorout: 0 }; // both values are 0 here, unlike in SAE J1850
const H2F: CrcParams = { width: 8, poly: 0x2f, init: 0xff, refin: false, refout: false, xorout: 0xff };
const CCITT: CrcParams = { width: 16, poly: 0x1021, init: 0xffff, refin: false, refout: false, xorout: 0 };
const P4: CrcParams = { width: 32, poly: 0xf4acfb13, init: 0xffffffff, refin: true, refout: true, xorout: 0xffffffff };

/** CRC-64/XZ. */
function crc64(data: Uint8Array): bigint {
  let r = 0xffffffffffffffffn;
  for (const b of data) {
    r ^= BigInt(b);
    for (let i = 0; i < 8; i++) r = r & 1n ? (r >> 1n) ^ 0xc96c5795d7870f42n : r >> 1n;
  }
  return r ^ 0xffffffffffffffffn;
}

/** The bytes the CRC runs over, in order: parts of the data ID in front or behind, the message without the CRC itself. */
export function e2eCrcInput(c: E2eConfig, message: Uint8Array): { before: number[]; message: Uint8Array; after: number[] } {
  const info = P[c.profile], crcField = e2eFields(c).find((f) => f.name === "CRC")!;
  const rest = new Uint8Array(message.length - info.crcBytes);
  rest.set(message.subarray(0, crcField.at));
  rest.set(message.subarray(crcField.at + info.crcBytes), crcField.at);
  const low = c.dataId & 0xff, high = (c.dataId >>> 8) & 0xff, counter = message[c.offset + 1]! & 15;
  switch (c.profile) {
    case "1":
    case "11": {
      const before = c.idMode === "both" ? [low, high] : c.idMode === "low" ? [low] : c.idMode === "nibble" ? [low, 0] : [counter % 2 === 0 ? low : high];
      return { before, message: rest, after: [] };
    }
    case "2":
    case "22": return { before: [], message: rest, after: [c.dataIdList[counter] ?? 0] };
    case "5": return { before: [], message: rest, after: [low, high] };
    case "6": return { before: [], message: rest, after: [high, low] };
    default: return { before: [], message: rest, after: [] }; // the data ID is in the message
  }
}

/** The CRC as the bytes that stand in the message. */
function crcOf(c: E2eConfig, message: Uint8Array): number[] {
  const i = e2eCrcInput(c, message), all = Uint8Array.from([...i.before, ...i.message, ...i.after]);
  const big = (v: number, n: number) => Array.from({ length: n }, (_, k) => (v >>> ((n - 1 - k) * 8)) & 0xff);
  switch (c.profile) {
    case "1":
    case "11": return [crc(all, J1850)];
    case "2":
    case "22": return [crc(all, H2F)];
    case "5": return big(crc(all, CCITT), 2).reverse(); // low byte first, the only profile that does so
    case "6": return big(crc(all, CCITT), 2);
    case "7": { const v = crc64(all); return Array.from({ length: 8 }, (_, k) => Number((v >> BigInt(56 - k * 8)) & 0xffn)); }
    default: return big(crc(all, P4), 4);
  }
}

export const e2eFits = (c: E2eConfig, length: number): boolean => Number.isInteger(c.offset) && c.offset >= 0 && c.offset + P[c.profile].header <= length;

function put(m: Uint8Array, f: E2eField, value: number) {
  if (f.half === "low") m[f.at] = (m[f.at]! & 0xf0) | (value & 15);
  else if (f.half === "high") m[f.at] = (m[f.at]! & 0x0f) | ((value & 15) << 4);
  else for (let k = 0; k < f.length; k++) m[f.at + k] = Math.floor(value / 256 ** (f.length - 1 - k)) & 0xff;
}

function get(m: Uint8Array, f: E2eField): number {
  if (f.half) return f.half === "low" ? m[f.at]! & 15 : m[f.at]! >> 4;
  let v = 0;
  for (let k = 0; k < f.length; k++) v = v * 256 + m[f.at + k]!;
  return v;
}

/** Writes counter, length, data ID and CRC into a copy of the message. */
export function e2eProtect(c: E2eConfig, message: Uint8Array, counter: number): Uint8Array {
  if (!e2eFits(c, message.length)) throw new RangeError("the message is shorter than the header");
  const m = message.slice();
  for (const f of e2eFields(c)) {
    if (f.name === "Counter") put(m, f, counter);
    if (f.name === "Length") put(m, f, m.length);
    if (f.name === "Data ID") put(m, f, c.dataId);
    if (f.name === "Data ID nibble") put(m, f, (c.dataId >>> 8) & 15);
  }
  m.set(crcOf(c, m), c.offset + (c.profile === "4" || c.profile === "44" ? 8 : 0));
  return m;
}

export interface E2eCheck {
  ok: boolean;
  counter: number;
  crcFound: number[];
  crcExpected: number[];
  lengthFound: number | null;
  lengthOk: boolean;
  idFound: number | null;
  idOk: boolean;
}

/** Checks a received message. */
export function e2eCheck(c: E2eConfig, message: Uint8Array): E2eCheck {
  if (!e2eFits(c, message.length)) throw new RangeError("the message is shorter than the header");
  const fields = e2eFields(c), of = (n: E2eField["name"]) => fields.find((f) => f.name === n);
  const crcField = of("CRC")!, crcFound = [...message.subarray(crcField.at, crcField.at + crcField.length)], crcExpected = crcOf(c, message);
  const length = of("Length"), id = of("Data ID"), nibble = of("Data ID nibble");
  const lengthFound = length ? get(message, length) : null, idFound = id ? get(message, id) : nibble ? get(message, nibble) : null;
  const lengthOk = lengthFound === null || lengthFound === message.length;
  const idOk = idFound === null || idFound === (id ? c.dataId >>> 0 : (c.dataId >>> 8) & 15);
  return { ok: crcFound.every((b, i) => b === crcExpected[i]) && lengthOk && idOk, counter: get(message, of("Counter")!), crcFound, crcExpected, lengthFound, lengthOk, idFound, idOk };
}

export type E2eHint =
  | { kind: "id-swapped"; dataId: number }
  | { kind: "id-mode"; idMode: E2eIdMode }
  | { kind: "crc-swapped" }
  | { kind: "profile"; profile: E2eProfile }
  | { kind: "id-fits"; dataId: number };

/** For a message that fails: the usual mistakes of a set-up that would make it right. */
export function e2eHints(c: E2eConfig, message: Uint8Array): E2eHint[] {
  const out: E2eHint[] = [], good = (d: E2eConfig, m = message) => e2eFits(d, m.length) && e2eCheck(d, m).ok, info = P[c.profile];
  if (info.idBits >= 16) {
    let swapped = 0;
    for (let k = 0; k < info.idBits / 8; k++) swapped = swapped * 256 + (Math.floor(c.dataId / 256 ** k) & 0xff);
    if (swapped !== c.dataId && good({ ...c, dataId: swapped })) out.push({ kind: "id-swapped", dataId: swapped });
  }
  for (const idMode of info.idModes) if (idMode !== c.idMode && good({ ...c, idMode })) out.push({ kind: "id-mode", idMode });
  if (info.crcBytes > 1) {
    const f = e2eFields(c).find((x) => x.name === "CRC")!, m = message.slice();
    m.set(message.slice(f.at, f.at + f.length).reverse(), f.at);
    if (good(c, m)) out.push({ kind: "crc-swapped" });
  }
  // One byte of CRC fits by chance too often to be a hint for another profile.
  for (const o of E2E_PROFILES) if (o.id !== c.profile && o.crcBytes > 1 && !(c.profile === "4" && o.id === "44") && !(c.profile === "44" && o.id === "4") && good({ ...c, profile: o.id })) out.push({ kind: "profile", profile: o.id });
  // In profiles 5 and 6 the data ID is not sent, and exactly one fits a given message.
  if (out.length === 0 && (c.profile === "5" || c.profile === "6")) {
    for (let id = 0; id < 65536; id++) if (id !== c.dataId && good({ ...c, dataId: id })) { out.push({ kind: "id-fits", dataId: id }); break; }
  }
  return out;
}
