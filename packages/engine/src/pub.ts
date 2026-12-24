// Microsoft Publisher files (.pub), versions 97 to 2021. Read only. Pure TS, no DOM.
//
//   openPub(bytes)            → what stands on the pages, texts, pictures
//   renderPub(doc, measurer)  → pages as SVG, with the lines broken for the fonts at hand
//
// pubread.ts, pubread97.ts, pubcollect.ts, pubshape.ts and pubtables.ts are ports of libmspub and under the MPL 2.0; the rest is MIT.

import { CompoundFile, isCompoundFile, type CfbEntry } from "./mailcfb";
import { Collector } from "./pubcollect";
import { PubReader } from "./pubread";
import { PubReader2000, PubReader97 } from "./pubread97";
import { Budget, ByteStream } from "./pubstream";
import { addPubNote, PubError, type PubDocument } from "./pubtypes";

export * from "./pubtypes";
export { renderPub, type PubMeasurer, type PubPicture, type PubRendering } from "./pubsvg";

function streamsOf(data: Uint8Array): { contents: ByteStream | null; quill: ByteStream | null; escher: ByteStream | null; delay: ByteStream | null } {
  let file: CompoundFile;
  try {
    file = new CompoundFile(data);
  } catch {
    throw new PubError("damaged");
  }
  const budget = new Budget(20_000_000 + data.length * 20);
  const get = (...path: string[]): ByteStream | null => {
    let at: CfbEntry | undefined = file.root;
    for (const name of path) at = at && file.children(at).find((e) => e.name.toLowerCase() === name.toLowerCase());
    if (!at) return null;
    try {
      return new ByteStream(file.read(at), budget);
    } catch {
      return null;
    }
  };
  return { contents: get("Contents"), quill: get("Quill", "QuillSub", "CONTENTS"), escher: get("Escher", "EscherStm"), delay: get("Escher", "EscherDelayStm") };
}

export function openPub(data: Uint8Array): PubDocument {
  if (!isCompoundFile(data)) {
    const start = String.fromCharCode(...data.subarray(0, 64));
    if (/^\s*(ssh-|ecdsa-|sk-|-{4,5} ?BEGIN|[\d ]+ \d+ \d{20,})/.test(start)) throw new PubError("ssh-key");
    throw new PubError("not-pub");
  }
  const streams = streamsOf(data);
  const head = streams.contents;
  if (!head || head.length < 32) throw new PubError(streams.quill || streams.escher ? "damaged" : "not-pub");
  if (head.data[0] !== 0xe8 || head.data[1] !== 0xac || head.data[3] !== 0) throw new PubError("not-pub");
  const version = head.data[2]!;
  const format = version === 0x2c ? "2002" : version === 0x22 ? (streams.quill ? "2000" : "97") : null;
  if (!format) throw new PubError("too-old");
  const read = (everyPage: boolean): PubDocument => {
    const out = new Collector();
    if (format === "2002") new PubReader(streams, out).read();
    else {
      const reader = format === "2000" ? new PubReader2000(streams, out) : new PubReader97(streams, out);
      reader.everyPage = everyPage;
      reader.read();
    }
    return out.finish(format);
  };
  let doc = read(false);
  if (format !== "2002" && !doc.pages.some((p) => p.items.length)) doc = read(true);
  if (!(doc.width > 0 && doc.height > 0 && doc.width < 1000 && doc.height < 1000)) throw new PubError("damaged");
  if (!doc.pages.length) throw new PubError("no-pages");
  if (format !== "2002") addPubNote(doc.notes, "old-format");
  return doc;
}
