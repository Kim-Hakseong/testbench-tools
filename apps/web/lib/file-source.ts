/// <reference lib="webworker" />
// Random access to a File inside a worker, with a bounded cache, so that a file
// of several gigabytes is never in memory as a whole.

const CHUNK = 256 * 1024;
const MAX_CHUNKS = 256; // 64 MB

export class FileSource {
  readonly size: number;
  private readonly chunks = new Map<number, Uint8Array>();
  private readonly reader = new FileReaderSync();

  constructor(private readonly file: File) {
    this.size = file.size;
  }

  private load(from: number, to: number): Uint8Array {
    return new Uint8Array(this.reader.readAsArrayBuffer(this.file.slice(from, to)));
  }

  private chunk(n: number): Uint8Array {
    let c = this.chunks.get(n);
    if (!c) {
      c = this.load(n * CHUNK, (n + 1) * CHUNK);
      if (this.chunks.size >= MAX_CHUNKS) this.chunks.delete(this.chunks.keys().next().value!);
      this.chunks.set(n, c);
    }
    return c;
  }

  /** `length` bytes from `at`; fewer at the end of the file. */
  read(at: number, length: number): Uint8Array {
    if (!(at >= 0) || at >= this.size || !(length > 0)) return new Uint8Array(0);
    length = Math.min(length, this.size - at);
    const first = Math.floor(at / CHUNK), from = at - first * CHUNK;
    if (from + length <= CHUNK) return this.chunk(first).subarray(from, from + length);
    if (length > 4 * CHUNK) return this.load(at, at + length);
    const out = new Uint8Array(length);
    for (let got = 0, n = first; got < length; n++) {
      const start = n === first ? from : 0;
      const piece = this.chunk(n).subarray(start, start + length - got);
      out.set(piece, got);
      got += piece.length;
    }
    return out;
  }
}
