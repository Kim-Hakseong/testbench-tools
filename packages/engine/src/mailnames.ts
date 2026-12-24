// Names of attachments. They come from the sender, so they are text, not paths. Pure TS, no DOM.

import { trimOff } from "./mailtext";

// COM¹ is reserved as well, and Windows also looks at "con .txt".
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])\s*(\..*)?$/i;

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
  // Windows compares names in capitals: "σ" and "ς" are one letter there.
  const key = (s: string): string => s.toUpperCase().toLowerCase();
  const used = new Set<string>();
  const next = new Map<string, number>();
  return names.map((raw) => {
    const name = safeFileName(raw);
    const [, stem, ending] = /^(.*?)(\.[^.]*)?$/.exec(name)!;
    let out = name;
    for (let n = next.get(key(name)) ?? 2; used.has(key(out)); n++) {
      out = `${stem} (${n})${ending ?? ""}`;
      next.set(key(name), n + 1);
    }
    used.add(key(out));
    return out;
  });
}

const PROGRAMS = new Set((
  "exe com bat cmd scr pif vbs vbe js jse wsf wsh msi msp hta cpl jar app command ps1 psm1 sh reg lnk scf inf dll iso img vhd vhdx apk dmg pkg " +
  "docm xlsm pptm xlam url chm one " +
  // What Outlook does not open either, and files of Office and Windows that run code or fetch it.
  "ade adp appcontent-ms application appref-ms appx appxbundle bas bgi csh diagcab fxp gadget grp hlp hpj htc ins isp its jnlp ksh mad maf mag mam maq mar mas mat mau mav maw mcf mda mdb mde mdt mdw mdz accda accdb accde accdr accdu " +
  "msc msh msh1 msh2 mshxml msix msixbundle appinstaller mst msu ops osd pcd pl plg prf prg ps1xml ps2 ps2xml psc1 psc2 psd1 psdm1 py pyc pyo pyw pyz pyzw rdp sct search-ms searchconnector-ms library-ms settingcontent-ms shb shs " +
  "sys theme themepack udl vb vbp vsmacros vsto vsw webpnp website wim ws wsc xbap xll xla xlm xltm xnk dotm potm ppam ppsm sldm ppa wll iqy oqy dqy rqy slk wiz"
).split(" "));

/** Files that can run something when they are opened. */
export const canRun = (name: string): boolean => PROGRAMS.has(/\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? "");
