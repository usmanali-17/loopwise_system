import { notFound } from "next/navigation";
import { setBusinessStatus } from "@/app/actions/admin";
import { SubscriptionForm, SupportDialog } from "@/components/app/admin-forms";
import { Stats } from "@/components/app/stats";
import { Dl, Notice, PageHeader, Panel, Status, Table } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { describeActivity } from "@/lib/activity";
import { PLAN_LIMIT_LABELS, ROLES, type PlanLimits } from "@/lib/domain";
import { fmtDate, fmtDateTime, num } from "@/lib/format";
import { requireAdminPage } from "@/server/access";
import { getBusiness } from "@/server/services/admin";
import { getPlans } from "@/server/services/platform";

export const metadata = { title: "Business" };
export default async function Business({ params }: PageProps<"/admin/businesses/[id]">) {
  await requireAdminPage();
  const [d, plans] = await Promise.all([getBusiness((await params).id), getPlans()]);
  if (!d) notFound();
  const { business: b, subscription: s } = d;
  return (<>
    <PageHeader back={{ href: "/admin/businesses", label: "businesses" }} title={<span className="flex flex-wrap items-center gap-3">{b.name}<Status value={b.status} /></span>} description={`Joined ${fmtDate(b.createdAt, "UTC")}`}>
      {b.status === "active" && <SupportDialog id={b.id} name={b.name} />}{b.status === "active" ? <ActionButton size="md" variant="danger" action={setBusinessStatus} input={{ id: b.id, status: "suspended" }} success="Business suspended" confirm={{ title: `Suspend ${b.name}?`, body: "Its team is locked out, and check-in, enrollment and campaigns stop. No data is deleted. The owner sees your reason.", label: "Suspend business", reason: true }}>Suspend</ActionButton> : <ActionButton size="md" variant="primary" action={setBusinessStatus} input={{ id: b.id, status: "active", reason: null }} success="Business reactivated">Reactivate</ActionButton>}
    </PageHeader>
    {b.suspendedReason && <div className="mb-6"><Notice tone="bad">{b.suspendedReason}</Notice></div>}
    <Stats className="mb-6" items={(Object.keys(PLAN_LIMIT_LABELS) as (keyof PlanLimits)[]).slice(0, 4).map((k) => ({ label: PLAN_LIMIT_LABELS[k], value: num(d.usage[k]), hint: d.entitlements.limits[k] === null ? "Unlimited" : `of ${num(d.entitlements.limits[k])}` }))} />
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_24rem]"><div className="min-w-0 space-y-6">
      <Panel title="Subscription"><SubscriptionForm id={b.id} plans={plans} s={{ planKey: s.planKey, status: s.status, trialEndsOn: s.trialEndsAt?.toISOString().slice(0, 10) ?? "", overrides: s.limitOverrides }} /></Panel>
      <Panel title="Team" flush><Table caption="Team" head={["Name", "Role", "Email confirmed", "Status"]}>{d.members.map((m) => <tr key={m.email}><td>{m.name}<p className="text-sm text-soft">{m.email}</p></td><td>{ROLES[m.role]?.name}</td><td>{m.verified ? "Yes" : "No"}</td><td><Status value={m.status} /></td></tr>)}</Table></Panel>
      <Panel title="Recent activity" flush><Table caption="Recent activity" head={["When", "Who", "What"]}>{d.logs.map((l) => <tr key={l.id}><td className="whitespace-nowrap">{fmtDateTime(l.createdAt, "UTC")}</td><td>{l.actor ?? l.actorType}</td><td>{describeActivity(l.action, l.metadata)}</td></tr>)}</Table></Panel></div>
      <div className="space-y-6"><Panel title="Setup progress"><Dl items={[["Programs", d.programs.length], ["Customers joined", d.progress.customers ? "Yes" : "Not yet"], ["First visit", d.progress.visits ? "Yes" : "Not yet"], ["First campaign", d.progress.campaigns ? "Yes" : "Not yet"]]} /></Panel><Panel title="Contact"><Dl items={[["Email", b.contactEmail ?? "–"], ["Phone", b.contactPhone ?? "–"], ["Website", b.website ?? "–"], ["Time zone", b.timezone]]} /></Panel>
        <Panel title="Branches"><ul className="space-y-2">{d.branches.map((x) => <li key={x.id} className="flex justify-between gap-3">{x.name}<Status value={x.status} /></li>)}</ul></Panel><Panel title="Programs"><ul className="space-y-2">{d.programs.map((x) => <li key={x.id} className="flex justify-between gap-3"><span>{x.name} <span className="text-soft">({num(x.members)})</span></span><Status value={x.status} /></li>)}</ul></Panel></div></div>
  </>);
}
