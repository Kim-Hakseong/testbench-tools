// Reads a bill of materials the visitor picked, in the browser: delimited text
// here, a workbook in a worker so that a damaged file cannot stop the page.

import { decodeBomText, findBomHeader, parseBomText } from "@testbench/bench-core/src/bom";
import type { XlsxAnswer } from "@/workers/xlsx.worker";

export interface BomFile {
  name: string;
  sheets: { name: string; rows: string[][]; header: number }[];
}

export type BomProblem = "tooLarge" | "oldExcel" | "unreadable" | "noLines";

const FILE_LIMIT = 20 * 1024 * 1024;

/** The sheets of a workbook, read in a worker. */
export function readWorkbook(file: File): Promise<XlsxAnswer> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL("../../workers/xlsx.worker.ts", import.meta.url));
    const end = (answer: XlsxAnswer) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(answer);
    };
    const timer = setTimeout(() => end({ problem: "damaged" }), 20_000);
    worker.onmessage = (e: MessageEvent<XlsxAnswer>) => end(e.data);
    worker.onerror = () => end({ problem: "damaged" });
    worker.postMessage(file);
  });
}

export async function readBomFile(file: File): Promise<BomFile | { problem: BomProblem }> {
  if (file.size > FILE_LIMIT) return { problem: "tooLarge" };
  const start = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if ((start[0] === 0x50 && start[1] === 0x4b) || (start[0] === 0xd0 && start[1] === 0xcf)) {
    const answer = await readWorkbook(file);
    if ("problem" in answer) return { problem: answer.problem === "encrypted-or-xls" ? "oldExcel" : "unreadable" };
    const sheets = answer.sheets.filter((s) => !s.hidden && s.rows.length).map((s) => {
      const text = Array.from(s.rows, (r) => Array.from(r ?? [], (c) => (c === null || c === undefined ? "" : String(c))));
      return { name: s.name, rows: text, header: findBomHeader(text) };
    });
    return sheets.length ? { name: file.name, sheets } : { problem: "noLines" };
  }
  const text = decodeBomText(new Uint8Array(await file.arrayBuffer()));
  if (text.includes("\u0000")) return { problem: "unreadable" };
  const table = parseBomText(text);
  return table.length ? { name: file.name, sheets: [{ name: file.name, rows: table, header: findBomHeader(table) }] } : { problem: "noLines" };
}
