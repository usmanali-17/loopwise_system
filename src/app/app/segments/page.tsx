import { removeSegment } from "@/app/actions/merchant";
import { Filters } from "@/components/app/filters";
import { SegmentForm } from "@/components/app/segment-form";
import { customerTabs } from "@/components/app/tabs";
import { LinkButton, Notice, PageHeader, Panel, Tabs, TextLink } from "@/components/ui";
import { ActionButton, Dialog } from "@/components/ui/form";
import { num, pct } from "@/lib/format";
import { requirePage } from "@/server/access";
import { myBranches } from "@/server/services/branches";
import { programOptions } from "@/server/services/programs";
import { segmentOverview } from "@/server/services/segments";

export const metadata = { title: "Segments" };
export default async function Segments({ searchParams }: PageProps<"/app/segments">) {
  const ctx = await requirePage("customers.view"), q = (await searchParams) as Record<string, string | undefined>;
  const [branches, programs] = await Promise.all([myBranches(ctx, false), programOptions(ctx)]);
  const branchId = branches.find((b) => b.id === q.branch)?.id, programId = programs.find((p) => p.id === q.program)?.id;
  const { total, segments } = await segmentOverview(ctx, { branchId, programId });
  const manage = ctx.permissions.has("campaigns.manage"), custom = ctx.entitlements.features.has("custom_segments"), extra = new URLSearchParams([...(branchId ? [["branch", branchId]] : []), ...(programId ? [["program", programId]] : [])]);
  const row = (s: (typeof segments)[number]) => (
    <li key={s.key} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0 flex-1 basis-60"><TextLink href={`/app/customers?segment=${s.key}&${extra}`}>{s.name}</TextLink><p className="text-sm text-soft">{s.description}</p></div>
      <div className="w-36" aria-hidden><div className="h-2 overflow-hidden rounded-full bg-leaf-tint"><div className="h-full rounded-full bg-leaf" style={{ width: `${total ? (s.count / total) * 100 : 0}%` }} /></div></div>
      <p className="tnum w-24 text-right"><b className="text-lg">{num(s.count)}</b> <span className="text-sm text-soft">{pct(total ? s.count / total : null)}</span></p>
      {manage && <div className="flex gap-1">{s.count > 0 && <LinkButton size="sm" variant="outline" href={`/app/campaigns/new?segment=${s.key}`}>Message</LinkButton>}{s.custom && <><Dialog size="sm" variant="ghost" trigger="Edit" title={`Edit ${s.name}`}><SegmentForm id={s.key} initial={s} /></Dialog><ActionButton variant="ghost" action={removeSegment} input={{ id: s.key }} success="Segment deleted" confirm={{ title: `Delete ${s.name}?`, body: "Customers are not affected.", label: "Delete segment" }}>Delete</ActionButton></>}</div>}
    </li>);
  return (<>
    <PageHeader title="Customers" description="Groups are worked out from real visits each time you open this page. One customer can be in several.">{manage && custom && <Dialog variant="primary" trigger="New segment" title="New segment"><SegmentForm id={null} /></Dialog>}</PageHeader>
    <Tabs items={customerTabs} current="segments" />
    <Filters selects={[{ name: "branch", label: "Branch", all: "All branches", options: branches.length > 1 ? branches.map((b) => ({ value: b.id, label: b.name })) : [] }, { name: "program", label: "Program", all: "All programs", options: programs.length > 1 ? programs.map((p) => ({ value: p.id, label: p.name })) : [] }]} />
    <Panel flush title="Built-in segments" action={ctx.permissions.has("settings.manage") && <TextLink href="/app/settings#segments">Change thresholds</TextLink>}><ul className="divide-y divide-line">{segments.filter((s) => !s.custom).map(row)}</ul></Panel>
    <Panel flush title="Your segments" className="mt-6">{segments.some((s) => s.custom) ? <ul className="divide-y divide-line">{segments.filter((s) => s.custom).map(row)}</ul> : custom ? <p className="px-5 py-10 text-center text-soft">Combine your own rules, such as five visits and no reward used.</p> : <div className="p-5"><Notice>Custom segments are part of a larger plan. <TextLink href="/contact">Contact us</TextLink> to upgrade.</Notice></div>}</Panel>
  </>);
}
