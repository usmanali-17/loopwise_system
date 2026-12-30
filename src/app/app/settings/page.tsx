import { BusinessForm, RangeForm, SegmentSettingsForm } from "@/components/app/settings-forms";
import { settingsTabs } from "@/components/app/tabs";
import { Badge, LinkButton, PageHeader, Panel, Status, Tabs } from "@/components/ui";
import { CHANNELS, PLAN_FEATURES, PLAN_LIMIT_LABELS, type Channel, type PlanFeature, type PlanLimits } from "@/lib/domain";
import { fmtDate, num } from "@/lib/format";
import { requirePage } from "@/server/access";
import { channelReady } from "@/server/messaging/providers";
import { usage } from "@/server/services/plans";
import { appleConfig } from "@/server/wallet/apple";
import { googleConfig } from "@/server/wallet/google";

export const metadata = { title: "Settings" };
export default async function Settings() {
  const ctx = await requirePage("settings.manage"), b = ctx.business, e = ctx.entitlements, used = await usage(b.id, b.timezone);
  const services: [string, boolean][] = [["Apple Wallet cards", !!appleConfig()], ["Google Wallet cards", !!googleConfig()], ...(Object.keys(CHANNELS) as Channel[]).filter((c) => c !== "wallet").map((c): [string, boolean] => [`${CHANNELS[c]} messages`, channelReady(c)])];
  return (<>
    <PageHeader title="Settings" /><Tabs items={settingsTabs} current="business" />
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_24rem]"><div className="space-y-6">
      <Panel title="Business"><BusinessForm b={b} zones={[...new Set([b.timezone, ...Intl.supportedValuesOf("timeZone")])]} /></Panel>
      <section id="segments" className="scroll-mt-24"><Panel title="Segment thresholds"><SegmentSettingsForm s={b.segmentSettings} /></Panel></section>
      <Panel title="Dashboard"><RangeForm value={b.dashboardConfig.defaultRange} /></Panel></div>
      <div className="space-y-6"><Panel title={`${e.planName} plan`} action={<Status value={e.status} />}>{e.status === "trialing" && <p className="mb-4 text-soft">Your trial runs until {fmtDate(e.trialEndsAt, b.timezone)}.</p>}
        <ul className="space-y-4">{(Object.keys(PLAN_LIMIT_LABELS) as (keyof PlanLimits)[]).map((k) => { const limit = e.limits[k], share = limit ? Math.min(1, used[k] / limit) : 0; return <li key={k}><div className="flex justify-between gap-3 text-[15px]"><span>{PLAN_LIMIT_LABELS[k]}</span><span className="tnum text-soft">{num(used[k])}{limit === null ? ", unlimited" : ` of ${num(limit)}`}</span></div>{limit !== null && <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-leaf-tint"><div className={share >= 1 ? "h-full bg-danger" : "h-full bg-leaf"} style={{ width: `${share * 100}%` }} /></div>}</li>; })}</ul>
        <ul className="mt-5 space-y-1.5 border-t border-line pt-4 text-[15px]">{(Object.keys(PLAN_FEATURES) as PlanFeature[]).map((f) => <li key={f} className={e.features.has(f) ? "" : "text-soft"}>{e.features.has(f) ? "" : "Not included: "}{PLAN_FEATURES[f]}</li>)}</ul><p className="mt-4 text-sm text-soft">Stamps, visits and card updates are never charged for.</p><LinkButton href="/contact" variant="outline" size="sm" className="mt-4">Change plan</LinkButton></Panel>
        <Panel title="Connections"><ul className="space-y-3">{services.map(([l, ok]) => <li key={l} className="flex items-center justify-between gap-3">{l}<Badge tone={ok ? "good" : "neutral"}>{ok ? "Connected" : "Not set up"}</Badge></li>)}</ul><p className="mt-4 text-sm text-soft">These are set up by Loopwise for every business. Web cards always work.</p></Panel></div></div>
  </>);
}
