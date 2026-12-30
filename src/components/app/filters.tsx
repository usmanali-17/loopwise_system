"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/lib/format";
import { Button, Input, Select } from "../ui";

export type FilterSelect = { name: string; label: string; all: string; options: { value: string; label: string }[] };
/** Filters live in the URL, so a filtered view can be bookmarked, shared and exported. */
export function Filters({ selects = [], search, range, today }: { selects?: FilterSelect[]; search?: string; range?: { key: string; from: string; to: string }; today?: string }) {
  const router = useRouter(), path = usePathname(), params = useSearchParams(), [pending, start] = useTransition();
  const go = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries({ page: null, ...patch })) if (v) p.set(k, v); else p.delete(k);
    start(() => router.push(`${path}?${p}`, { scroll: false }));
  };
  return (
    <div className={cn("mb-6 flex flex-wrap items-end gap-3 transition-opacity", pending && "opacity-60")} aria-busy={pending}>
      {search && <form role="search" className="flex min-w-0 grow gap-2 sm:max-w-xs" onSubmit={(e) => { e.preventDefault(); go({ q: String(new FormData(e.currentTarget).get("q")).trim() }); }}><Input name="q" type="search" aria-label={search} placeholder={search} defaultValue={params.get("q") ?? ""} /><Button type="submit" variant="outline">Search</Button></form>}
      {range && <>
        <Select aria-label="Period" className="w-auto" value={range.key} onChange={(e) => go(e.target.value === "custom" ? { range: "custom", from: range.from, to: range.to } : { range: e.target.value, from: null, to: null })}><option value="today">Today</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option><option value="custom">Custom dates</option></Select>
        {range.key === "custom" && <form key={`${range.from}${range.to}`} className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); go({ range: "custom", from: String(f.get("from")), to: String(f.get("to")) }); }}><Input aria-label="From" name="from" type="date" defaultValue={range.from} max={today} className="w-auto" /><span className="text-soft">to</span><Input aria-label="To" name="to" type="date" defaultValue={range.to} max={today} className="w-auto" /><Button type="submit" variant="outline">Apply</Button></form>}</>}
      {selects.filter((s) => s.options.length > 0).map((s) => <Select key={s.name} aria-label={s.label} className="w-auto max-w-full" value={params.get(s.name) ?? ""} onChange={(e) => go({ [s.name]: e.target.value })}><option value="">{s.all}</option>{s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>)}
    </div>
  );
}
