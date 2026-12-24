// Mail files: winmail.dat (TNEF), Outlook .msg, .eml and signed .p7m. Pure TS, no DOM.
//
// Written after the reader of our own iPhone app, from the published formats:
// [MS-OXTNEF], [MS-CFB], [MS-OXMSG], [MS-OXRTFCP], [MS-OXRTFEX], RFC 2045 to
// 2049, 2047, 2231, 5322 and 5652. Reads only. A damaged file gives what can
// be read, with notes, or a MailError; never another exception.

import { isCompoundFile } from "./mailcfb";
import { looksLikeCms, readCms, unwrapSigned } from "./mailcms";
import { sortPictures } from "./mailhtml";
import { looksLikeEml, readEml } from "./mailmime";
import { readMsg } from "./mailmsg";
import { isTnef, readTnef } from "./mailtnef";
import { MailError, type MailMessage } from "./mailtypes";

export * from "./mailtypes";
export { mailDocument, type MailDocument } from "./mailhtml";
export { canRun, safeFileName, uniqueNames } from "./mailnames";

/** Opens a mail file by what it holds, whatever it is called. */
export const openMail = (data: Uint8Array, fileName: string): MailMessage => finish(read(data, fileName));

/** The same for the messages inside: a signed one is opened, and only pictures that the text shows count as such. */
function finish(m: MailMessage): MailMessage {
  m.messages = m.messages.map((inner) => {
    try {
      return finish({ ...unwrapSigned(inner), original: inner.original });
    } catch (e) {
      if (!(e instanceof MailError)) throw e;
      return finish(inner); // encrypted: it keeps its subject and its file
    }
  });
  return sortPictures(m);
}

function read(data: Uint8Array, fileName: string): MailMessage {
  if (isTnef(data)) return readTnef(data);
  if (isCompoundFile(data)) return unwrapSigned(readMsg(data));
  if (looksLikeCms(data)) return readCms(data, fileName);
  if (looksLikeEml(data)) return unwrapSigned(readEml(data));
  if (/\.p7[mcs]$/i.test(fileName)) throw new MailError("damaged", "S/MIME");
  throw new MailError(/\.(dat|tnef)$/i.test(fileName) ? "not-winmail" : "not-mail");
}
