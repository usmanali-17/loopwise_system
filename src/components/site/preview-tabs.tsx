"use client";
import { useState } from "react";
import { SCREENS, type ScreenKey } from "@/content/site";
import { cn } from "@/lib/format";

export function PreviewTabs({ screens }: { screens: Record<ScreenKey, React.ReactNode> }) {
  const [at, setAt] = useState<ScreenKey>("overview"), keys = Object.keys(SCREENS) as ScreenKey[];
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[17rem_1fr]">
      <div role="tablist" aria-label="Product screens" className="flex gap-1 overflow-x-auto lg:flex-col" onKeyDown={(e) => { const d = ["ArrowDown", "ArrowRight"].includes(e.key) ? 1 : ["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 0; if (!d) return; e.preventDefault(); const next = keys[(keys.indexOf(at) + d + keys.length) % keys.length]!; setAt(next); document.getElementById(`tab-${next}`)?.focus(); }}>
        {keys.map((k) => <button key={k} id={`tab-${k}`} type="button" role="tab" aria-selected={k === at} aria-controls="screen-panel" tabIndex={k === at ? 0 : -1} onClick={() => setAt(k)} className={cn("shrink-0 rounded-control px-4 py-3 text-left font-semibold text-soft hover:bg-mist", k === at && "bg-bottle text-white hover:bg-bottle")}>{SCREENS[k][0]}{k === at && <span className="mt-1 hidden text-[15px] font-normal text-white/80 lg:block">{SCREENS[k][1]}</span>}</button>)}
      </div>
      <div id="screen-panel" role="tabpanel" aria-labelledby={`tab-${at}`}>{keys.map((k) => <div key={k} hidden={k !== at}>{screens[k]}</div>)}</div>
    </div>
  );
}
