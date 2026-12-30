import type { Metadata } from "next";
import { Cta, Hero, Wrap } from "@/components/site/parts";
import { LinkButton } from "@/components/ui";
import { JOURNEY } from "@/content/site";

export const metadata: Metadata = { title: "How it works", description: "Nine steps from setting up your business to bringing a customer back.", alternates: { canonical: "/how-it-works" } };
export default function How() {
  return (<><Hero title="Set up this afternoon. First stamp tonight." actions={<LinkButton href="/register" size="lg">Get started</LinkButton>}><p>You need a phone, a printer and an idea for a reward. No new till, scanner or app.</p></Hero>
    <Wrap className="pb-24 sm:pb-32"><ol>{JOURNEY.map(([t, d], i) => <li key={t} className="grid grid-cols-[4.5rem_1fr] gap-x-6 sm:grid-cols-[8rem_1fr] sm:gap-x-12"><div className="flex flex-col items-center"><span aria-hidden className="stamp-in grid size-18 shrink-0 place-items-center rounded-full bg-bottle text-2xl font-bold text-mango sm:size-24 sm:text-4xl">{i + 1}</span>{i < JOURNEY.length - 1 && <span aria-hidden className="w-1 flex-1 bg-line" />}</div><div className="pt-3 pb-14 sm:pt-6 sm:pb-20"><h2 className="text-2xl font-bold sm:text-4xl">{t}</h2><p className="mt-3 max-w-xl text-lg text-soft">{d}</p></div></li>)}</ol></Wrap><Cta /></>);
}
