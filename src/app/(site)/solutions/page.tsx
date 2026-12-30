import type { Metadata } from "next";
import Link from "next/link";
import { LoyaltyCard } from "@/components/loyalty-card";
import { Cta, Hero, Wrap } from "@/components/site/parts";
import { INDUSTRIES } from "@/content/site";

export const metadata: Metadata = { title: "Solutions", description: "How cafes, restaurants, bakeries, salons, fitness studios and shops use Loopwise.", alternates: { canonical: "/solutions" } };
export default function Solutions() {
  return (<><Hero title="Every trade has its own idea of a regular."><p>A coffee drinker comes daily. A salon client comes every six weeks. Set the card, the timing and the messages to match.</p></Hero>
    <Wrap className="pb-24"><ul className="grid gap-x-10 gap-y-16 md:grid-cols-2 lg:grid-cols-3">{INDUSTRIES.map((i) => <li key={i.slug} className="relative"><LoyaltyCard business={`Sample ${i.name.toLowerCase().replace(/ies$/, "y").replace(/s$/, "")}`} stamps={Math.floor(i.stamps / 2)} required={i.stamps} reward={i.reward} design={{ title: i.title, description: "", background: i.colors[0], foreground: i.colors[1], accent: i.colors[2], icon: i.icon, fields: [] }} /><h2 className="mt-6 text-2xl font-bold"><Link href={`/solutions/${i.slug}`} className="after:absolute after:inset-0 hover:text-leaf">{i.name}</Link></h2><p className="mt-2 text-soft">{i.intro}</p></li>)}</ul></Wrap><Cta /></>);
}
