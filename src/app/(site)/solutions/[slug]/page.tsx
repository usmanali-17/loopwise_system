import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LoyaltyCard } from "@/components/loyalty-card";
import { Cta, Screen, Wrap } from "@/components/site/parts";
import { LinkButton } from "@/components/ui";
import { INDUSTRIES } from "@/content/site";

export const generateStaticParams = () => INDUSTRIES.map(({ slug }) => ({ slug }));
export const dynamicParams = false;
export async function generateMetadata({ params }: PageProps<"/solutions/[slug]">): Promise<Metadata> {
  const { slug } = await params, i = INDUSTRIES.find((x) => x.slug === slug);
  return i ? { title: `Loyalty cards for ${i.name.toLowerCase()}`, description: i.intro, alternates: { canonical: `/solutions/${slug}` } } : {};
}
export default async function Solution({ params }: PageProps<"/solutions/[slug]">) {
  const { slug } = await params, i = INDUSTRIES.find((x) => x.slug === slug);
  if (!i) notFound();
  const [bg, fg, accent] = i.colors;
  return (<>
    <section style={{ background: bg, color: fg }}><Wrap className="grid items-center gap-12 py-16 sm:py-24 lg:grid-cols-[3fr_2fr] lg:gap-20"><div><p className="font-semibold">Loopwise for {i.name.toLowerCase()}</p><h1 className="display mt-3 text-[clamp(2.3rem,5.4vw,4.75rem)]">{i.headline}</h1><p className="mt-6 max-w-xl text-lg sm:text-xl">{i.intro}</p><div className="mt-9 flex flex-wrap gap-3"><Link href="/register" className="inline-flex h-13 items-center rounded-control px-6 font-semibold" style={{ background: fg, color: bg }}>Get started</Link><Link href="/demo" className="inline-flex h-13 items-center rounded-control border px-6 font-semibold" style={{ borderColor: fg }}>Book a demo</Link></div></div>
      <div className="rounded-2xl p-1.5" style={{ background: fg }}><LoyaltyCard business="Your business" stamps={Math.ceil(i.stamps / 2)} required={i.stamps} reward={i.reward} member="Ayesha" design={{ title: i.title, description: "", background: bg, foreground: fg, accent, icon: i.icon, fields: [] }} /></div></Wrap></section>
    <Wrap className="py-24"><p className="display max-w-4xl text-[clamp(1.7rem,3.4vw,2.9rem)]">{i.problem}</p><h2 className="mt-20 mb-8 text-2xl font-bold">Three things to try first</h2><div className="grid gap-10 border-t border-line pt-10 lg:grid-cols-3">{i.plays.map(([t, d]) => <section key={t}><h3 className="text-xl font-bold">{t}</h3><p className="mt-2 text-soft">{d}</p></section>)}</div><Screen name="overview" className="mt-20" /><p className="mt-14 flex flex-wrap items-center gap-x-6 gap-y-3 text-lg">See also {INDUSTRIES.filter((x) => x.slug !== slug).map((x) => <Link key={x.slug} href={`/solutions/${x.slug}`} className="font-semibold text-leaf hover:underline">{x.name}</Link>)}</p><LinkButton href="/pricing" variant="outline" className="mt-8">Compare plans</LinkButton></Wrap><Cta /></>);
}
