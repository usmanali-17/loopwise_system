import { checkIntegrationsNow, retryJob } from "@/app/actions/admin";
import { Filters } from "@/components/app/filters";
import { Stats } from "@/components/app/stats";
import { Badge, Empty, PageHeader, Pagination, Panel, Table, TextLink } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { CHANNELS, type Channel } from "@/lib/domain";
import { fmtDateTime, num, plural } from "@/lib/format";
import { requireAdminPage } from "@/server/access";
import { db, t } from "@/server/db";
import { failedCampaigns, listJobs, walletHealth } from "@/server/services/admin";
import { INTEGRATIONS } from "@/server/services/integrations";

export const metadata = { title: "Operations" };
export default async function Operations({ searchParams }: PageProps<"/admin/operations">) {
  await requireAdminPage();
  const q = (await searchParams) as Record<string, string | undefined>, [jobs, campaigns, wallets, checks] = await Promise.all([listJobs({ status: q.status, page: Number(q.page) || 1 }), failedCampaigns(), walletHealth(), db().select().from(t.integrationSettings)]), h = jobs.health;
  return (<><PageHeader title="Operations" />
    <Stats className="mb-6" items={[{ label: "Waiting", value: num(h.queued), hint: h.oldest_seconds ? `Oldest is ${plural(Math.ceil(h.oldest_seconds / 60), "minute")} late` : "Nothing late" }, { label: "Running", value: num(h.running) }, { label: "Failed", value: num(h.dead), hint: "Gave up after every retry" }, { label: "Done in 24 hours", value: num(h.done_day) }]} />
    <Panel title="Integrations" flush action={<ActionButton action={checkIntegrationsNow} input={{}} success="Checking now. Reload in a few seconds.">Check now</ActionButton>}><Table caption="Integrations" head={["Service", "Status", "Detail", "Checked"]}>{Object.entries(INTEGRATIONS).map(([k, l]) => { const s = checks.find((c) => c.key === k); return <tr key={k}><td>{l}</td><td><Badge tone={s?.lastCheckOk ? "good" : s ? "warn" : "neutral"}>{s ? (s.lastCheckOk ? "Working" : "Needs attention") : "Not checked"}</Badge></td><td className="text-soft">{s?.lastCheckDetail ?? "–"}</td><td className="whitespace-nowrap">{fmtDateTime(s?.lastCheckAt, "UTC")}</td></tr>; })}</Table></Panel>
    <Panel title="Wallet cards" flush className="mt-6">{wallets.length ? <Table caption="Wallet cards" head={["Platform", ["Issued", "right"], ["On a device", "right"], ["Update errors", "right"], ["Waiting for an update", "right"]]}>{wallets.map((w) => <tr key={w.platform}><td>{w.platform === "apple" ? "Apple Wallet" : "Google Wallet"}</td><td className="tnum text-right">{num(w.passes)}</td><td className="tnum text-right">{num(w.installed)}</td><td className="tnum text-right">{num(w.failing)}</td><td className="tnum text-right">{num(w.behind)}</td></tr>)}</Table> : <p className="px-5 py-10 text-center text-soft">No wallet cards issued yet.</p>}</Panel>
    <Panel title="Campaigns with failures" flush className="mt-6">{campaigns.length ? <Table caption="Campaigns with failures" head={["Campaign", "Business", ["Failed", "right"], "Latest error"]}>{campaigns.map((c) => <tr key={c.id}><td>{c.name}<p className="text-sm text-soft">{CHANNELS[c.channel as Channel]}</p></td><td><TextLink href={`/admin/businesses/${c.businessId}`}>{c.business}</TextLink></td><td className="tnum text-right">{num(c.failed)}</td><td className="max-w-md text-sm text-soft">{c.error}</td></tr>)}</Table> : <p className="px-5 py-10 text-center text-soft">No failed messages.</p>}</Panel>
    <h2 className="mt-9 mb-4 text-xl font-bold">Background jobs</h2><Filters selects={[{ name: "status", label: "Status", all: "Failed", options: [["queued", "Waiting"], ["running", "Running"], ["succeeded", "Done"]].map(([value, label]) => ({ value: value!, label: label! })) }]} />
    <Panel flush>{!jobs.rows.length ? <Empty title="No jobs with this status" /> : <><Table caption="Jobs" head={["Job", "Business", "Attempts", "Error", "Created", ""]}>{jobs.rows.map((j) => <tr key={j.id}><td className="font-medium">{j.type}</td><td>{j.businessId ? <TextLink href={`/admin/businesses/${j.businessId}`}>{j.business}</TextLink> : "Platform"}</td><td className="tnum">{j.attempts}/{j.maxAttempts}</td><td className="max-w-md text-sm break-words text-soft">{j.lastError ?? "–"}</td><td className="whitespace-nowrap">{fmtDateTime(j.createdAt, "UTC")}</td><td className="text-right">{j.status === "dead" && <ActionButton action={retryJob} input={{ id: j.id }} success="Queued again">Retry</ActionButton>}</td></tr>)}</Table><Pagination {...jobs} href={(p) => `/admin/operations?${new URLSearchParams({ ...(q.status && { status: q.status }), page: String(p) })}`} /></>}</Panel></>);
}
