import { Filters } from "@/components/app/filters";
import { Empty, PageHeader, Pagination, Panel, Status, Table, TextLink } from "@/components/ui";
import { CATEGORIES } from "@/lib/domain";
import { fmtDate, num } from "@/lib/format";
import { requireAdminPage } from "@/server/access";
import { listBusinesses } from "@/server/services/admin";
import { getPlans } from "@/server/services/platform";

export const metadata = { title: "Businesses" };
export default async function Businesses({ searchParams }: PageProps<"/admin/businesses">) {
  await requireAdminPage();
  const q = (await searchParams) as Record<string, string | undefined>, [d, plans] = await Promise.all([listBusinesses({ q: q.q, status: q.status, plan: q.plan, page: Number(q.page) || 1 }), getPlans()]);
  const names = Object.fromEntries(CATEGORIES);
  return (<><PageHeader title="Businesses" /><Filters search="Name or email" selects={[{ name: "status", label: "Status", all: "Any status", options: [{ value: "active", label: "Active" }, { value: "suspended", label: "Suspended" }] }, { name: "plan", label: "Plan", all: "Any plan", options: plans.map((p) => ({ value: p.key, label: p.name })) }]} />
    <Panel flush>{!d.rows.length ? <Empty title="No businesses found" /> : <><Table caption="Businesses" head={["Business", "Status", "Plan", ["Customers", "right"], ["Visits, 30 days", "right"], "Joined"]}>{d.rows.map((b) => <tr key={b.id}><td><TextLink href={`/admin/businesses/${b.id}`}>{b.name}</TextLink><p className="text-sm text-soft">{names[b.category as keyof typeof names] ?? b.category}, {b.country}</p></td><td><Status value={b.status} /></td><td><span className="flex items-center gap-2">{b.plan}<Status value={b.subscription} /></span></td><td className="tnum text-right">{num(b.customers)}</td><td className="tnum text-right">{num(b.visits30)}</td><td className="whitespace-nowrap">{fmtDate(b.createdAt, "UTC")}</td></tr>)}</Table>
      <Pagination {...d} href={(p) => `/admin/businesses?${new URLSearchParams(Object.entries({ ...q, page: String(p) }).filter((e): e is [string, string] => !!e[1]))}`} /></>}</Panel></>);
}
