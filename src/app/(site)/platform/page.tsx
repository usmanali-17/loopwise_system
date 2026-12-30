import type { Metadata } from "next";
import { LoyaltyCard } from "@/components/loyalty-card";
import { Cta, Hero, Screen, Wrap } from "@/components/site/parts";
import { Badge, LinkButton } from "@/components/ui";
import { siteCapabilities } from "@/server/site";

export const metadata: Metadata = { title: "Platform", description: "One platform for the owner, the counter and the customer. See how the parts of Loopwise fit together.", alternates: { canonical: "/platform" } };
export default async function Platform() {
  const c = await siteCapabilities(), channels: [string, boolean, string][] = [["Web card", true, "Opens in any phone browser, straight after sign-up."], ["Apple Wallet", c.apple, "The card sits beside bank cards and boarding passes, and updates itself."], ["Google Wallet", c.google, "Saved to the customer’s Google account and updated after every visit."], ["Email", true, "Campaigns and automations, with one-click unsubscribe."], ["WhatsApp", c.whatsapp, "Uses templates approved by Meta, through the official API."], ["SMS", c.sms, "Short reminders for customers who chose text messages."]];
  return (<>
    <Hero title="The owner, the counter and the customer, on the same page." actions={<><LinkButton href="/register" size="lg">Get started</LinkButton><LinkButton href="/demo" size="lg" variant="outline">Book a demo</LinkButton></>}><p>A stamp added at the counter changes the customer’s card, the reward balance and your dashboard at the same moment, because there is only one record of it.</p></Hero>
    <Wrap><Screen name="overview" priority /></Wrap>
    <Wrap className="py-24 sm:py-32"><div className="grid gap-14 lg:grid-cols-3 lg:gap-10">
      <section><h2 className="display text-3xl">For the owner</h2><p className="mt-4 text-soft">A dashboard that answers three questions. Are people coming back? Who has stopped? What should I do about it?</p><ul className="mt-5 space-y-2"><li>Programs and card design</li><li>Customers and segments</li><li>Campaigns and automations</li><li>Branches, team and permissions</li><li>Analytics and exports</li></ul></section>
      <section><h2 className="display text-3xl">For the counter</h2><p className="mt-4 text-soft">One screen on any phone. Staff scan the card, see the name and the stamps, and confirm. If a customer forgot their phone, a number is enough.</p><ul className="mt-5 space-y-2"><li>Works in the browser</li><li>Camera scan or manual search</li><li>Blocks repeat stamps</li><li>Redeems rewards on the spot</li><li>Shows only what staff need</li></ul></section>
      <section><h2 className="display text-3xl">For the customer</h2><p className="mt-4 text-soft">A card with their progress on it. Nothing to install or remember.</p><LoyaltyCard className="mt-6" business="Sample salon" stamps={4} required={6} reward="Free wash and blow-dry" member="Hina" design={{ title: "Salon card", description: "", background: "#14171C", foreground: "#FFFFFF", accent: "#8FD6C1", icon: "scissors", fields: [] }} /></section></div></Wrap>
    <section className="bg-mist"><Wrap className="py-24"><h2 className="display max-w-3xl text-[clamp(2rem,4vw,3.25rem)]">Where cards and messages go</h2><p className="mt-4 max-w-2xl text-lg text-soft">This list shows what is running today and what is still being connected.</p><ul className="mt-10 divide-y divide-line border-y border-line">{channels.map(([n, on, d]) => <li key={n} className="grid gap-1 py-5 sm:grid-cols-[12rem_1fr_auto] sm:items-center sm:gap-6"><h3 className="text-lg font-bold">{n}</h3><p className="text-soft">{d}</p><span><Badge tone={on ? "good" : "warn"}>{on ? "Available" : "Being connected"}</Badge></span></li>)}</ul></Wrap></section>
    <Cta />
  </>);
}
