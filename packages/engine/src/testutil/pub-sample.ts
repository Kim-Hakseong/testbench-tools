// The sample on the page: a made-up flyer. Written to apps/web/public/samples/sample-flyer.pub.

import { long, wmf, writePub, type WritePara, type WriteShape } from "./pub-writer";

const NAVY = 0x804000, RED = 0x3050c0, GREEN = 0x40a040, WHITE = 0xffffff;
const p = (text: string, more: Partial<WritePara> = {}, run = {}): WritePara => ({ runs: [{ text, size: 12, ...run }], ...more });

/** Points of a circle. */
const circle = (x: number, y: number, r: number, n = 28): number[] => Array.from({ length: n }, (_, i) => [x + r * Math.cos((i * 2 * Math.PI) / n), y + r * Math.sin((i * 2 * Math.PI) / n)]).flat().map(Math.round);

export function samplePub(): Uint8Array {
  const tent = wmf(1000, 800, [
    [0xf5dcb4, 0, 0, 1000, 0, 1000, 800, 0, 800], [0x40d0ff, ...circle(840, 150, 80)], [0x50b060, 0, 610, 260, 560, 560, 620, 1000, 540, 1000, 800, 0, 800],
    [0x3050c0, 180, 420, 500, 140, 820, 420], [0xf0f0ff, 220, 420, 780, 420, 780, 700, 220, 700], [0x3050c0, 300, 420, 380, 420, 380, 700, 300, 700], [0x3050c0, 620, 420, 700, 420, 700, 700, 620, 700],
    [0x404060, 440, 700, 440, 540, 500, 480, 560, 540, 560, 700], [0x804000, 496, 140, 496, 60, 570, 85, 504, 110, 504, 140],
  ]);
  const cells = [["Stall", "Opens", "Price"], ["Face painting", "10 am", "$3"], ["Cake table", "11 am", "from $1"], ["Tombola", "1 pm", "$2"]];
  let end = 0;
  const cellEnds = cells.flat().map((c) => (end += c.length + 1));
  const story: WritePara[] = [
    p("The Maple Street Spring Fair is back on the school field. Come early: the first fifty visitors get a free plant for the garden.", { align: 6, after: 0.08 }),
    p("The brass band plays at noon, and the raffle is drawn at four. All money goes to new books for the library.", { align: 6, after: 0.08 }),
    p("We still need people who bake, carry tables or stay a little longer to tidy up. Leave your name at the office or write to fair@example.com.", { align: 6, after: 0.08 }),
    p("If it rains, everything moves into the gym. Dogs on a lead are welcome outside. Please leave the car at home: the bicycle stand has room for two hundred.", { align: 6 }),
  ];
  const front: WriteShape[] = [
    { x: 0.5, y: 0.5, w: 7.5, h: 1.5, fill: NAVY, fillTo: GREEN },
    { x: 0.9, y: 0.7, w: 6.7, h: 1.05, type: 136, fill: WHITE, wordart: { text: "Spring Fair", font: "Arial", bold: true } },
    { x: 0.5, y: 2.1, w: 7.5, h: 0.45, text: 2, valign: 1 },
    { x: 0.5, y: 2.75, w: 3.6, h: 2.3, text: 1, chain: 0, wrap: [5] },
    { x: 4.4, y: 2.75, w: 3.6, h: 2.3, text: 1, chain: 1 },
    { x: 0.5, y: 3.45, w: 1.75, h: 1.4, picture: 0, type: 75 },
    { x: 0.5, y: 5.6, w: 7.5, h: 1.6, text: 3, table: { columns: [3.5, 2, 2], rows: [0.4, 0.4, 0.4, 0.4], cells: cells.flatMap((r, i) => r.map((_, k): [number, number, number, number] => [i, i, k, k])) } },
    { x: 6.1, y: 7.8, w: 1.7, h: 1.7, type: 12, fill: 0x20c0ff, line: RED, lineWidth: 2, rotation: 12 },
    { x: 0.5, y: 7.9, w: 5.2, h: 1.5, type: 2, line: NAVY, lineWidth: 1.5, text: 4, valign: 1 },
  ];
  const back: WriteShape[] = [
    { x: 0.5, y: 0.6, w: 7.5, h: 0.6, text: 5 },
    { x: 0.5, y: 1.4, w: 7.5, h: 3, text: 6 },
    { x: 0.5, y: 10, w: 7.5, h: 0.3, text: 7 },
  ];
  return writePub({
    width: 8.5, height: 11, pages: [front, back], fonts: ["Arial", "Times New Roman"], colors: [0, NAVY, RED, WHITE], pictures: [{ type: "wmf", data: tent }],
    normal: [long(0x34, Math.round((1.1 * 96 * 914400) / 72 / 4) * 4 + 2)],
    texts: [
      { id: 1, paragraphs: story },
      { id: 2, paragraphs: [p("Saturday, 9 May, 10 am to 5 pm, Maple Street School", { align: 2 }, { size: 16, bold: true, color: 1 })] },
      { id: 3, paragraphs: cells.flatMap((r, i) => r.map((c) => p(c, {}, { bold: i === 0, color: i === 0 ? 2 : 0 }))), cellEnds },
      { id: 4, paragraphs: [{ align: 2, runs: [{ text: "Sample file. ", size: 13, bold: true }, { text: "The fair, the street and the school are made up.", size: 13, italic: true, font: 1 }] }] },
      { id: 5, paragraphs: [p("Helpers wanted", {}, { size: 24, font: 1, color: 1 })] },
      { id: 6, paragraphs: ["Bake a cake and bring it before nine", "Look after a stall for an hour", "Lend us a gazebo, a till or a long table", "Stay until six to help tidy up"].map((t) => p(t, { bullet: 0x2022, first: -0.25, left: 0.5, after: 0.06 }, { size: 13 })) },
      { id: 7, paragraphs: [p("#", { align: 2 }, { size: 9 })] },
    ],
  });
}

