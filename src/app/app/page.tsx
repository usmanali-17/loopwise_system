import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { dismissChecklist } from "@/app/actions/merchant";
import { Chart } from "@/components/app/charts";
import { Filters } from "@/components/app/filters";
import { Stats } from "@/components/app/stats";
import { Empty, LinkButton, PageHeader, Panel, Status, Table, TextLink } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { describeActivity } from "@/lib/activity";
import { fmtDate, fmtDateTime, num, pct, plural } from "@/lib/format";
import { requirePage } from "@/server/access";
import { headline, localToday, overviewLists, parseRange, programPerformance, series } from "@/server/services/analytics";
import { getChecklist } from "@/server/services/businesses";
import { listCampaigns } from "@/server/services/campaigns";

export const metadata = { title: "Overview" };
export default async function Overview({ searchParams }: PageProps<"/app">) {
  const ctx = await requirePage("overview.view"), tz = ctx.business.timezone;
  const r = parseRange((await searchParams) as Record<string, string>, tz, ctx.business.dashboardConfig.defaultRange);
  const [h, s, programs, lists, checklist, campaigns] = await Promise.all([headline(ctx, r), series(ctx, r), programPerformance(ctx, r), overviewLists(ctx), ctx.permissions.has("settings.manage") && !ctx.business.dashboardConfig.checklistDismissed ? getChecklist(ctx) : [], ctx.permissions.has("campaigns.view") ? listCampaigns(ctx) : []]);
  const left = checklist.filter((c) => !c.done).length, weekly = s.unit === "week", ran = campaigns.filter((c) => c.campaign.startedAt).slice(0, 4), set = ctx.business.segmentSettings;
  const person = (c: { id: string; name: string; visitCount: number; lastVisitAt: Date | null }) => <li key={c.id} className="flex items-center justify-between gap-4 px-5 py-3"><div className="min-w-0"><TextLink href={`/app/customers/${c.id}`} className="block truncate">{c.name}</TextLink><p className="text-sm text-soft">Last visit {fmtDate(c.lastVisitAt, tz)}</p></div><span className="tnum shrink-0 text-soft">{plural(c.visitCount, "visit")}</span></li>;
  return (
    <>
      <PageHeader title="Overview" description={r.days === 1 ? fmtDate(`${r.from}T12:00:00Z`, "UTC") : `${fmtDate(`${r.from}T12:00:00Z`, "UTC")} to ${fmtDate(`${r.to}T12:00:00Z`, "UTC")}`} />
      {checklist.length > 0 && left > 0 && <Panel className="mb-6" title={`Get started: ${checklist.length - left} of ${checklist.length} done`} action={<ActionButton variant="ghost" action={dismissChecklist} input={{ dismissed: true }}>Hide this</ActionButton>}><ol className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">{checklist.map((c) => <li key={c.label} className="flex gap-3">{c.done ? <CircleCheck aria-label="Done" className="mt-0.5 size-5 shrink-0 text-leaf" /> : <span aria-hidden className="mt-0.5 size-5 shrink-0 rounded-full border-2 border-dashed border-field" />}<div>{c.done ? <p className="text-soft line-through">{c.label}</p> : <TextLink href={c.href}>{c.label}</TextLink>}{!c.done && <p className="text-sm text-soft">{c.hint}</p>}</div></li>)}</ol></Panel>}
      {h.totalCustomers === 0 ? <Panel><Empty title="No customers yet" action={ctx.permissions.has("programs.view") && <LinkButton href="/app/programs">Get your QR code</LinkButton>}>Your numbers appear here as soon as someone scans your enrollment QR code.</Empty></Panel> : <>
        <Filters range={r} today={localToday(tz)} />
        <Stats items={[
          { label: "Verified visits", value: num(h.visits), now: h.visits, before: h.prevVisits, hint: "No visits in the period before" }, { label: "New customers", value: num(h.newCustomers), now: h.newCustomers, before: h.prevNewCustomers, hint: `${num(h.totalCustomers)} enrolled in total` },
          { label: "Returning customers", value: num(h.returning), hint: `of ${num(h.visitors)} who visited` }, { label: "Repeat visit rate", value: pct(h.repeatRate), hint: "Visitors who had been before" },
          { label: "Customer retention", value: pct(h.retention), hint: "Visited in the last period and this one" }, { label: "Visits per customer", value: h.averageVisits?.toFixed(1) ?? "–", hint: "Among those who visited" }, { label: "Rewards earned", value: num(h.rewardsEarned), hint: `${num(h.stamps)} stamps given` }, { label: "Rewards redeemed", value: num(h.rewardsRedeemed), hint: `${pct(h.redemptionRate)} of all earned so far` },
          { label: "Enrolled customers", value: num(h.totalCustomers), hint: "All time" }, { label: "Active members", value: num(h.activeMembers), hint: `Visited in the last ${set.activeDays} days` }, { label: "Inactive customers", value: num(h.inactiveCustomers), hint: `No visit for ${set.inactiveDays} days`, href: ctx.permissions.has("customers.view") ? "/app/customers?segment=inactive" : undefined }, { label: "First-time visitors", value: num(h.firstTimers), hint: "First ever visit in this period" },
        ]} />
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Chart title="Visits" note="First visits and return visits" type="stacked" weekly={weekly} data={s.points} series={[{ key: "returning", label: "Return visits", color: "green" }, { key: "first", label: "First visits", color: "amber" }]} />
          <Chart title="Customer growth" note="Total enrolled" type="line" weekly={weekly} data={s.points} series={[{ key: "total", label: "Enrolled customers", color: "green" }]} />
          <Panel title="Loyalty programs" flush className="lg:col-span-2"><Table caption="Loyalty programs" head={["Program", ["Members", "right"], ["Visits", "right"], ["Rewards earned", "right"], ["Redeemed", "right"]]}>{programs.map((p) => <tr key={p.id}><td><span className="flex items-center gap-3">{ctx.permissions.has("programs.view") ? <TextLink href={`/app/programs/${p.id}`}>{p.name}</TextLink> : p.name}<Status value={p.status} /></span></td><td className="tnum text-right">{num(p.members)}</td><td className="tnum text-right">{num(p.visits)}</td><td className="tnum text-right">{num(p.earned)}</td><td className="tnum text-right">{num(p.redeemed)}</td></tr>)}</Table></Panel>
          <Panel title="Most frequent customers" flush>{lists.top.length ? <ul className="divide-y divide-line">{lists.top.map(person)}</ul> : <p className="px-5 py-10 text-center text-soft">No visits yet.</p>}</Panel>
          <Panel title="Worth winning back" flush action={ctx.permissions.has("campaigns.manage") && lists.quiet.length > 0 && <LinkButton size="sm" variant="outline" href="/app/campaigns/new?segment=at_risk&type=win_back">Message them</LinkButton>}>{lists.quiet.length ? <ul className="divide-y divide-line">{lists.quiet.map(person)}</ul> : <p className="px-5 py-10 text-center text-soft">No regulars have gone quiet.</p>}</Panel>
          <Panel title="Recent activity" flush className={ran.length ? "" : "lg:col-span-2"}>{lists.activity.length ? <ul className="divide-y divide-line">{lists.activity.map((a) => <li key={a.id} className="px-5 py-3"><p>{a.customer ? <><Link className="font-medium hover:underline" href={`/app/customers/${a.customerId}`}>{a.customer}</Link>: {describeActivity(a.action, a.metadata)}</> : describeActivity(a.action, a.metadata)}</p><p className="text-sm text-soft">{[fmtDateTime(a.createdAt, tz), a.branch, a.actor].filter(Boolean).join(", ")}</p></li>)}</ul> : <p className="px-5 py-10 text-center text-soft">Visits and redemptions will show here.</p>}</Panel>
          {ran.length > 0 && <Panel title="Recent campaigns" flush><Table caption="Recent campaigns" head={["Campaign", ["Sent", "right"], ["Clicked", "right"], ["Came back", "right"]]}>{ran.map((c) => <tr key={c.campaign.id}><td><TextLink href={`/app/campaigns/${c.campaign.id}`}>{c.campaign.name}</TextLink></td><td className="tnum text-right">{num(c.sent)}</td><td className="tnum text-right">{num(c.clicked)}</td><td className="tnum text-right">{num(c.returned)}</td></tr>)}</Table></Panel>}
        </div></>}
    </>
  );
}
