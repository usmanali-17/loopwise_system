import { campaignTabs } from "@/components/app/tabs";
import { Empty, LinkButton, Notice, PageHeader, Panel, Status, Table, Tabs, TextLink } from "@/components/ui";
import { CHANNELS, type Channel } from "@/lib/domain";
import { fmtDateTime, num } from "@/lib/format";
import { requirePage } from "@/server/access";
import { listCampaigns } from "@/server/services/campaigns";

export const metadata = { title: "Campaigns" };
export default async function Campaigns() {
  const ctx = await requirePage("campaigns.view"), rows = await listCampaigns(ctx), tz = ctx.business.timezone, allowed = ctx.entitlements.features.has("campaigns"), manage = ctx.permissions.has("campaigns.manage") && allowed;
  return (<>
    <PageHeader title="Campaigns" description="Messages to customers who agreed to hear from you.">{manage && <LinkButton href="/app/campaigns/new">New campaign</LinkButton>}</PageHeader>
    <Tabs items={campaignTabs} current="campaigns" />
    {!allowed && <div className="mb-6"><Notice>Campaigns are not part of your plan. <TextLink href="/contact">Contact us</TextLink> to upgrade.</Notice></div>}
    <Panel flush>{!rows.length ? <Empty title="No campaigns yet" action={manage && <LinkButton href="/app/campaigns/new?type=win_back&segment=inactive">Win back quiet customers</LinkButton>}>Choose a group of customers, write a message, and see who comes back.</Empty> :
      <Table caption="Campaigns" head={["Campaign", "Status", "Channel", ["Sent", "right"], ["Delivered", "right"], ["Clicked", "right"], ["Came back", "right"]]}>{rows.map((r) => <tr key={r.campaign.id}><td><TextLink href={`/app/campaigns/${r.campaign.id}`}>{r.campaign.name}</TextLink><p className="text-sm text-soft">{r.campaign.startedAt ? fmtDateTime(r.campaign.startedAt, tz) : r.campaign.scheduledAt ? `Planned for ${fmtDateTime(r.campaign.scheduledAt, tz)}` : "Not sent"}</p></td><td><Status value={r.campaign.status} /></td><td>{CHANNELS[r.campaign.channel as Channel]}</td><td className="tnum text-right">{r.campaign.startedAt ? num(r.sent) : "–"}</td><td className="tnum text-right">{r.delivered ? num(r.delivered) : "–"}</td><td className="tnum text-right">{r.campaign.startedAt ? num(r.clicked) : "–"}</td><td className="tnum text-right">{r.campaign.startedAt ? num(r.returned) : "–"}</td></tr>)}</Table>}</Panel>
    {rows.length > 0 && <p className="mt-3 text-sm text-soft">Delivered counts only messages the provider has confirmed. Came back means a verified visit within 7 days of the message. It does not prove the message was the reason.</p>}
  </>);
}
