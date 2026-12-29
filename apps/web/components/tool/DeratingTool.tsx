"use client";

// The derating check's own page: a parts list from a BOM file, a saved
// worksheet or typed by hand, screened by DeratingList.

import { useRef, useState } from "react";
import { deratingFromRows, deratingItem } from "@testbench/bench-core/src/derating";
import { findBomHeader, guessBomMapping, parseBomText, type BomMapping } from "@testbench/bench-core/src/bom";
import { BomImport } from "./BomImport";
import { readBomFile, type BomFile } from "./bomFile";
import { DeratingList, actionCls, type DeratingEdits, type DeratingRow } from "./DeratingList";
import { DERATING_TEXT, type DeratingLang } from "./deratingText";

const SAMPLE_AMBIENT = "50";
/** A few lines of the example worksheet: one of each result. */
const SAMPLE = `Reference,Qty,Value,Description,Category,v_rated,v_applied,resistance,p_rated,p_applied,t1,t3
C1,1,100nF,ceramic X7R,cap-ceramic,100,12,,,,,
C2,1,47uF,tantalum,cap-tantalum-solid,16,12,,,,,
R1,4,10k,chip resistor 1/10W,resistor,75,3.3,10000,0.1,,70,155
U1,1,STM32F103,MCU,pem-digital,,,,,,,
C3,1,470uF,aluminium electrolytic,aluminium,,,,,,,
`;

function sample(): DeratingRow[] {
  const rows = parseBomText(SAMPLE);
  const head = findBomHeader(rows);
  return deratingFromRows(rows, head, guessBomMapping(rows[head]!)).items.map((item, i) => ({ key: i + 1, item }));
}

export function DeratingTool({ locale = "en" }: { locale?: DeratingLang }) {
  const t = DERATING_TEXT[locale];
  const [rows, setRows] = useState<DeratingRow[]>(sample);
  const [edits, setEdits] = useState<DeratingEdits>({});
  const [ambient, setAmbient] = useState(SAMPLE_AMBIENT);
  /** The sample's temperature must not be left standing over somebody's own list. */
  const [ownAmbient, setOwnAmbient] = useState(false);
  const [bom, setBom] = useState<BomFile | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [problem, setProblem] = useState("");
  /** A new list starts with every line closed and no filter. */
  const [list, setList] = useState(0);
  const nextKey = useRef(100);
  const input = useRef<HTMLInputElement>(null);

  async function openFile(file: File) {
    setProblem("");
    setNotes([]);
    setBom(null);
    const read = await readBomFile(file);
    if ("problem" in read) return setProblem(t[read.problem]);
    setBom(read);
  }

  function importBom(table: string[][], header: number, map: BomMapping) {
    const read = deratingFromRows(table, header, map);
    setRows(read.items.map((item) => ({ key: nextKey.current++, item })));
    setEdits({});
    if (!ownAmbient) setAmbient("");
    setList((n) => n + 1);
    setNotes([t.imported(read.items.length), ...(read.unknown ? [t.badCategory(read.unknown)] : []), ...(read.cut ? [t.cut] : [])]);
    setBom(null);
  }

  function add() {
    const key = nextKey.current++;
    const item = deratingItem({ ref: `X${key - 99}`, description: "", value: "", mpn: "", package: "", qty: 1 });
    setRows((p) => [{ key, item }, ...p]);
  }

  return (
    <div
      className="space-y-4 rounded-card border border-line-strong bg-surface p-4 sm:p-5"
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
      onDrop={(e) => {
        const file = e.dataTransfer.files[0];
        if (!file) return;
        e.preventDefault();
        void openFile(file);
      }}
    >
      <p className="text-xs text-mute">
        {t.local}{" "}
        <a href="/samples/derating-example.csv" download className="underline underline-offset-4">{t.example}</a>
      </p>
      <input ref={input} type="file" accept=".csv,.tsv,.txt,.bom,.xlsx,.xlsm,.xls" className="hidden" aria-label={t.importBom} data-bom-file
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void openFile(file);
        }} />
      {problem && <p role="alert" className="text-sm text-err">{problem}</p>}
      {notes.map((n) => <p key={n} className="break-words text-sm text-body">{n}</p>)}
      {bom && <BomImport key={bom.name} file={bom} text={t} onImport={importBom} onCancel={() => setBom(null)} />}
      <DeratingList
        key={list}
        lang={locale}
        rows={rows}
        edits={edits}
        setEdits={setEdits}
        ambient={ambient}
        onAmbient={(v) => { setAmbient(v); setOwnAmbient(true); }}
        onRef={(key, ref) => setRows((p) => p.map((r) => (r.key === key ? { key, item: { ...r.item, ref } } : r)))}
        onRemove={(key) => setRows((p) => p.filter((r) => r.key !== key))}
        openKeys={list === 0 ? [2] : undefined}
        actions={
          <>
            <button type="button" className={`${actionCls} border-mute font-medium text-ink`} onClick={() => input.current?.click()}>{t.importBom}</button>
            <button type="button" className={actionCls} onClick={add}>{t.addPart}</button>
          </>
        }
      />
    </div>
  );
}
