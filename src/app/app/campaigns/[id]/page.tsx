import { notFound } from "next/navigation";
import { cancelCampaign, deleteCampaign } from "@/app/actions/merchant";
import { Launch } from "@/components/app/launch";
import { AutoRefresh } from "@/components/auto-refresh";
import { Stats } from "@/components/app/stats";
import { Dl, LinkButton, Notice, PageHeader, Panel, Status, Table, TextLink } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { CAMPAIGN_TYPES, CHANNELS, type Channel } from "@/lib/domain";
import { fmtDate, fmtDateTime, num, pct, plural } from "@/lib/format";
import { requirePage } from "@/server/access";
import { channelReady } from "@/server/messaging/providers";
import { getCampaign, previewAudience } from "@/server/services/campaigns";

export const metadata = { title: "Campaign" };
const WHY: Record<string, string> = { no_consent: "Have not agreed to this channel", no_address: "No contact details for this channel", no_wallet_pass: "No wallet card installed", allowance: "Monthly message allowance reached" };
export default async function Campaign({ params }: PageProps<"/app/campaigns/[id]">) {
  const ctx = await requirePage("campaigns.view"), d = await getCampaign(ctx, (await params).id);
  if (!d) notFound();
  const { campaign: c } = d, tz = ctx.business.timezone, channel = CHANNELS[c.channel as Channel], ready = channelReady(c.channel as Channel), manage = ctx.permissions.has("campaigns.manage"), before = c.status === "draft" || c.status === "scheduled";
  const preview = before ? await previewAudience(ctx, c).catch(() => null) : null, rate = (n: number) => pct(d.sent ? n / d.sent : null), test = d.messages.some((m) => m.provider === "file");
  return (<>
    {(c.status === "sending" || (c.status === "scheduled" && c.scheduledAt && c.scheduledAt <= new Date())) && <AutoRefresh seconds={3} />}
    <PageHeader back={{ href: "/app/campaigns", label: "campaigns" }} title={<span className="flex flex-wrap items-center gap-3">{c.name}<Status value={c.status} /></span>} description={c.description}>
      {manage && c.status === "draft" && <><Launch id={c.id} reachable={preview?.reachable ?? 0} channel={channel} disabled={!ready || !preview?.reachable} /><LinkButton variant="outline" href={`/app/campaigns/${c.id}/edit`}>Edit</LinkButton><ActionButton size="md" variant="ghost" action={deleteCampaign} input={{ id: c.id }} redirectTo="/app/campaigns" success="Draft deleted" confirm={{ title: "Delete this draft?", body: "This cannot be undone.", label: "Delete draft" }}>Delete</ActionButton></>}
      {manage && c.status === "scheduled" && <ActionButton size="md" action={cancelCampaign} input={{ id: c.id }} success="Moved back to drafts">Cancel schedule</ActionButton>}
    </PageHeader>
    <div className="mb-6 space-y-3 empty:hidden">
      {before && !ready && <Notice tone="warn">{channel} has not been set up on this Loopwise server, so this cannot be sent yet.</Notice>}
      {c.status === "draft" && ready && preview?.reachable === 0 && <Notice tone="warn">Nobody in this audience can be messaged by {channel} at the moment.</Notice>}
      {c.status === "scheduled" && <Notice>Goes out on {fmtDateTime(c.scheduledAt, tz)}.</Notice>}{c.lastError && <Notice tone="bad">{c.lastError}</Notice>}
      {test && <Notice tone="warn">This server runs in development mode. Emails were written to a file on the server and were not delivered to anyone.</Notice>}
    </div>
    {before ? preview && <Stats className="mb-6" items={[{ label: "In the audience", value: num(preview.audience) }, { label: "Can be messaged", value: num(preview.reachable) }, { label: "Have not agreed", value: num(preview.noConsent) }, { label: "Messages left this month", value: preview.allowance === null ? "Unlimited" : num(preview.allowance) }]} />
      : <Stats className="mb-6" items={[{ label: "In the audience", value: num(d.audience) }, { label: "Sent", value: num(d.sent), hint: `of ${num(d.attempted)} attempted` }, { label: "Confirmed delivered", value: d.delivered ? num(d.delivered) : "–", hint: d.delivered ? rate(d.delivered) : "No confirmation from the provider" }, { label: "Failed", value: num(d.failed) }, { label: "Clicked", value: c.ctaLabel ? num(d.clicked) : "–", hint: c.ctaLabel ? rate(d.clicked) : "No button in this message" }, { label: "Came back within 7 days", value: num(d.returned), hint: `${rate(d.returned)} of those messaged` }, { label: "Provider cost", value: d.cost ?? "–", hint: d.cost ? undefined : "Not reported by the provider" }, { label: "Started", value: fmtDate(c.startedAt, tz) }]} />}
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Panel title="Message">{c.subject && <p className="mb-2 font-bold">{c.subject}</p>}<p className="break-words whitespace-pre-line">{c.body}</p>{c.ctaLabel && <p className="mt-4 text-soft">Button: {c.ctaLabel}, opens {c.ctaUrl ?? "their loyalty card"}</p>}</Panel>
      <Panel title="Settings"><Dl items={[["Purpose", CAMPAIGN_TYPES[c.type as keyof typeof CAMPAIGN_TYPES]], ["Segment", d.segment], ["Channel", channel], ["Offer ends", c.offerExpiresOn ? fmtDate(c.offerExpiresOn, "UTC") : "No end date"], ["Created", fmtDate(c.createdAt, tz)]]} />{d.exclusions.length > 0 && <div className="mt-5 border-t border-line pt-4"><h3 className="mb-2 font-medium">Left out</h3><ul className="space-y-1 text-soft">{d.exclusions.map((e) => <li key={e.reason}>{WHY[e.reason!]}: {plural(e.n, "person", "people")}</li>)}</ul></div>}</Panel>
      {d.messages.length > 0 && <Panel title="Recipients" flush className="lg:col-span-2"><Table caption="Recipients" head={["Customer", "Status", "Sent", "Clicked"]}>{d.messages.map((m) => <tr key={m.id}><td><TextLink href={`/app/customers/${m.customerId}`}>{m.customer}</TextLink></td><td><Status value={m.status} />{m.error && <p className="mt-1 max-w-md text-sm text-soft">{m.error}</p>}</td><td className="whitespace-nowrap">{fmtDateTime(m.sentAt, tz)}</td><td>{m.clickedAt ? fmtDateTime(m.clickedAt, tz) : "No"}</td></tr>)}</Table>{d.attempted > d.messages.length && <p className="border-t border-line px-5 py-3 text-sm text-soft">Showing the latest {d.messages.length} of {num(d.attempted)}.</p>}</Panel>}
    </div>
  </>);
}
