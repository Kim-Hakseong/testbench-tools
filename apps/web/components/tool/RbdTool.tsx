"use client";

import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
// Imported by path: no other tool page needs this calculation.
import {
  analyseRbd, describeTrace, formatG6, formatProbability, rbdNumber,
  type RbdDataKind, type RbdDraftBlock, type RbdDraftGroup, type RbdDraftIssue, type RbdDraftNode,
} from "@testbench/bench-core/src/rbd";
import { CopyButton } from "@/components/CopyButton";
import { ResultCard } from "@/components/tool/ResultCard";
import { buttonCls, fieldCls } from "@/components/tool/filekit";
import { RbdDiagram } from "./RbdDiagram";
import { RBD_TEXT, type RbdLang, type RbdWords } from "./rbdText";

const MAX_NODES = 1000;
const FILE_LIMIT = 20 * 1024 * 1024;
const SHOWN_ISSUES = 8;
const HOURS_PER_YEAR = 8760;
const DATA_KINDS: RbdDataKind[] = ["mtbf", "rate", "fpmh", "fit", "r"];
const GROUP_KINDS: RbdDraftGroup["kind"][] = ["series", "parallel", "koon"];

/** Redundant power supplies, a 2-of-3 controller and a backplane, in series. */
function example(t: RbdWords, ko: boolean): RbdDraftGroup {
  const block = (id: number, name: string, value: string, mttr: string): RbdDraftBlock => ({ id, kind: "block", name, data: "mtbf", value, mttr });
  return {
    id: 1, kind: "series", name: t.system, k: "1",
    items: [
      { id: 2, kind: "parallel", name: ko ? "전원 이중화" : "Power supplies", k: "1", items: [block(3, "PSU A", "100000", "8"), block(4, "PSU B", "100000", "8")] },
      { id: 5, kind: "koon", name: ko ? "제어기" : "Controllers", k: "2", items: [block(6, "CPU 1", "50000", "4"), block(7, "CPU 2", "50000", "4"), block(8, "CPU 3", "50000", "4")] },
      block(9, ko ? "백플레인" : "Backplane", "1000000", "24"),
    ],
  };
}

const countNodes = (n: RbdDraftNode): number => 1 + (n.kind === "block" ? 0 : n.items.reduce((sum, c) => sum + countNodes(c), 0));
const lastId = (n: RbdDraftNode): number => (n.kind === "block" ? n.id : Math.max(n.id, ...n.items.map(lastId)));

/** Replaces one node; every part that does not change stays the same object, so that it is not drawn again. */
function edit(node: RbdDraftNode, id: number, change: (n: RbdDraftNode) => RbdDraftNode): RbdDraftNode {
  if (node.id === id) return change(node);
  if (node.kind === "block") return node;
  let changed = false;
  const items = node.items.map((c) => {
    const next = edit(c, id, change);
    changed ||= next !== c;
    return next;
  });
  return changed ? { ...node, items } : node;
}

function editList(node: RbdDraftNode, child: number, change: (items: RbdDraftNode[], at: number) => RbdDraftNode[]): RbdDraftNode {
  if (node.kind === "block") return node;
  const at = node.items.findIndex((c) => c.id === child);
  if (at >= 0) return { ...node, items: change(node.items, at) };
  let changed = false;
  const items = node.items.map((c) => {
    const next = editList(c, child, change);
    changed ||= next !== c;
    return next;
  });
  return changed ? { ...node, items } : node;
}

interface Actions {
  set: (id: number, patch: Partial<RbdDraftBlock> | Partial<RbdDraftGroup>) => void;
  add: (group: number, kind: "block" | "group") => void;
  move: (id: number, by: -1 | 1) => void;
  copy: (id: number) => void;
  wrap: (id: number) => void;
  remove: (id: number, parent: number) => void;
}

const smallLabel = "block font-mono text-[11px] text-mute";
const field = `${fieldCls} mt-0.5 w-full`;
const smallButton = `${buttonCls} !px-2 !py-1 text-xs`;

function NodeButtons({ node, parent, index, count, t, actions }: NodeProps) {
  if (parent === null) return null;
  return (
    <div className="flex flex-wrap gap-1">
      <button type="button" className={smallButton} disabled={index === 0} aria-label={`${t.up}: ${node.name}`} title={t.up} data-rbd-up={node.id} onClick={() => actions.move(node.id, -1)}>↑</button>
      <button type="button" className={smallButton} disabled={index === count - 1} aria-label={`${t.down}: ${node.name}`} title={t.down} data-rbd-down={node.id} onClick={() => actions.move(node.id, 1)}>↓</button>
      <button type="button" className={smallButton} aria-label={`${t.copy}: ${node.name}`} onClick={() => actions.copy(node.id)}>{t.copy}</button>
      <button type="button" className={smallButton} aria-label={`${t.wrap}: ${node.name}`} onClick={() => actions.wrap(node.id)}>{t.wrap}</button>
      <button type="button" className={smallButton} aria-label={`${t.remove}: ${node.name}`} onClick={() => actions.remove(node.id, parent)}>{t.remove}</button>
    </div>
  );
}

interface NodeProps {
  node: RbdDraftNode;
  parent: number | null;
  index: number;
  count: number;
  t: RbdWords;
  actions: Actions;
}

const NodeEditor = memo(function NodeEditor(props: NodeProps) {
  const { node, t, actions } = props;
  const name = (
    <label className={`${smallLabel} min-w-0`}>
      {t.name}
      <input value={node.name} data-rbd-name={node.id} onChange={(e) => actions.set(node.id, { name: e.target.value })} className={field} />
    </label>
  );

  if (node.kind === "block") {
    return (
      <div className="rounded-btn border border-line-soft bg-elevated p-2" data-rbd-block={node.id}>
        <div className="grid grid-cols-2 items-end gap-2 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.8fr)]">
          <div className="col-span-2 min-w-0 md:col-span-1">{name}</div>
          <label className={`${smallLabel} min-w-0`}>
            {t.data}
            <select value={node.data} onChange={(e) => actions.set(node.id, { data: e.target.value as RbdDataKind, note: undefined })} className={field}>
              {DATA_KINDS.map((d) => <option key={d} value={d}>{t.kindsData[d]}</option>)}
            </select>
          </label>
          <label className={`${smallLabel} min-w-0`}>
            {t.value}
            <input inputMode="decimal" value={node.value} data-rbd-value={node.id} onChange={(e) => actions.set(node.id, { value: e.target.value, note: undefined })} className={field} />
          </label>
          <label className={`${smallLabel} min-w-0`}>
            {t.mttr}
            <input inputMode="decimal" value={node.data === "r" ? "" : node.mttr} disabled={node.data === "r"} data-rbd-mttr={node.id} onChange={(e) => actions.set(node.id, { mttr: e.target.value })} className={`${field} disabled:opacity-40`} />
          </label>
          <div className="col-span-2 min-w-0 self-end md:col-span-4"><NodeButtons {...props} /></div>
        </div>
        {node.note && <p className="mt-1 break-words text-xs text-mute">{node.note}</p>}
      </div>
    );
  }

  return (
    <div data-rbd-group={node.id}>
      <div className="grid grid-cols-2 items-end gap-2 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.7fr)_minmax(0,1.4fr)]">
        <div className="col-span-2 min-w-0 md:col-span-1">{name}</div>
        <label className={`${smallLabel} min-w-0 ${node.kind === "koon" ? "" : "col-span-2 md:col-span-1"}`}>
          {t.groupType}
          <select value={node.kind} data-rbd-kind={node.id} onChange={(e) => {
            const kind = e.target.value as RbdDraftGroup["kind"];
            actions.set(node.id, kind === "koon" && node.kind !== "koon" ? { kind, k: String(Math.max(1, node.items.length - 1)) } : { kind });
          }} className={field}>
            {GROUP_KINDS.map((k) => <option key={k} value={k}>{t.kinds[k]}</option>)}
          </select>
        </label>
        {node.kind === "koon" && (
          <label className={`${smallLabel} min-w-0`}>
            {t.k}
            <span className="mt-0.5 flex items-center gap-2">
              <input inputMode="numeric" value={node.k} data-rbd-k={node.id} onChange={(e) => actions.set(node.id, { k: e.target.value })} className={`${fieldCls} w-16`} />
              <span className="whitespace-nowrap text-sm text-body">{t.ofN(node.items.length)}</span>
            </span>
          </label>
        )}
      </div>
      <div className="mt-1.5"><NodeButtons {...props} /></div>
      <ul className="mt-2 space-y-2 border-l border-line-strong pl-2 sm:pl-3">
        {node.items.map((child, i) => (
          <li key={child.id} className="min-w-0"><NodeEditor node={child} parent={node.id} index={i} count={node.items.length} t={t} actions={actions} /></li>
        ))}
        <li className="flex flex-wrap gap-2">
          <button type="button" className={smallButton} data-rbd-add={node.id} aria-label={`${t.addBlock}: ${node.name}`} onClick={() => actions.add(node.id, "block")}>{t.addBlock}</button>
          <button type="button" className={smallButton} aria-label={`${t.addGroup}: ${node.name}`} onClick={() => actions.add(node.id, "group")}>{t.addGroup}</button>
        </li>
      </ul>
    </div>
  );
});

/** Hours with thousands separators; very large and very small ones in G6. */
const hours = (v: number) => (v >= 1000 && v < 1e15 ? Math.round(v).toLocaleString("en-US") : formatG6(v));

function downtime(q: number, t: RbdWords): string {
  const h = q * HOURS_PER_YEAR;
  const [v, unit] = h >= 1 || h === 0 ? [h, t.perYear.h] : h * 60 >= 1 ? [h * 60, t.perYear.min] : [h * 3600, t.perYear.s];
  return `${Number(v.toPrecision(4))} ${unit}`;
}

export function RbdTool({ locale = "en" }: { locale?: RbdLang }) {
  const t = RBD_TEXT[locale];
  const ko = locale === "ko";
  const [tree, setTree] = useState<RbdDraftNode>(() => example(t, ko));
  const [time, setTime] = useState("8760");
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [steps, setSteps] = useState(false);
  const nextId = useRef(10);
  const focus = useRef("");
  const root = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const current = useRef(tree);
  current.current = tree;

  // Keyboard users stay where they were after the list has changed.
  useEffect(() => {
    if (!focus.current) return;
    const targets = focus.current.split("|").map((s) => root.current?.querySelector<HTMLInputElement | HTMLButtonElement>(s));
    focus.current = "";
    targets.find((el) => el && !el.disabled)?.focus();
  }, [tree]);

  const actions = useMemo<Actions>(() => {
    const block = (): RbdDraftBlock => {
      const id = nextId.current++;
      return { id, kind: "block", name: t.blockName(id), data: "mtbf", value: "", mttr: "" };
    };
    const full = (more: number) => {
      const is = countNodes(current.current) + more > MAX_NODES;
      setProblem(is ? t.tooMany : "");
      return is;
    };
    const renumber = (n: RbdDraftNode): RbdDraftNode => {
      const id = nextId.current++;
      return n.kind === "block" ? { ...n, id } : { ...n, id, items: n.items.map(renumber) };
    };
    return {
      set: (id, patch) => setTree((was) => edit(was, id, (n) => ({ ...n, ...patch }) as RbdDraftNode)),
      add: (group, kind) => {
        if (full(kind === "block" ? 1 : 3)) return;
        let child: RbdDraftNode;
        if (kind === "block") child = block();
        else {
          const id = nextId.current++;
          child = { id, kind: "parallel", name: t.groupName(id), k: "1", items: [block(), block()] };
        }
        focus.current = `[data-rbd-name="${child.id}"]`;
        setTree((was) => edit(was, group, (n) => (n.kind === "block" ? n : { ...n, items: [...n.items, child] })));
      },
      move: (id, by) => {
        focus.current = by < 0 ? `[data-rbd-up="${id}"]|[data-rbd-down="${id}"]` : `[data-rbd-down="${id}"]|[data-rbd-up="${id}"]`;
        setTree((was) => editList(was, id, (items, at) => {
          const to = at + by;
          if (to < 0 || to >= items.length) return items;
          const next = [...items];
          [next[at], next[to]] = [next[to]!, next[at]!];
          return next;
        }));
      },
      copy: (id) => {
        const find = (n: RbdDraftNode): RbdDraftNode | undefined => (n.id === id ? n : n.kind === "block" ? undefined : n.items.map(find).find(Boolean));
        const source = find(current.current);
        if (!source || full(countNodes(source))) return;
        const twin = { ...renumber(source), name: t.copyName(source.name) };
        focus.current = `[data-rbd-name="${twin.id}"]`;
        setTree((was) => editList(was, id, (items, at) => [...items.slice(0, at + 1), twin, ...items.slice(at + 1)]));
      },
      wrap: (id) => {
        if (full(1)) return;
        const group = nextId.current++;
        focus.current = `[data-rbd-name="${group}"]`;
        setTree((was) => edit(was, id, (n) => ({ id: group, kind: "parallel", name: t.groupName(group), k: "1", items: [n] })));
      },
      remove: (id, parent) => {
        setProblem("");
        focus.current = `[data-rbd-add="${parent}"]`;
        setTree((was) => editList(was, id, (items, at) => items.filter((_, i) => i !== at)));
      },
    };
  }, [t]);

  function replace(next: RbdDraftNode) {
    nextId.current = lastId(next) + 1;
    setTree(next);
    setNotice("");
    setProblem("");
  }

  async function openProject(chosen: File) {
    setProblem("");
    setNotice("");
    if (chosen.size > FILE_LIMIT) return setProblem(t.tooLarge);
    const text = await chosen.text();
    const { boardFromMtbfProject, RbdBoardError } = await import("@testbench/bench-core/src/rbdmtbf");
    let board;
    try {
      board = boardFromMtbfProject(text);
    } catch (e) {
      return setProblem(t.boardProblem[e instanceof RbdBoardError ? e.problem : "not-project"]);
    }
    if (countNodes(current.current) + 1 > MAX_NODES) return setProblem(t.tooMany);
    const block: RbdDraftBlock = {
      id: nextId.current++, kind: "block", name: board.title || chosen.name.replace(/\.json$/i, ""),
      data: "fpmh", value: String(board.fpmh), mttr: "", note: t.boardNote(board.environment, board.leftOut),
    };
    setTree((was) => (was.kind === "block" ? was : { ...was, items: [...was.items, block] }));
    setNotice(`${t.imported(block.name, formatG6(board.fpmh))}${board.leftOut ? ` ${t.importedLeftOut(board.leftOut)}` : ""}`);
  }

  const typed = useDeferredValue(tree);
  const at = rbdNumber(time);
  const result = useMemo(() => analyseRbd(typed, at), [typed, at]);
  const { reliability, mtbf, availability, values, issues } = result;
  const bad = useMemo(() => new Set(issues.filter((i) => i.scope === "all").map((i) => i.id)), [issues]);
  const hasFixed = useMemo(() => {
    const find = (n: RbdDraftNode): boolean => (n.kind === "block" ? n.data === "r" : n.items.some(find));
    return find(typed);
  }, [typed]);

  const blocking = issues.filter((i) => i.scope === "all");
  const forAvailability = issues.filter((i) => i.scope === "availability");

  const issueList = (head: string, list: RbdDraftIssue[], tone: string) => (
    <div className={`rounded-btn border px-3 py-2 text-sm ${tone}`}>
      <p>{head}</p>
      <ul className="mt-1 space-y-0.5 text-xs">
        {list.slice(0, SHOWN_ISSUES).map((i) => (
          <li key={`${i.id}-${i.code}`} className="break-words">
            <button type="button" className="text-left underline underline-offset-4" onClick={() => {
              const el = root.current?.querySelector<HTMLInputElement>(
                i.code === "bad-mttr" || i.code === "no-mttr" ? `[data-rbd-mttr="${i.id}"]`
                  : i.code === "bad-k" || i.code === "k-range" ? `[data-rbd-k="${i.id}"]`
                  : i.code === "empty-group" ? `[data-rbd-add="${i.id}"]` : `[data-rbd-value="${i.id}"]`);
              el?.focus();
            }}>{i.path}</button>
            : {t.codes[i.code](i.k, i.n)}
          </li>
        ))}
        {list.length > SHOWN_ISSUES && <li>{t.moreIssues(list.length - SHOWN_ISSUES)}</li>}
      </ul>
    </div>
  );

  const stepsText = !steps ? "" : [
    reliability ? describeTrace(reliability) : "",
    mtbf ? describeTrace({ ...mtbf, inputs: [] }) : "",
    availability ? describeTrace(availability) : "",
  ].filter(Boolean).join("\n\n");

  return (
    <div ref={root} className="space-y-5 rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 font-mono text-xs text-mute">
          {t.at}
          <input id="rbd-time" inputMode="decimal" value={time} onChange={(e) => setTime(e.target.value)} className={`${fieldCls} mt-1 block w-40`} />
        </label>
        <button type="button" className={buttonCls} onClick={() => { replace(example(t, ko)); setTime("8760"); }}>{t.example}</button>
        <button type="button" className={buttonCls} onClick={() => replace({ id: 1, kind: "series", name: t.system, k: "1", items: [{ id: 2, kind: "block", name: t.blockName(2), data: "mtbf", value: "", mttr: "" }] })}>{t.clear}</button>
        <button type="button" className={`${buttonCls} max-w-full`} onClick={() => file.current?.click()}>{t.importBoard}</button>
        <input ref={file} type="file" accept=".json,application/json" className="hidden" aria-label={t.importBoard} data-rbd-file
          onChange={(e) => { const chosen = e.target.files?.[0]; e.target.value = ""; if (chosen) void openProject(chosen); }} />
      </div>
      <p className="!mt-2 text-xs text-ok">{t.local}</p>
      {notice && <p role="status" className="break-words text-sm text-body">{notice}</p>}
      {problem && <p role="alert" className="text-sm text-err">{problem}</p>}

      <div aria-live="polite" className="space-y-2" data-rbd-results>
        {blocking.length > 0 && issueList(t.issuesAll, blocking, "border-err/40 text-err")}
        {blocking.length === 0 && forAvailability.length > 0 && issueList(t.issuesAvailability, forAvailability, "border-line-strong text-body")}
        {!reliability && blocking.length === 0 && <p className="text-sm text-err">{t.badTime}</p>}
        {/* The labels are set in capitals, which would turn R(t) and λ around. */}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 [&_.uppercase]:normal-case">
          <ResultCard size="lg" label={reliability ? t.reliability(formatG6(at)) : t.reliabilityNone}
            value={reliability ? formatProbability(reliability.value, reliability.complement) : "—"} />
          <ResultCard size="lg" label={t.availability} value={availability ? formatProbability(availability.value, availability.complement) : "—"} />
          <ResultCard label={t.mtbf} value={!mtbf ? "—" : mtbf.value === Infinity ? t.never : Number.isNaN(mtbf.value) ? t.notCalculated : hours(mtbf.value)} />
          <ResultCard label={t.downtime} value={availability ? downtime(availability.complement, t) : "—"} />
        </div>
        {(reliability || availability) && (
          <p className="font-mono text-xs text-mute">
            {[reliability && t.unreliability(formatG6(reliability.complement)), availability && t.unavailability(formatG6(availability.complement))].filter(Boolean).join(" · ")}
          </p>
        )}
        <p className="text-xs text-mute">{t.mtbfNote}{hasFixed ? ` ${t.fixedNote}` : ""}</p>
        <p className="text-xs text-mute">{t.availabilityNote}</p>
      </div>

      <section>
        <h3 className="mb-2 text-sm font-medium text-ink">{t.diagramHead}</h3>
        <RbdDiagram root={typed} values={values} bad={bad} label={t.diagramLabel} empty={t.emptyGroup} />
      </section>

      <section>
        <h3 className="mb-2 text-sm font-medium text-ink">{t.editorHead}</h3>
        <NodeEditor node={tree} parent={null} index={0} count={1} t={t} actions={actions} />
      </section>

      <details onToggle={(e) => setSteps((e.target as HTMLDetailsElement).open)}>
        <summary className="cursor-pointer text-sm text-body">{t.stepsHead}</summary>
        {stepsText && (
          <div className="mt-2">
            <div className="flex justify-end"><CopyButton text={stepsText} /></div>
            <pre className="mt-1 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-btn border border-line-soft bg-well p-3 font-mono text-xs leading-relaxed text-body" data-rbd-steps>{stepsText}</pre>
          </div>
        )}
      </details>
    </div>
  );
}
