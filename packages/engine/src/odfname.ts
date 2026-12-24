/** The letters of a spreadsheet column: 0 is A, 26 is AA. A file of its own, so that a page can use it without the reader. */
export function columnLetters(c: number): string {
  let s = "";
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
