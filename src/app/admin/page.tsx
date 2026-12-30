import { Chart } from "@/components/app/charts";
import { Stats } from "@/components/app/stats";
import { Badge, PageHeader, Panel, Table, TextLink } from "@/components/ui";
import { num } from "@/lib/format";
import { requireAdminPage } from "@/server/access";
import { platformOverview } from "@/server/services/admin";
import { INTEGRATIONS } from "@/server/services/integrations";

export const metadata = { title: "Overview" };
export default async function Admin() {
  await requireAdminPage();
  const d = await platformOverview(), { totals: x } = d, plans = [...new Set(d.plans.map((p) => p.key))];
  const at = (key: string, status: string) => d.plans.find((p) => p.key === key && p.status === status)?.n ?? 0;
  return (<>
    <PageHeader title="Platform overview" />
    <Stats className="mb-6" items={[{ label: "Businesses", value: num(x.businesses), hint: `${num(x.suspended)} suspended`, href: "/admin/businesses" }, { label: "Active businesses", value: num(x.active), hint: "Recorded a visit in 30 days" }, { label: "Customers", value: num(x.customers), hint: "Across all businesses" }, { label: "Live programs", value: num(x.programs) }, { label: "Verified visits", value: num(x.visits), hint: `${num(x.visits_day)} in 24 hours` }, { label: "New enquiries", value: num(x.leads), href: "/admin/leads" }, { label: "Failed jobs", value: num(d.jobs.dead), hint: `${num(d.jobs.done_day)} done in 24 hours`, href: "/admin/operations" }, { label: "Late jobs", value: num(d.jobs.overdue), hint: d.jobs.overdue ? "Is the scheduler running?" : "On time" }]} />
    <div className="grid gap-6 lg:grid-cols-2"><Chart title="Verified visits, last 30 days" type="line" data={d.daily} series={[{ key: "visits", label: "Visits", color: "green" }]} /><Chart title="New customers, last 30 days" type="bars" data={d.daily} series={[{ key: "customers", label: "New customers", color: "green" }]} />
      <Panel title="Plans" flush><Table caption="Plans" head={["Plan", ["Trial", "right"], ["Active", "right"], ["Past due", "right"], ["Cancelled", "right"]]}>{plans.map((k) => <tr key={k}><td>{d.plans.find((p) => p.key === k)!.name}</td>{["trialing", "active", "past_due", "cancelled"].map((s) => <td key={s} className="tnum text-right">{num(at(k, s))}</td>)}</tr>)}</Table></Panel>
      <Panel title="Integrations" action={<TextLink href="/admin/operations">Details</TextLink>}><ul className="space-y-3">{Object.entries(INTEGRATIONS).map(([k, l]) => { const s = d.integrations.find((i) => i.key === k); return <li key={k} className="flex items-center justify-between gap-3">{l}<Badge tone={s?.lastCheckOk ? "good" : s ? "warn" : "neutral"}>{s ? (s.lastCheckOk ? "Working" : "Needs attention") : "Not checked"}</Badge></li>; })}</ul></Panel></div>
  </>);
}
