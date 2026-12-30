import type { CardDesign } from "@/lib/domain";
import { cn } from "@/lib/format";
import { ICON_PATHS, stampRows } from "@/lib/stamps";

export const logoUrl = (key: string | null | undefined) => (key ? `/api/files/${key}` : null);
export type CardProps = { design: CardDesign; business: string; stamps: number; required: number; reward: string; member?: string; ready?: string | null; animateLast?: boolean; className?: string };

export function Stamp({ design, filled, animate }: { design: Pick<CardDesign, "icon" | "accent" | "background" | "foreground">; filled: boolean; animate?: boolean }) {
  return filled ? (
    <span className={cn("grid aspect-square w-full place-items-center rounded-full", animate && "animate-stamp")} style={{ background: design.accent }}>
      <svg viewBox="0 0 24 24" aria-hidden className="w-[56%]"><path d={ICON_PATHS[design.icon]} fill={design.background} fillRule="evenodd" /></svg>
    </span>
  ) : <span className="block aspect-square w-full rounded-full border-2 opacity-45" style={{ borderColor: design.foreground }} />;
}
/** The one card component: used by the customer's web card, the designer's preview and the marketing site. */
export function LoyaltyCard({ design: d, business, stamps, required, reward, member, ready, animateLast, className }: CardProps) {
  const rows = stampRows(required, required > 18 ? 10 : 6), logo = logoUrl(d.logoKey), widest = Math.max(...rows);
  const starts = rows.map((_, i) => rows.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <article className={cn("@container overflow-hidden rounded-2xl", className)} style={{ background: d.background, color: d.foreground }} aria-label={`${business} loyalty card: ${stamps} of ${required} stamps`}>
      <div className="p-[6cqw]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- small, already-optimised PNG */}
            {logo && <img src={logo} alt="" className="size-11 shrink-0 rounded-md object-contain" />}
            <div className="min-w-0"><p className="truncate text-[max(1.05rem,5cqw)] leading-tight font-bold">{d.title || business}</p><p className="truncate text-sm opacity-80">{business}</p></div>
          </div>
          <p className="tnum shrink-0 text-right text-[max(1.35rem,7cqw)] leading-none font-bold">{stamps}<span className="opacity-60">/{required}</span></p>
        </div>
        {d.description && <p className="mt-3 text-sm opacity-85">{d.description}</p>}
        <div className="my-[6cqw] flex flex-col items-center gap-[2.5cqw]" aria-hidden>
          {rows.map((n, r) => <div key={r} className="flex w-full justify-center gap-[2.5cqw]">{Array.from({ length: n }, (_, i) => { const at = starts[r]! + i; return <div key={i} style={{ width: `${Math.min(17, 92 / widest - 2)}cqw` }}><Stamp design={d} filled={at < stamps} animate={animateLast && at === stamps - 1} /></div>; })}</div>)}
        </div>
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0"><p className="text-sm font-medium" style={{ color: d.accent }}>{ready ? "Reward ready" : "Reward"}</p><p className="font-semibold break-words">{ready ?? reward}</p></div>
          {member && <div className="min-w-0 text-right"><p className="text-sm font-medium" style={{ color: d.accent }}>Member</p><p className="truncate font-semibold">{member}</p></div>}
        </div>
        {d.fields.length > 0 && <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2">{d.fields.map((f, i) => <div key={i}><dt className="text-sm font-medium" style={{ color: d.accent }}>{f.label}</dt><dd className="text-sm font-semibold">{f.value}</dd></div>)}</dl>}
      </div>
    </article>
  );
}
