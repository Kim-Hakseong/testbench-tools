// Search inside the frame of a text document. The frame runs no scripts, so
// everything is done from here.

const MOST = 5000;

export class OdfFinder {
  /** The marks of each hit: one that runs over bold text has several. */
  private hits: HTMLElement[][] = [];
  private now = -1;

  constructor(private readonly doc: Document) {}

  get count() {
    return this.hits.length;
  }

  clear(): void {
    const parents = new Set<Node>();
    for (const marks of this.hits) for (const m of marks) {
      const p = m.parentNode;
      if (!p) continue;
      p.replaceChild(this.doc.createTextNode(m.textContent ?? ""), m);
      parents.add(p);
    }
    for (const p of parents) p.normalize();
    this.hits = [];
    this.now = -1;
  }

  /** Marks every place and returns their number. */
  find(wanted: string): number {
    this.clear();
    const q = wanted.replace(/\s+/g, " ").toLowerCase();
    if (q.trim() === "" || !this.doc.body) return 0;
    for (const block of this.doc.body.querySelectorAll(".p,h1,h2,h3,h4,h5,h6,.sn,.x,.cm")) {
      if (this.hits.length >= MOST) break;
      const nodes: { node: Text; from: number }[] = [];
      let text = "";
      const walk = this.doc.createTreeWalker(block, 4 /* text */);
      while (walk.nextNode()) {
        const node = walk.currentNode as Text;
        if (node.parentElement?.closest(".p,h1,h2,h3,h4,h5,h6,.sn,.x,.cm") !== block) continue;
        nodes.push({ node, from: text.length });
        text += node.data.replace(/\s/g, " ");
      }
      const low = text.toLowerCase();
      if (low.length !== text.length) continue; // a letter that has no small form of the same length
      const places: number[] = [];
      for (let i = low.indexOf(q); i >= 0 && this.hits.length + places.length < MOST; i = low.indexOf(q, i + q.length)) places.push(i);
      // From the back, so that the positions in front stay right.
      const found: HTMLElement[][] = [];
      for (const at of places.reverse()) {
        const marks: HTMLElement[] = [];
        for (let k = nodes.length - 1; k >= 0; k--) {
          const { node, from } = nodes[k]!;
          const a = Math.max(0, at - from), b = Math.min(node.data.length, at + q.length - from);
          if (a >= b) continue;
          const rest = node.splitText(a);
          if (b - a < rest.data.length) rest.splitText(b - a);
          const m = this.doc.createElement("mark");
          rest.parentNode!.replaceChild(m, rest);
          m.append(rest);
          marks.unshift(m);
        }
        if (marks.length > 0) found.unshift(marks);
      }
      this.hits.push(...found);
    }
    return this.hits.length;
  }

  /** Goes to a hit and brings it into view. */
  go(i: number): void {
    for (const m of this.hits[this.now] ?? []) m.className = "";
    this.now = i;
    const marks = this.hits[i];
    if (!marks) return;
    for (const m of marks) m.className = "now";
    marks[0]!.scrollIntoView({ block: "center", inline: "nearest" });
  }
}
