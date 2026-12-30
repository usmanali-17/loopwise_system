import type { Metadata } from "next";
import { Cta, Hero, Points, Screen, Wrap } from "@/components/site/parts";
import { FEATURES } from "@/content/site";

export const metadata: Metadata = { title: "Features", description: "Digital loyalty cards, customer profiles and segments, campaigns, branches and analytics.", alternates: { canonical: "/features" } };
export default function Features() {
  return (<><Hero title="Everything a regular needs to become one."><p>Five parts that share one set of customers, visits and rewards.</p><nav aria-label="On this page" className="mt-8 flex flex-wrap gap-2">{FEATURES.map((f) => <a key={f.slug} href={`#${f.slug}`} className="rounded-full border border-field px-4 py-2 text-[15px] font-medium text-ink hover:border-ink">{f.name}</a>)}</nav></Hero>
    <Wrap className="pb-24">{FEATURES.map((f) => <section key={f.slug} id={f.slug} className="scroll-mt-20 border-t border-line py-16 sm:py-24"><div className="grid gap-8 lg:grid-cols-2 lg:gap-16"><div><p className="font-semibold text-leaf">{f.name}</p><h2 className="display mt-2 text-[clamp(1.9rem,3.6vw,3.2rem)]">{f.headline}</h2></div><p className="text-lg text-soft lg:pt-8 sm:text-xl">{f.intro}</p></div><Screen name={f.screen} className="my-12" /><Points items={f.points} /></section>)}</Wrap><Cta /></>);
}
