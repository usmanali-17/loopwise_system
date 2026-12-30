import Link from "next/link";
import { HeroDemo } from "@/components/site/hero-demo";
import { Cta, Faq, Screen, Wrap } from "@/components/site/parts";
import { PreviewTabs } from "@/components/site/preview-tabs";
import { LinkButton, TextLink } from "@/components/ui";
import { FEATURES, INDUSTRIES, JOURNEY, PROBLEMS, SCREENS, faq, type ScreenKey } from "@/content/site";
import { siteCapabilities } from "@/server/site";

export default async function Home() {
  const questions = faq(await siteCapabilities());
  return (<>
    <Wrap className="pt-12 pb-12 sm:pt-20 sm:pb-16">
      <h1 className="display text-[clamp(2.75rem,8.4vw,7.6rem)] leading-[0.98]">Turn every visit into a reason to return.</h1>
      <div className="mt-8 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between"><p className="max-w-2xl text-lg text-soft sm:text-xl">Loopwise helps businesses build lasting customer relationships through digital loyalty cards, customer intelligence, and automated engagement.</p><div className="flex shrink-0 flex-wrap gap-3"><LinkButton href="/register" size="lg">Get Started</LinkButton><LinkButton href="/platform" size="lg" variant="outline">Explore the Platform</LinkButton></div></div>
    </Wrap>
    <section aria-label="Try the product" className="on-dark bg-bottle text-white"><Wrap className="py-14 sm:py-20"><HeroDemo /><p className="mt-10 text-sm text-white/70">A working demo with sample data. Nothing is saved.</p></Wrap></section>

    <Wrap className="grid gap-12 py-24 sm:py-32 lg:grid-cols-[2fr_3fr] lg:gap-20"><h2 className="display text-[clamp(2rem,4vw,3.5rem)] lg:sticky lg:top-28 lg:self-start">Good service is not enough to be remembered.</h2>
      <ul className="divide-y divide-line border-y border-line">{PROBLEMS.map(([t, d]) => <li key={t} className="py-7"><h3 className="text-xl font-bold sm:text-2xl">{t}</h3><p className="mt-2 max-w-2xl text-soft sm:text-lg">{d}</p></li>)}</ul></Wrap>

    <section className="bg-mango-tint"><Wrap className="py-24 sm:py-32"><div className="flex flex-wrap items-end justify-between gap-6"><h2 className="display max-w-3xl text-[clamp(2rem,4vw,3.5rem)]">From first scan to familiar face.</h2><TextLink href="/how-it-works" className="text-mango-ink">See each step</TextLink></div>
      <ol className="mt-14 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">{JOURNEY.map(([t, d], i) => <li key={t} className="flex gap-5"><span aria-hidden className="stamp-in grid size-14 shrink-0 place-items-center rounded-full bg-bottle text-xl font-bold text-mango">{i + 1}</span><div><h3 className="text-lg font-bold">{t}</h3><p className="mt-1 text-mango-ink">{d}</p></div></li>)}</ol></Wrap></section>

    <Wrap className="space-y-24 py-24 sm:space-y-32 sm:py-32">{FEATURES.slice(0, 3).map((f, i) => <section key={f.slug} className={`grid items-center gap-10 lg:gap-16 ${i % 2 ? "lg:grid-cols-[3fr_2fr]" : "lg:grid-cols-[2fr_3fr]"}`}><div className={i % 2 ? "lg:order-2" : ""}><h2 className="display text-[clamp(1.9rem,3.4vw,3rem)]">{f.headline}</h2><p className="mt-5 text-lg text-soft">{f.intro}</p><ul className="mt-7 space-y-3 border-t border-line pt-6">{f.points.map(([t]) => <li key={t} className="flex gap-3 font-medium"><span aria-hidden className="mt-1.5 size-3 shrink-0 rounded-full border-[3px] border-leaf" />{t}</li>)}</ul><TextLink href={`/features#${f.slug}`} className="mt-7 inline-block">More on {f.name.toLowerCase()}</TextLink></div><Screen name={f.screen} /></section>)}
      <div className="grid gap-12 border-t border-line pt-16 lg:grid-cols-2 lg:gap-16">{FEATURES.slice(3).map((f) => <section key={f.slug}><h2 className="display text-[clamp(1.7rem,2.6vw,2.4rem)]">{f.headline}</h2><p className="mt-4 text-lg text-soft">{f.intro}</p><TextLink href={`/features#${f.slug}`} className="mt-5 inline-block">More on {f.name.toLowerCase()}</TextLink></section>)}</div></Wrap>

    <section className="border-y border-line"><Wrap className="py-24 sm:py-28"><h2 className="display max-w-3xl text-[clamp(2rem,4vw,3.5rem)]">Made for places people walk into.</h2><ul className="mt-12 grid border-t border-line sm:grid-cols-2 sm:gap-x-12">{INDUSTRIES.map((i) => <li key={i.slug} className="border-b border-line"><Link href={`/solutions/${i.slug}`} className="group flex items-center gap-5 py-6"><span aria-hidden className="size-11 shrink-0 rounded-full border-[9px]" style={{ background: i.colors[0], borderColor: i.colors[2] }} /><span className="text-2xl font-bold group-hover:text-leaf">{i.name}</span><span className="ml-auto hidden text-right text-soft md:block">{i.stamps} stamps: {i.reward.toLowerCase().replace(/^rs/, "Rs")}</span></Link></li>)}</ul></Wrap></section>

    <Wrap className="py-24 sm:py-32"><h2 className="display mb-12 max-w-3xl text-[clamp(2rem,4vw,3.5rem)]">Look around before you sign up.</h2><PreviewTabs screens={Object.fromEntries(Object.keys(SCREENS).map((k) => [k, <Screen key={k} name={k as ScreenKey} />])) as Record<ScreenKey, React.ReactNode>} /></Wrap>

    <section className="bg-mist"><Wrap className="grid gap-10 py-20 sm:py-24 lg:grid-cols-[3fr_2fr] lg:items-end"><h2 className="display text-[clamp(2rem,4vw,3.5rem)]">A busy month should not cost you more.</h2><div><p className="text-lg text-soft">Loopwise is a subscription. We never charge for a stamp, a scan, a visit or a card update.</p><LinkButton href="/pricing" className="mt-6">Compare plans</LinkButton></div></Wrap></section>
    <Wrap className="grid gap-10 py-24 sm:py-32 lg:grid-cols-[2fr_3fr] lg:gap-20"><h2 className="display text-[clamp(2rem,4vw,3.5rem)]">Questions owners ask us</h2><Faq items={questions} /></Wrap>
    <Cta />
  </>);
}
