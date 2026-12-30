import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn, num } from "@/lib/format";

const VARIANTS = {
  primary: "bg-bottle text-white hover:bg-leaf",
  accent: "bg-mango text-ink hover:bg-[#ffc54d]",
  outline: "border border-field bg-paper text-ink hover:border-ink hover:bg-mist",
  ghost: "text-ink hover:bg-mist",
  danger: "bg-danger text-white hover:bg-[#8f1d17]",
} as const;
const SIZES = { sm: "h-9 px-3 text-sm", md: "h-11 px-4 text-[15px]", lg: "h-13 px-6 text-base" } as const;
export type ButtonStyle = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES };
export const buttonClass = ({ variant = "primary", size = "md" }: ButtonStyle = {}, className?: string) =>
  cn("inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control font-semibold transition-colors disabled:opacity-55", VARIANTS[variant], SIZES[size], className);

export const Button = ({ variant, size, className, type = "button", ...p }: ComponentProps<"button"> & ButtonStyle) => <button type={type} className={buttonClass({ variant, size }, className)} {...p} />;
export const LinkButton = ({ variant, size, className, ...p }: ComponentProps<typeof Link> & ButtonStyle) => <Link className={buttonClass({ variant, size }, className)} {...p} />;

export const inputClass = "block h-11 w-full rounded-control border border-field bg-paper px-3 text-base text-ink placeholder:text-field focus:border-leaf focus:outline-2 focus:outline-offset-0 focus:outline-leaf disabled:bg-mist aria-invalid:border-danger sm:text-[15px]";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn(inputClass, p.type === "color" && "h-11 cursor-pointer p-1", className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select className={cn(inputClass, "pr-8", className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea className={cn(inputClass, "h-auto min-h-24 py-2.5", className)} {...p} />;

export const Panel = ({ title, action, children, className, flush }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) => (
  <section className={cn("min-w-0 rounded-panel border border-line bg-paper", className)}>
    {title && <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3"><h2 className="font-semibold">{title}</h2>{action}</header>}
    <div className={flush ? "" : "p-5"}>{children}</div>
  </section>
);
export const PageHeader = ({ title, description, children, back }: { title: ReactNode; description?: ReactNode; children?: ReactNode; back?: { href: string; label: string } }) => (
  <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0 max-w-2xl">
      {back && <Link href={back.href} className="mb-2 inline-block text-sm font-medium text-leaf underline-offset-4 hover:underline">Back to {back.label}</Link>}
      <h1 className="text-2xl font-bold tracking-tight break-words sm:text-[28px]">{title}</h1>
      {description && <p className="mt-1.5 text-soft">{description}</p>}
    </div>
    {children && <div className="flex flex-wrap gap-2">{children}</div>}
  </header>
);
const TONES = { neutral: "bg-mist text-soft", good: "bg-leaf-tint text-[#0b5a41]", warn: "bg-mango-tint text-mango-ink", bad: "bg-danger-tint text-danger", info: "bg-sky-tint text-sky-ink" } as const;
export type Tone = keyof typeof TONES;
export const Badge = ({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) => <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-medium", TONES[tone])}>{children}</span>;
const STATUS: Record<string, [Tone, string?]> = {
  active: ["good"], trialing: ["info", "Trial"], trial_ended: ["bad", "Trial ended"], past_due: ["warn", "Past due"], cancelled: ["neutral"], suspended: ["bad"], draft: ["neutral"], paused: ["warn"], archived: ["neutral"], inactive: ["neutral"], deactivated: ["neutral"], deleted: ["neutral"],
  available: ["good"], redeemed: ["info"], expired: ["neutral"], scheduled: ["info"], sending: ["info"], queued: ["info"], sent: ["good"], delivered: ["good"], failed: ["bad"], suppressed: ["neutral", "Not sent"], verified: ["good"], voided: ["neutral"], pending: ["info"], skipped: ["neutral"], running: ["info"], succeeded: ["good"], dead: ["bad", "Failed"], new: ["info"], contacted: ["warn"], closed: ["neutral"],
};
export const Status = ({ value }: { value: string }) => <Badge tone={STATUS[value]?.[0]}>{STATUS[value]?.[1] ?? value.charAt(0).toUpperCase() + value.slice(1).replaceAll("_", " ")}</Badge>;

export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-col items-center px-6 py-12 text-center">
    <svg aria-hidden viewBox="0 0 88 24" className="mb-5 h-6 text-line">{[12, 44, 76].map((x) => <circle key={x} cx={x} cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray={x === 76 ? "4 4" : undefined} />)}</svg>
    <p className="font-semibold">{title}</p>
    {children && <p className="mt-1 max-w-md text-soft">{children}</p>}
    {action && <div className="mt-5">{action}</div>}
  </div>
);
/** Scrolls inside itself on narrow screens, so the page never does. */
export const Table = ({ head, children, caption }: { head: (string | [string, "right"])[]; children: ReactNode; caption?: string }) => (
  <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={caption ?? "Table"}>
    <table className="w-full text-left text-[15px]">
      <thead><tr className="border-b border-line text-sm text-soft">{head.map((h, i) => { const [label, right] = Array.isArray(h) ? h : [h]; return <th key={i} scope="col" className={cn("px-5 py-3 font-medium whitespace-nowrap", right && "text-right")}>{label || <span className="sr-only">Actions</span>}</th>; })}</tr></thead>
      <tbody className="divide-y divide-line [&_td]:px-5 [&_td]:py-3 [&_td]:align-middle [&_td:first-child]:min-w-44">{children}</tbody>
    </table>
  </div>
);
export const Pagination = ({ page, size, total, href }: { page: number; size: number; total: number; href: (page: number) => string }) => total <= size ? null : (
  <nav aria-label="Pages" className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm">
    <span className="tnum text-soft">{num((page - 1) * size + 1)} to {num(Math.min(page * size, total))} of {num(total)}</span>
    <span className="flex gap-2">{page > 1 && <LinkButton size="sm" variant="outline" href={href(page - 1)}>Previous</LinkButton>}{page * size < total && <LinkButton size="sm" variant="outline" href={href(page + 1)}>Next</LinkButton>}</span>
  </nav>
);
export const Notice = ({ tone = "info", children, action }: { tone?: Tone; children: ReactNode; action?: ReactNode }) => <div className={cn("flex flex-wrap items-center justify-between gap-3 rounded-panel px-4 py-3 text-[15px]", TONES[tone])}><div className="min-w-0">{children}</div>{action}</div>;
export const TextLink = ({ className, ...p }: ComponentProps<typeof Link>) => <Link className={cn("font-medium text-leaf underline-offset-4 hover:underline", className)} {...p} />;
export const Dl = ({ items }: { items: [ReactNode, ReactNode][] }) => <dl className="grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-[minmax(8rem,auto)_1fr]">{items.map(([k, v], i) => <div key={i} className="contents"><dt className="text-soft">{k}</dt><dd className="min-w-0 break-words max-sm:mb-1.5">{v}</dd></div>)}</dl>;
export const Tabs = ({ items, current }: { items: { href: string; label: string; key: string }[]; current: string }) => (
  <nav aria-label="Sections" className="mb-6 flex gap-6 overflow-x-auto border-b border-line">
    {items.map((i) => <Link key={i.key} href={i.href} aria-current={i.key === current ? "page" : undefined} className={cn("-mb-px border-b-2 border-transparent py-2.5 font-medium whitespace-nowrap text-soft hover:text-ink", i.key === current && "border-bottle text-ink")}>{i.label}</Link>)}
  </nav>
);
