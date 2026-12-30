import { setAutomationActive } from "@/app/actions/merchant";
import { campaignTabs } from "@/components/app/tabs";
import { Empty, LinkButton, Notice, PageHeader, Panel, Status, Table, Tabs, TextLink } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { AUTOMATION_TRIGGERS, CHANNELS, type AutomationTrigger, type Channel } from "@/lib/domain";
import { num } from "@/lib/format";
import { requirePage } from "@/server/access";
import { listAutomations } from "@/server/services/campaigns";

export const metadata = { title: "Automations" };
export default async function Automations() {
  const ctx = await requirePage("campaigns.view"), rows = await listAutomations(ctx), allowed = ctx.entitlements.features.has("automations"), manage = ctx.permissions.has("campaigns.manage");
  return (<>
    <PageHeader title="Campaigns" description="Automations send the right message when something happens, without anyone remembering to.">{manage && allowed && <LinkButton href="/app/automations/new">New automation</LinkButton>}</PageHeader>
    <Tabs items={campaignTabs} current="automations" />
    {!allowed && <div className="mb-6"><Notice>Automations are not part of your plan. <TextLink href="/contact">Contact us</TextLink> to upgrade.</Notice></div>}
    <Panel flush>{!rows.length ? <Empty title="No automations yet" action={manage && allowed && <LinkButton href="/app/automations/new?trigger=inactive">Remind quiet customers</LinkButton>}>For example, write to anyone who has not visited for 30 days.</Empty> :
      <Table caption="Automations" head={["Automation", "Status", "Channel", ["Sent", "right"], ["Skipped", "right"], ["Failed", "right"], ""]}>{rows.map(({ automation: a, ...s }) => <tr key={a.id}><td><TextLink href={`/app/automations/${a.id}`}>{a.name}</TextLink><p className="text-sm text-soft">{AUTOMATION_TRIGGERS[a.trigger as AutomationTrigger]}{a.config.days !== undefined && ` (${a.config.days} days)`}{a.config.stamps && ` (${a.config.stamps})`}</p></td><td><Status value={a.status} /></td><td>{CHANNELS[a.channel as Channel]}</td><td className="tnum text-right">{num(s.sent)}</td><td className="tnum text-right">{num(s.skipped)}</td><td className="tnum text-right">{num(s.failed)}</td><td className="text-right">{manage && <ActionButton action={setAutomationActive} input={{ id: a.id, active: a.status !== "active" }} success={a.status === "active" ? "Paused" : "Switched on"}>{a.status === "active" ? "Pause" : "Switch on"}</ActionButton>}</td></tr>)}</Table>}</Panel>
  </>);
}
