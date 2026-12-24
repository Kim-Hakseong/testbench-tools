// Names of attachments. They come from the sender, so they are text, not paths. Pure TS, no DOM.

import { trimOff } from "./mailtext";

const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

const bytesOf = (s: string): number => new TextEncoder().encode(s).length;

/** A name that is safe to save under on Windows, macOS, iOS, Android and Linux. */
export function safeFileName(raw: string): string {
  let name = trimOff(raw.normalize("NFC")
    // Marks that turn the direction of the text can make "exe.pdf" out of "fdp.exe".
    .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, "")
    .replace(/[/\\:*?"<>|]/g, "_"), /[\s.]/);
  name = Array.from(name, (c) => (/^[\ud800-\udfff]$/.test(c) ? "_" : c)).join(""); // half a character
  if (name === "") name = "attachment";
  if (RESERVED.test(name)) name = `_${name}`;
  if (bytesOf(name) > 200) {
    const ending = /\.[^.]{1,12}$/.exec(name)?.[0] ?? "";
    const stem = [...name.slice(0, name.length - ending.length)].slice(0, 200);
    while (bytesOf(stem.join("")) + bytesOf(ending) > 200) stem.pop();
    name = stem.join("") + ending;
  }
  return name;
}

/** Outlook calls every picture image001.png: the second becomes "image001 (2).png". */
export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>();
  const next = new Map<string, number>();
  return names.map((raw) => {
    const name = safeFileName(raw);
    const [, stem, ending] = /^(.*?)(\.[^.]*)?$/.exec(name)!;
    let out = name;
    for (let n = next.get(name.toLowerCase()) ?? 2; used.has(out.toLowerCase()); n++) {
      out = `${stem} (${n})${ending ?? ""}`;
      next.set(name.toLowerCase(), n + 1);
    }
    used.add(out.toLowerCase());
    return out;
  });
}

const PROGRAMS = new Set((
  "exe com bat cmd scr pif vbs vbe js jse wsf wsh msi msp hta cpl jar app command ps1 psm1 sh reg lnk scf inf dll iso img vhd vhdx apk dmg pkg " +
  "docm xlsm pptm xlam url chm one"
).split(" "));

/** Files that can run something when they are opened. */
export const canRun = (name: string): boolean => PROGRAMS.has(/\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? "");
