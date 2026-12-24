// Compound files ([MS-CFB]): the container of .msg. Read only. Pure TS, no DOM.
//
// The file is a small file system whose tables are linked lists, so every chain
// is checked for loops, and the bytes handed out are counted: a small file can
// otherwise claim the same data thousands of times.

import { startsWith, utf16 } from "./mailtext";
import { MailError } from "./mailtypes";

const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const MAX_SECTOR = 0xfffffffa;

export const isCompoundFile = (data: Uint8Array): boolean => startsWith(data, SIGNATURE);

export interface CfbEntry {
  id: number;
  name: string;
  /** 1 storage, 2 stream, 5 root */
  type: number;
  left: number;
  right: number;
  child: number;
  start: number;
  size: number;
}

export class CompoundFile {
  /** The directory has entries of a kind that does not exist. */
  damaged = false;
  readonly root: CfbEntry;
  private readonly view: DataView;
  private readonly sectorSize: number;
  private readonly miniCutoff: number;
  private readonly fat: Uint32Array;
  private readonly miniFat: Uint32Array;
  private readonly miniStream: Uint8Array;
  private readonly entries = new Map<number, CfbEntry>();
  private readonly childLists = new Map<number, CfbEntry[]>();
  private budget: number;

  constructor(private readonly data: Uint8Array) {
    if (!isCompoundFile(data) || data.length < 512) throw new MailError("damaged", "header");
    const view = this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const shift = view.getUint16(30, true);
    if (view.getUint16(28, true) !== 0xfffe || (shift !== 9 && shift !== 12) || view.getUint16(32, true) !== 6) throw new MailError("damaged", "header");
    this.sectorSize = 1 << shift;
    this.miniCutoff = view.getUint32(56, true);
    this.budget = data.length * 8 + (64 << 20);

    // The list of FAT sectors: 109 in the header, the rest in a chain of their own.
    const fatSectors: number[] = [];
    for (let i = 0; i < 109; i++) {
      const s = view.getUint32(76 + i * 4, true);
      if (s > MAX_SECTOR) break;
      fatSectors.push(s);
    }
    const seen = new Set<number>();
    const perSector = this.sectorSize / 4;
    for (let s = view.getUint32(68, true); s <= MAX_SECTOR;) {
      const at = (s + 1) * this.sectorSize;
      if (seen.has(s) || at + this.sectorSize > data.length) throw new MailError("damaged", "DIFAT");
      seen.add(s);
      for (let i = 0; i < perSector - 1; i++) {
        const v = view.getUint32(at + i * 4, true);
        if (v <= MAX_SECTOR) fatSectors.push(v);
      }
      s = view.getUint32(at + this.sectorSize - 4, true);
    }
    const declared = view.getUint32(44, true);
    if (declared > 0 && fatSectors.length > declared) fatSectors.length = declared;
    // No more table than the file has sectors.
    const useful = Math.ceil(data.length / this.sectorSize / perSector) + 1;
    if (fatSectors.length > useful) fatSectors.length = useful;
    this.fat = new Uint32Array(fatSectors.length * perSector);
    for (const [n, s] of fatSectors.entries()) {
      const at = (s + 1) * this.sectorSize;
      if (at + this.sectorSize > data.length) throw new MailError("damaged", "FAT");
      for (let i = 0; i < perSector; i++) this.fat[n * perSector + i] = view.getUint32(at + i * 4, true);
    }

    const directory = this.chain(view.getUint32(48, true), null);
    const d = new DataView(directory.buffer, directory.byteOffset, directory.byteLength);
    for (let id = 0; (id + 1) * 128 <= directory.length; id++) {
      const at = id * 128;
      const type = directory[at + 66]!;
      if (type === 0) continue;
      const nameLength = d.getUint16(at + 64, true);
      if (type !== 1 && type !== 2 && type !== 5) {
        if (!(type === 0xff && nameLength === 0xffff)) this.damaged = true; // some writers fill free entries with FF
        continue;
      }
      const u32 = (offset: number) => d.getUint32(at + offset, true);
      // Version 3 files may hold rubbish in the upper half of the size.
      const size = u32(120) + (shift === 12 ? u32(124) * 4294967296 : 0);
      const name = nameLength >= 2 && nameLength <= 64 ? utf16(directory.subarray(at, at + nameLength - 2)) : "";
      this.entries.set(id, { id, name, type, left: u32(68), right: u32(72), child: u32(76), start: u32(116), size });
    }
    const root = this.entries.get(0);
    if (root?.type !== 5) throw new MailError("damaged", "root");
    this.root = root;

    const miniStart = view.getUint32(60, true);
    const mini = view.getUint32(64, true) > 0 && miniStart <= MAX_SECTOR ? this.chain(miniStart, null) : new Uint8Array(0);
    const m = new DataView(mini.buffer, mini.byteOffset, mini.byteLength);
    this.miniFat = Uint32Array.from({ length: mini.length >> 2 }, (_, i) => m.getUint32(i * 4, true));
    this.miniStream = root.size > 0 && root.start <= MAX_SECTOR ? this.chain(root.start, root.size) : new Uint8Array(0);
  }

  /** What a storage holds, in order. */
  children(of: CfbEntry): CfbEntry[] {
    const known = this.childLists.get(of.id);
    if (known) return known;
    const out: CfbEntry[] = [];
    const visited = new Set<number>();
    const stack: CfbEntry[] = [];
    for (let next = of.child; ;) {
      let e = this.entries.get(next);
      while (e && !visited.has(next)) {
        visited.add(next);
        stack.push(e);
        next = e.left;
        e = this.entries.get(next);
      }
      const node = stack.pop();
      if (!node) break;
      out.push(node);
      next = node.right;
    }
    this.childLists.set(of.id, out);
    return out;
  }

  /** The bytes of a stream. Shorter than `entry.size` when the file does not hold the rest. */
  read(entry: CfbEntry): Uint8Array {
    if (entry.type !== 2 || entry.size === 0) return new Uint8Array(0);
    return entry.size < this.miniCutoff ? this.miniChain(entry.start, entry.size) : this.chain(entry.start, entry.size);
  }

  /** The chain from `start`: all of it, or up to `size` bytes. */
  private chain(start: number, size: number | null): Uint8Array {
    return this.follow(this.data, this.sectorSize, this.sectorSize, this.fat, start, size);
  }

  private miniChain(start: number, size: number): Uint8Array {
    return this.follow(this.miniStream, 0, 64, this.miniFat, start, size);
  }

  private follow(from: Uint8Array, offset: number, sector: number, table: Uint32Array, start: number, size: number | null): Uint8Array {
    const runs: Uint8Array[] = [];
    let length = 0;
    const limit = from.length / sector + 1; // more steps than sectors is a loop
    for (let s = start, steps = 0; s <= MAX_SECTOR && (size === null || length < size); steps++) {
      const at = s * sector + offset;
      if (steps > limit || at >= from.length) break;
      const run = from.subarray(at, at + sector); // the last sector of a file may be short
      runs.push(run);
      length += run.length;
      s = table[s] ?? 0xffffffff;
    }
    const out = new Uint8Array(size === null ? length : Math.min(size, length));
    this.budget -= out.length;
    if (this.budget < 0) throw new MailError("damaged", "the same data is used too often");
    let at = 0;
    for (const run of runs) {
      out.set(run.subarray(0, out.length - at), at);
      at += run.length;
    }
    return out;
  }
}
