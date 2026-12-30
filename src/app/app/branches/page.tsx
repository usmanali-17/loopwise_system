import { setBranchActiveAction } from "@/app/actions/merchant";
import { BranchDialog } from "@/components/app/branch-form";
import { Empty, LinkButton, PageHeader, Panel, Status } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { fmtDateTime, num } from "@/lib/format";
import { requirePage } from "@/server/access";
import { listBranches } from "@/server/services/branches";

export const metadata = { title: "Branches" };
export default async function Branches() {
  const ctx = await requirePage("branches.view"), rows = await listBranches(ctx), manage = ctx.permissions.has("branches.manage"), limit = ctx.entitlements.limits.branches, active = rows.filter((r) => r.branch.status === "active").length;
  return (<>
    <PageHeader title="Branches" description={limit === null ? undefined : `${active} of ${limit} included in your plan`}>{manage && <BranchDialog country={ctx.business.country} city={rows[0]?.branch.city} />}</PageHeader>
    {!rows.length ? <Panel><Empty title="No branch assigned">Ask an administrator to assign you to a branch.</Empty></Panel> : <ul className="grid gap-5 lg:grid-cols-2">{rows.map(({ branch: b, ...s }) => <li key={b.id} className="flex flex-col rounded-panel border border-line bg-paper p-5">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{b.name}</h2><p className="text-soft">{[b.address, b.city].filter(Boolean).join(", ")}</p>{b.phone && <p className="text-soft">{b.phone}</p>}</div><Status value={b.status} /></div>
      <dl className="my-5 grid grid-cols-2 gap-4 sm:grid-cols-3"><div><dt className="text-sm text-soft">Visits, 30 days</dt><dd className="text-lg font-bold">{num(s.visits30)}</dd></div><div><dt className="text-sm text-soft">Enrolled here</dt><dd className="text-lg font-bold">{num(s.customers)}</dd></div><div><dt className="text-sm text-soft">Last visit</dt><dd className="font-medium">{s.lastVisitAt ? fmtDateTime(s.lastVisitAt, ctx.business.timezone) : "None yet"}</dd></div></dl>
      <p className="text-[15px]"><span className="text-soft">Programs:</span> {s.programs.join(", ") || "None"}</p><p className="mb-5 text-[15px]"><span className="text-soft">Team:</span> {s.team.join(", ") || "Nobody assigned"}</p>
      <div className="mt-auto flex flex-wrap gap-2">{manage && <BranchDialog branch={b} country={ctx.business.country} />}{ctx.permissions.has("analytics.view") && <LinkButton size="sm" variant="outline" href={`/app/analytics?branch=${b.id}`}>Analytics</LinkButton>}{manage && (b.status === "active" ? <ActionButton variant="ghost" action={setBranchActiveAction} input={{ id: b.id, active: false }} success="Branch deactivated" confirm={{ title: `Deactivate ${b.name}?`, body: "Staff cannot stamp or redeem there. History is kept, and you can reactivate it later.", label: "Deactivate branch" }}>Deactivate</ActionButton> : <ActionButton action={setBranchActiveAction} input={{ id: b.id, active: true }} success="Branch active">Reactivate</ActionButton>)}</div></li>)}</ul>}
  </>);
}
