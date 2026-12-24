/// <reference lib="webworker" />
// Workbook worker: a large or damaged .xlsx is unpacked here, so that it never
// blocks the page. The page ends a worker that runs too long.
import { readXlsx, XlsxError, type XlsxProblem, type XlsxSheet } from "@testbench/bench-core/src/msa";

export type XlsxAnswer = { sheets: XlsxSheet[] } | { problem: XlsxProblem };

self.onmessage = async (e: MessageEvent<File>) => {
  let answer: XlsxAnswer;
  try {
    answer = { sheets: readXlsx(new Uint8Array(await e.data.arrayBuffer())) };
  } catch (error) {
    answer = { problem: error instanceof XlsxError ? error.code : "damaged" };
  }
  self.postMessage(answer);
};
