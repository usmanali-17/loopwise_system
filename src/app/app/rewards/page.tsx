import { cancelReward } from "@/app/actions/merchant";
import { Filters } from "@/components/app/filters";
import { Stats } from "@/components/app/stats";
import { Empty, LinkButton, PageHeader, Pagination, Panel, Status, Table, TextLink } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { fmtDate, fmtDateTime, num } from "@/lib/format";
import { requirePage } from "@/server/access";
import { listRewards } from "@/server/services/loyalty";

export const metadata = { title: "Rewards" };
const STATES = ["available", "redeemed", "expired", "cancelled"];
export default async function Rewards({ searchParams }: PageProps<"/app/rewards">) {
  const ctx = await requirePage("rewards.view"), q = await searchParams, status = STATES.includes(String(q.status)) ? String(q.status) : undefined, d = await listRewards(ctx, { status, page: Number(q.page) || 1 }), tz = ctx.business.timezone;
  return (<>
    <PageHeader title="Rewards" description="A reward is created the moment a card is full. Staff redeem it from Check-in." />
    <Stats className="mb-6" items={[{ label: "Cards in progress", value: num(d.progress.inProgress), hint: `${num(d.progress.oneAway)} need one more stamp` }, { label: "Ready to use", value: num(d.counts.available ?? 0) }, { label: "Redeemed", value: num(d.counts.redeemed ?? 0) }, { label: "Expired or cancelled", value: num((d.counts.expired ?? 0) + (d.counts.cancelled ?? 0)) }]} />
    <Filters selects={[{ name: "status", label: "Status", all: "All rewards", options: STATES.map((v) => ({ value: v, label: v === "available" ? "Ready to use" : v[0]!.toUpperCase() + v.slice(1) })) }]} />
    <Panel flush>{!d.rows.length ? (status ? <Empty title="No rewards with this status" action={<LinkButton variant="outline" href="/app/rewards">Show all rewards</LinkButton>} /> : <Empty title="No rewards yet">They appear here when customers complete a card.</Empty>) : <>
      <Table caption="Rewards" head={["Reward", "Customer", "Status", "Earned", "Used at", ""]}>{d.rows.map((r) => <tr key={r.id}><td>{r.title}<p className="text-sm text-soft">{r.program}</p></td><td>{r.customer === "Deleted customer" ? <span className="text-soft">{r.customer}</span> : <TextLink href={`/app/customers/${r.customerId}`}>{r.customer}</TextLink>}</td><td><Status value={r.status} /></td><td className="whitespace-nowrap">{fmtDate(r.earnedAt, tz)}{r.status === "available" && r.expiresAt && <p className="text-sm text-soft">Expires {fmtDate(r.expiresAt, tz)}</p>}</td><td>{r.redeemedAt ? <>{r.branch}<p className="text-sm text-soft">{fmtDateTime(r.redeemedAt, tz)}, {r.staff ?? "former member"}</p></> : "–"}</td><td className="text-right">{r.status === "available" && ctx.permissions.has("rewards.manage") && <ActionButton variant="ghost" action={cancelReward} input={{ id: r.id }} success="Reward cancelled" confirm={{ title: "Cancel this reward?", body: "The customer can no longer use it. Their stamps are not returned.", label: "Cancel reward", reason: true }}>Cancel</ActionButton>}</td></tr>)}</Table>
      <Pagination {...d} href={(p) => `/app/rewards?${new URLSearchParams({ ...(status && { status }), page: String(p) })}`} /></>}</Panel>
  </>);
}
