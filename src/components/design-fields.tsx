"use client";
import type { CardDesign } from "@/lib/domain";
import { STAMP_ICONS } from "@/lib/domain";
import { cn } from "@/lib/format";
import { ICON_PATHS } from "@/lib/stamps";
import { Input } from "./ui";
import { Field } from "./ui/form";

const PRESETS: [string, string, string, string][] = [["Bottle", "#0E3B2E", "#FFFFFF", "#FFB51F"], ["Mango", "#FFB51F", "#0C1613", "#0E3B2E"], ["Ink", "#14171C", "#FFFFFF", "#8FD6C1"], ["Brick", "#7E2A1E", "#FFFFFF", "#FFD9A0"], ["Sky", "#12356B", "#FFFFFF", "#9FD0FF"], ["Milk", "#F4F6F4", "#0C1613", "#B3261E"]];
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number]; return (x + 0.05) / (y + 0.05); };

export function DesignFields({ design, onChange }: { design: CardDesign; onChange: (d: CardDesign) => void }) {
  const set = (patch: Partial<CardDesign>) => onChange({ ...design, ...patch });
  const weak = contrast(design.background, design.foreground) < 4.5 ? "text" : contrast(design.background, design.accent) < 3 ? "stamps" : null;
  return (
    <>
      <fieldset><legend className="mb-2 text-[15px] font-medium">Start from a colour set</legend>
        <div className="flex flex-wrap gap-2">{PRESETS.map(([label, background, foreground, accent]) => (
          <button key={label} type="button" onClick={() => set({ background, foreground, accent })} aria-pressed={design.background.toUpperCase() === background && design.accent.toUpperCase() === accent} className="flex items-center gap-2 rounded-full border border-line py-1 pr-3 pl-1 text-sm hover:border-ink aria-pressed:border-ink">
            <span className="grid size-6 place-items-center rounded-full border border-line" style={{ background }}><span className="size-2.5 rounded-full" style={{ background: accent }} /></span>{label}
          </button>))}</div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Background"><Input name="background" type="color" value={design.background} onChange={(e) => set({ background: e.target.value })} /></Field>
        <Field label="Text"><Input name="foreground" type="color" value={design.foreground} onChange={(e) => set({ foreground: e.target.value })} /></Field>
        <Field label="Stamps"><Input name="accent" type="color" value={design.accent} onChange={(e) => set({ accent: e.target.value })} /></Field>
      </div>
      {weak && <p role="status" className="rounded-control bg-mango-tint px-3.5 py-2.5 text-[15px] text-mango-ink">The {weak} may be hard to see on this background. Choose colours that differ more.</p>}
      <fieldset><legend className="mb-2 text-[15px] font-medium">Stamp shape</legend>
        <div className="flex flex-wrap gap-2">{STAMP_ICONS.map((icon) => (
          <button key={icon} type="button" aria-label={icon} aria-pressed={design.icon === icon} onClick={() => set({ icon })} className={cn("grid size-11 place-items-center rounded-control border border-line text-soft hover:border-ink", design.icon === icon && "border-ink bg-bottle text-white")}>
            <svg viewBox="0 0 24 24" className="size-6" aria-hidden><path d={ICON_PATHS[icon]} fill="currentColor" fillRule="evenodd" /></svg>
          </button>))}</div>
      </fieldset>
    </>
  );
}
