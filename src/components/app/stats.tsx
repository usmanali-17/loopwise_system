import Link from "next/link";
import { cn, num } from "@/lib/format";

export type StatItem = { label: string; value: string; hint?: string; now?: number; before?: number; href?: string };
function Delta({ now, before }: { now: number; before: number }) {
  if (!before) return null;
  const d = (now - before) / before;
  return <span className={cn("text-sm font-medium", d > 0 ? "text-[#0b5a41]" : d < 0 ? "text-danger" : "text-soft")}>{d > 0 ? "+" : ""}{num(Math.round(d * 100))}% <span className="font-normal text-soft">on the period before</span></span>;
}
export const Stats = ({ items, className }: { items: StatItem[]; className?: string }) => (
  <dl className={cn("grid grid-cols-2 overflow-hidden rounded-panel border border-line bg-line gap-px lg:grid-cols-4", className)}>
    {items.map((s) => (
      <div key={s.label} className="relative bg-paper p-4 sm:p-5">
        <dt className="text-[15px] text-soft">{s.href ? <Link href={s.href} className="after:absolute after:inset-0 hover:text-ink">{s.label}</Link> : s.label}</dt>
        <dd className="mt-1 text-[26px] leading-tight font-bold tracking-tight">{s.value}</dd>
        <dd className="mt-1 min-h-5 text-sm text-soft">{s.now !== undefined && s.before ? <Delta now={s.now} before={s.before} /> : s.hint}</dd>
      </div>))}
  </dl>
);
