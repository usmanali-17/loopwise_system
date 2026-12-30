import type { Metadata } from "next";
import Link from "next/link";
import { Cta, Faq, Hero, Wrap } from "@/components/site/parts";
import { GUIDES } from "@/content/guides";
import { faq } from "@/content/site";
import { siteCapabilities } from "@/server/site";

export const metadata: Metadata = { title: "Resources", description: "Short, practical guides to running a loyalty program, and answers to common questions.", alternates: { canonical: "/resources" } };
export default async function Resources() {
  return (<><Hero title="Practical advice for people who run a counter."><p>Short guides. No sign-up needed.</p></Hero><Wrap className="pb-24"><ul className="border-t border-line">{GUIDES.map((g) => <li key={g.slug} className="relative grid gap-2 border-b border-line py-9 lg:grid-cols-[3fr_2fr_auto] lg:items-baseline lg:gap-10"><h2 className="text-2xl font-bold sm:text-3xl"><Link href={`/resources/${g.slug}`} className="after:absolute after:inset-0 hover:text-leaf">{g.title}</Link></h2><p className="text-soft">{g.summary}</p><p className="text-sm text-soft">{g.minutes} minutes</p></li>)}</ul><section id="faq" className="scroll-mt-24 pt-24"><h2 className="display mb-10 text-4xl">Questions and answers</h2><Faq items={faq(await siteCapabilities())} /></section></Wrap><Cta /></>);
}
