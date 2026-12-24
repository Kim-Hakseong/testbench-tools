"use client";

import { useRef, useState } from "react";
import type { SiteLocale } from "@/content/i18n";
import { MsaGrrPanel } from "@/components/tool/MsaGrrPanel";
import { AttributePanel, LinearityPanel, StabilityPanel, Type1Panel } from "@/components/tool/MsaStudyPanels";
import { useToolText } from "@/components/tool/useToolText";

const TABS = [
  { id: "grr", name: "Gage R&R", Panel: MsaGrrPanel },
  { id: "type1", name: "Type 1 (Cg, Cgk)", Panel: Type1Panel },
  { id: "linearity", name: "Linearity and bias", Panel: LinearityPanel },
  { id: "stability", name: "Stability", Panel: StabilityPanel },
  { id: "attribute", name: "Pass/fail agreement", Panel: AttributePanel },
] as const;

type TabId = (typeof TABS)[number]["id"];

/** Measurement system analysis: Gage R&R for many tests at once, and the studies around it. */
export function GageRrTool({ routeLang = "en" }: { routeLang?: SiteLocale }) {
  const t = useToolText(routeLang);
  const [tab, setTab] = useState<TabId>("grr");
  /** A panel is made when it is first opened, and keeps its data afterwards. */
  const [seen, setSeen] = useState<TabId[]>(["grr"]);
  const buttons = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const open = (id: TabId) => { setTab(id); setSeen((s) => (s.includes(id) ? s : [...s, id])); };
  const step = (e: React.KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const i = TABS.findIndex((x) => x.id === tab);
    const next = TABS[(i + by + TABS.length) % TABS.length]!.id;
    open(next);
    buttons.current[next]?.focus();
  };
  return (
    <div className="rounded-card border border-line-strong bg-surface p-4 sm:p-5">
      <div role="tablist" aria-label={t("Kind of study")} onKeyDown={step} className="flex flex-wrap gap-1.5 border-b border-line-soft pb-4">
        {TABS.map(({ id, name }) => (
          <button key={id} ref={(b) => { buttons.current[id] = b; }} type="button" role="tab" id={`msa-tab-${id}`} aria-selected={tab === id} aria-controls={`msa-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => open(id)}
            className={`rounded-btn px-3 py-1.5 text-sm transition-colors ${tab === id ? "bg-ink font-medium text-canvas" : "text-body hover:bg-elevated hover:text-ink"}`}>{t(name)}</button>
        ))}
      </div>
      {TABS.map(({ id, Panel }) => seen.includes(id) && (
        <div key={id} role="tabpanel" id={`msa-${id}`} aria-labelledby={`msa-tab-${id}`} hidden={tab !== id} className="pt-4"><Panel routeLang={routeLang} /></div>
      ))}
    </div>
  );
}
