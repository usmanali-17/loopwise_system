import { Filters } from "@/components/app/filters";
import { Empty, PageHeader, Pagination, Panel, Table, TextLink } from "@/components/ui";
import { describeActivity } from "@/lib/activity";
import { fmtDateTime } from "@/lib/format";
import { requireAdminPage } from "@/server/access";
import { listAudit } from "@/server/services/admin";

export const metadata = { title: "Audit log" };
export default async function Audit({ searchParams }: PageProps<"/admin/audit">) {
  await requireAdminPage();
  const q = (await searchParams) as Record<string, string | undefined>, d = await listAudit({ q: q.q, page: Number(q.page) || 1 });
  return (<><PageHeader title="Audit log" description="Entries cannot be edited or removed from the panel. Times are UTC." /><Filters search="Action, email or business" /><Panel flush>{!d.rows.length ? <Empty title="Nothing found" /> : <><Table caption="Audit log" head={["When", "Who", "What", "Business", "Address"]}>{d.rows.map((l) => <tr key={l.id}><td className="whitespace-nowrap">{fmtDateTime(l.createdAt, "UTC")}</td><td>{l.actor ?? l.actorType}</td><td>{describeActivity(l.action, l.metadata)}<p className="text-sm text-soft">{l.action}</p></td><td>{l.businessId ? <TextLink href={`/admin/businesses/${l.businessId}`}>{l.business}</TextLink> : "–"}</td><td className="text-soft">{l.ipAddress ?? "–"}</td></tr>)}</Table><Pagination {...d} href={(p) => `/admin/audit?${new URLSearchParams({ ...(q.q && { q: q.q }), page: String(p) })}`} /></>}</Panel></>);
}
