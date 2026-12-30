import { Filters } from "@/components/app/filters";
import { Badge, buttonClass, Empty, LinkButton, PageHeader, Pagination, Panel, Status, Table, Tabs, TextLink } from "@/components/ui";
import { customerTabs } from "@/components/app/tabs";
import { SYSTEM_SEGMENTS, lifecycle, type SystemSegment } from "@/lib/domain";
import { fmtDate, num, plural } from "@/lib/format";
import { requirePage } from "@/server/access";
import { myBranches } from "@/server/services/branches";
import { listCustomers } from "@/server/services/customers";
import { programOptions } from "@/server/services/programs";
import { segmentOptions } from "@/server/services/segments";

export const metadata = { title: "Customers" };
const TONE = { new: "info", active: "good", loyal: "good", vip: "warn", at_risk: "bad", inactive: "neutral", one_time: "neutral" } as const;
export default async function Customers({ searchParams }: PageProps<"/app/customers">) {
  const ctx = await requirePage("customers.view"), q = (await searchParams) as Record<string, string | undefined>, tz = ctx.business.timezone;
  const segments = await segmentOptions(ctx), segment = segments.some((s) => s.key === q.segment) ? q.segment : undefined;
  const [list, branches, programs] = await Promise.all([listCustomers(ctx, { q: q.q, segment, branchId: q.branch, programId: q.program, status: q.status, sort: q.sort, page: Number(q.page) || 1 }), myBranches(ctx, false), programOptions(ctx)]);
  const query = (patch: Record<string, string>) => new URLSearchParams(Object.entries({ ...q, ...patch }).filter((e): e is [string, string] => !!e[1])).toString(), filtered = !!(q.q || segment || q.branch || q.program || q.status);
  return (<>
    <PageHeader title="Customers" description={plural(list.total, filtered ? "match" : "customer", filtered ? "matches" : "customers")}>{ctx.permissions.has("customers.export") && ctx.entitlements.features.has("exports") && list.total > 0 && <a className={buttonClass({ variant: "outline" })} href={`/api/exports/customers?${query({ page: "" })}`}>Export CSV</a>}</PageHeader>
    <Tabs items={customerTabs} current="customers" />
    <Filters search="Name, phone or email" selects={[
      { name: "segment", label: "Segment", all: "All segments", options: segments.slice(1).map((s) => ({ value: s.key, label: s.name })) }, { name: "branch", label: "Branch", all: "All branches", options: branches.length > 1 ? branches.map((b) => ({ value: b.id, label: b.name })) : [] }, { name: "program", label: "Program", all: "All programs", options: programs.length > 1 ? programs.map((p) => ({ value: p.id, label: p.name })) : [] },
      { name: "status", label: "Status", all: "Active cards", options: [{ value: "deactivated", label: "Deactivated" }] }, { name: "sort", label: "Sort", all: "Newest first", options: [{ value: "name", label: "Name" }, { value: "visits", label: "Most visits" }, { value: "last_visit", label: "Latest visit" }, { value: "quiet", label: "Longest away" }] }]} />
    <Panel flush>{!list.rows.length ? (filtered ? <Empty title="No customers match" action={<LinkButton variant="outline" href="/app/customers">Clear filters</LinkButton>}>Try a different name, or remove a filter.</Empty> : <Empty title="No customers yet" action={<LinkButton href="/app/programs">Get your QR code</LinkButton>}>Customers add themselves by scanning your QR code.</Empty>) : <>
      <Table caption="Customers" head={["Name", "Contact", "Card", ["Visits", "right"], "Last visit", "Type"]}>{list.rows.map((c) => { const kind = c.status === "active" ? lifecycle(c.metrics, ctx.business.segmentSettings) : null; return <tr key={c.id}>
        <td><TextLink href={`/app/customers/${c.id}`}>{c.name}</TextLink><p className="text-sm text-soft">Joined {fmtDate(c.createdAt, tz)}{c.branch && `, ${c.branch}`}</p></td><td className="text-soft"><p className="whitespace-nowrap">{c.phone}</p><p className="max-w-56 truncate text-sm">{c.email}</p></td><td>{c.programs.map((p) => <p key={p.name} className="whitespace-nowrap"><b className="tnum">{p.stamps}/{p.required}</b> <span className="text-sm text-soft">{p.name}</span></p>)}</td><td className="tnum text-right">{num(c.visitCount)}</td><td className="whitespace-nowrap">{fmtDate(c.lastVisitAt, tz)}</td><td>{kind ? <Badge tone={TONE[kind]}>{SYSTEM_SEGMENTS[kind as SystemSegment].replace(/ (customers|visitors)$/i, "")}</Badge> : c.status !== "active" ? <Status value={c.status} /> : null}</td></tr>; })}</Table>
      <Pagination {...list} href={(page) => `/app/customers?${query({ page: String(page) })}`} /></>}</Panel>
  </>);
}
