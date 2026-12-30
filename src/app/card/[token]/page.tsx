import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { AutoRefresh } from "@/components/auto-refresh";
import { Mark } from "@/components/brand";
import { LoyaltyCard } from "@/components/loyalty-card";
import { Notice, buttonClass } from "@/components/ui";
import { CHANNELS, type Channel } from "@/lib/domain";
import { firstName, fmtDate, memberCodeDisplay, plural } from "@/lib/format";
import { db } from "@/server/db";
import { channelReady } from "@/server/messaging/providers";
import { currentConsents } from "@/server/services/customers";
import { MARKETING_WORDING, getCard } from "@/server/services/enrollment";
import { qrPayload } from "@/server/services/loyalty";
import { appleConfig } from "@/server/wallet/apple";
import { googleConfig } from "@/server/wallet/google";
import { ConsentToggles, DeleteRequest } from "./controls";

export async function generateMetadata({ params }: PageProps<"/card/[token]">): Promise<Metadata> {
  const card = await getCard((await params).token);
  return { title: card ? { absolute: `${card.business.name} card` } : "Loyalty card", robots: { index: false } };
}
export default async function Card({ params }: PageProps<"/card/[token]">) {
  const { token } = await params, card = await getCard(token);
  if (!card) notFound();
  const { membership: m, program: p, business, customer, rewards, visits } = card, tz = business.timezone;
  const [svg, consents] = await Promise.all([QRCode.toString(qrPayload(m.memberCode), { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0c1613", light: "#ffffff" } }), currentConsents(db(), [customer.id])]);
  const mine = consents.get(customer.id) ?? {}, left = p.stampsRequired - m.currentStamps, channels = (Object.keys(CHANNELS) as Channel[]).filter((c) => channelReady(c) || mine[c]);
  const apple = !!appleConfig(), google = !!googleConfig(), off = customer.status !== "active" || business.status !== "active" || p.status === "archived";
  return (
    <main className="mx-auto w-full max-w-md px-4 py-6">
      <AutoRefresh seconds={6} />
      <h1 className="sr-only">{business.name} loyalty card</h1>
      {off ? <div className="mb-4"><Notice tone="warn">This card is not active. Ask at the counter if you think that is a mistake.</Notice></div> : p.status === "paused" && <div className="mb-4"><Notice>Stamps are paused for now. Rewards you have earned still work.</Notice></div>}
      {m.walletMessage && <div className="mb-4"><Notice>{m.walletMessage}</Notice></div>}
      <LoyaltyCard design={p.design} business={business.name} stamps={m.currentStamps} required={p.stampsRequired} reward={p.rewardTitle} member={firstName(customer.name)} ready={rewards[0]?.title} animateLast />
      <p className="mt-4 text-center text-lg font-semibold" aria-live="polite">{rewards.length ? "You have a reward to use" : `${plural(left, "more stamp")} to your reward`}</p>
      {!off && <section className="mt-4 rounded-2xl border border-line bg-paper p-6 text-center"><h2 className="mb-4 font-medium">Show this at the counter</h2><div className="mx-auto w-52" role="img" aria-label="Your card's QR code" dangerouslySetInnerHTML={{ __html: svg }} /><p className="tnum mt-4 text-lg font-bold tracking-widest">{memberCodeDisplay(m.memberCode)}</p></section>}
      {!off && (apple || google) && <div className="mt-4 grid gap-2">{apple && <a href={`/card/${token}/apple`} className={buttonClass({ size: "lg" }, "bg-black hover:bg-ink")}>Add to Apple Wallet</a>}{google && <a href={`/card/${token}/google`} className={buttonClass({ size: "lg" }, "bg-[#1f1f1f] hover:bg-ink")}>Add to Google Wallet</a>}</div>}
      {rewards.length > 0 && <section className="mt-8"><h2 className="mb-3 text-lg font-bold">Your rewards</h2><ul className="space-y-2">{rewards.map((r) => <li key={r.id} className="rounded-panel bg-mango-tint p-4"><p className="font-semibold">{r.title}</p><p className="text-sm text-mango-ink">{r.expiresAt ? `Use by ${fmtDate(r.expiresAt, tz)}` : "Ready when you are"}</p></li>)}</ul></section>}
      <section className="mt-8"><h2 className="mb-3 text-lg font-bold">Recent visits</h2>{visits.length ? <ul className="divide-y divide-line rounded-panel border border-line">{visits.map((v) => <li key={v.id} className="flex justify-between gap-4 px-4 py-3"><span>{v.branch}</span><span className="text-soft">{fmtDate(v.occurredAt, tz)}</span></li>)}</ul> : <p className="text-soft">Your first stamp will show here.</p>}</section>
      <div className="mt-8 divide-y divide-line border-y border-line">
        <details className="py-4"><summary className="font-medium">How this card works</summary><div className="mt-2 space-y-2 text-[15px] text-soft"><p>{plural(p.stampsRequired, "stamp")} earn you: {p.rewardTitle}.{p.rewardDescription && ` ${p.rewardDescription}`}</p>{p.rewardEligibility && <p>{p.rewardEligibility}</p>}{p.stampExpiryDays && <p>Stamps expire {plural(p.stampExpiryDays, "day")} after your last visit.</p>}{p.terms && <p className="whitespace-pre-line">{p.terms}</p>}</div></details>
        {channels.length > 0 && <details className="py-4"><summary className="font-medium">Messages from {business.name}</summary><p className="mt-2 mb-4 text-[15px] text-soft">{MARKETING_WORDING}</p><ConsentToggles token={token} items={channels.map((c) => ({ channel: c, label: CHANNELS[c], on: mine[c] === true, needsEmail: c === "email" && !customer.email }))} /></details>}
        <details className="py-4"><summary className="font-medium">Your details and privacy</summary><div className="mt-2 space-y-4 text-[15px] text-soft"><p>{business.name} holds your name, phone number{customer.email && ", email"}{customer.birthday && ", birthday"} and visit history to run this card. Nobody else on Loopwise can see it. <a href="/privacy" className="font-medium text-leaf underline">Privacy policy</a></p>{customer.deletionRequestedAt ? <p className="text-ink">You asked to be deleted on {fmtDate(customer.deletionRequestedAt, tz)}. {business.name} has been told.</p> : <DeleteRequest token={token} business={business.name} />}</div></details>
      </div>
      <p className="mt-10 flex items-center justify-center gap-2 text-sm text-soft"><Mark className="h-4 text-bottle" />Loyalty card by Loopwise</p>
    </main>
  );
}
