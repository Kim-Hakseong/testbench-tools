"use client";

// The derating check of the MTBF calculator's list, so that a BOM is not read
// twice. The list is the calculator's; what is typed here stays here.

import { useMemo, useRef, useState } from "react";
import { deratingItem, type DeratingItem } from "@testbench/bench-core/src/derating";
import { DeratingList, type DeratingEdits } from "./DeratingList";
import type { DeratingLang } from "./deratingText";

export interface ListedPart {
  key: number;
  line: { ref: string; qty: string; mpn: string; description: string; value: string; package: string; type: string; method: string; why: string };
}

export default function DeratingOfList({ locale, parts }: { locale: DeratingLang; parts: ListedPart[] }) {
  const [edits, setEdits] = useState<DeratingEdits>({});
  const [ambient, setAmbient] = useState("");
  const made = useRef(new WeakMap<ListedPart["line"], DeratingItem>());

  const rows = useMemo(
    () =>
      parts.map(({ key, line }) => {
        let item = made.current.get(line);
        if (!item) {
          const notFitted = line.method === "excluded" && (line.why === "dnp" || line.why === "qty-zero");
          item = deratingItem({ ref: line.ref, description: line.description, value: line.value, mpn: line.mpn, package: line.package, qty: Number(line.qty) || 0 }, line.type, notFitted);
          made.current.set(line, item);
        }
        return { key, item };
      }),
    [parts],
  );

  return <DeratingList lang={locale} rows={rows} edits={edits} setEdits={setEdits} ambient={ambient} onAmbient={setAmbient} />;
}
