"use client";
import { useState, type ReactNode } from "react";
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { num } from "@/lib/format";
import { Button, Table } from "../ui";

/** Validated for colour-vision deficiency and 3:1 contrast on white. Assigned by meaning, never by rank. */
const COLORS = { green: "#147a5a", amber: "#d97f00", blue: "#2f6fd6" } as const;
export type Series = { key: string; label: string; color: keyof typeof COLORS };
type Row = Record<string, string | number>;
const day = (v: string) => (/^\d{4}-/.test(v) ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${v}T00:00:00Z`)) : v);
const AXIS = { fontSize: 13, fill: "#4c5a53" };

function Tip({ active, payload, label, series, weekly }: { active?: boolean; payload?: { payload?: Row }[]; label?: string | number; series: Series[]; weekly?: boolean }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-control border border-line bg-paper px-3 py-2 text-sm shadow-md"><p className="mb-1 font-semibold">{weekly ? "Week of " : ""}{day(String(label))}</p>
      {series.map((s) => <p key={s.key} className="flex items-center gap-2"><span className="h-0.5 w-3" style={{ background: COLORS[s.color] }} /><b className="tnum">{num(Number(row[s.key]))}</b><span className="text-soft">{s.label}</span></p>)}
    </div>
  );
}
/** One title, a legend when there are two or more series, and a table view of the same numbers. */
export function Chart({ title, note, data, series, x = "bucket", type, weekly, height = 240, action }: { title: string; note?: ReactNode; data: Row[]; series: Series[]; x?: string; type: "line" | "stacked" | "bars" | "ranked"; weekly?: boolean; height?: number; action?: ReactNode }) {
  const [table, setTable] = useState(false);
  const empty = !data.some((d) => series.some((s) => Number(d[s.key]) > 0));
  const common = { data, margin: { top: 8, right: 8, bottom: 0, left: 0 } };
  const tip = <Tooltip cursor={type === "line" ? { stroke: "#848f89" } : { fill: "#f0f4f1" }} content={(p) => <Tip {...(p as object)} series={series} weekly={weekly} />} isAnimationActive={false} />;
  const xAxis = <XAxis dataKey={x} tickFormatter={day} tick={AXIS} tickLine={false} axisLine={{ stroke: "#d8dfda" }} minTickGap={28} interval={x === "bucket" ? "preserveEnd" : 0} />, yAxis = <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} width={40} />, grid = <CartesianGrid vertical={false} stroke="#e6ebe8" />;
  return (
    <section className="flex min-w-0 flex-col rounded-panel border border-line bg-paper p-5">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2"><div><h2 className="font-semibold">{title}</h2>{note && <p className="text-sm text-soft">{note}</p>}</div><div className="flex items-center gap-1">{action}{!empty && <Button variant="ghost" size="sm" aria-pressed={table} onClick={() => setTable(!table)}>{table ? "Show chart" : "Show table"}</Button>}</div></header>
      {empty ? <p className="grid flex-1 place-items-center py-14 text-center text-soft">Nothing recorded in this period.</p>
        : table ? <div className="-mx-5 max-h-72 overflow-y-auto"><Table caption={title} head={[weekly ? "Week of" : type === "ranked" ? "Name" : "Date", ...series.map((s): [string, "right"] => [s.label, "right"])]}>{data.map((d, i) => <tr key={i}><td>{day(String(d[x]))}</td>{series.map((s) => <td key={s.key} className="tnum text-right">{num(Number(d[s.key]))}</td>)}</tr>)}</Table></div>
        : <>
          {series.length > 1 && <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft">{series.map((s) => <li key={s.key} className="flex items-center gap-2"><span className="size-2.5 rounded-[3px]" style={{ background: COLORS[s.color] }} />{s.label}</li>)}</ul>}
          <div className="overflow-hidden" role="img" aria-label={`${title}. Use "Show table" for the numbers.`} style={{ height: type === "ranked" ? data.length * 40 + 30 : height }}>
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 480, height }}>
              {type === "line" ? <ComposedChart {...common}>{grid}{xAxis}{yAxis}{tip}{series.map((s) => <Area key={`a${s.key}`} dataKey={s.key} type="linear" stroke="none" fill={COLORS[s.color]} fillOpacity={series.length === 1 ? 0.1 : 0} isAnimationActive={false} />)}{series.map((s) => <Line key={s.key} dataKey={s.key} type="linear" stroke={COLORS[s.color]} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={false} />)}</ComposedChart>
                : type === "ranked" ? <BarChart {...common} layout="vertical"><CartesianGrid horizontal={false} stroke="#e6ebe8" /><XAxis type="number" allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} /><YAxis type="category" dataKey={x} tick={AXIS} tickLine={false} axisLine={false} width={120} />{tip}{series.map((s) => <Bar key={s.key} dataKey={s.key} fill={COLORS[s.color]} maxBarSize={18} radius={[0, 4, 4, 0]} isAnimationActive={false} />)}</BarChart>
                : <BarChart {...common} barGap={2}>{grid}{xAxis}{yAxis}{tip}{series.map((s, i) => <Bar key={s.key} dataKey={s.key} stackId={type === "stacked" ? "s" : undefined} fill={COLORS[s.color]} stroke={type === "stacked" ? "#fff" : undefined} strokeWidth={type === "stacked" ? 1 : 0} maxBarSize={24} radius={type !== "stacked" || i === series.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />)}</BarChart>}
            </ResponsiveContainer>
          </div></>}
    </section>
  );
}
