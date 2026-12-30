import Image from "next/image";
import type { ReactNode } from "react";
import { LinkButton } from "@/components/ui";
import { SCREENS, type ScreenKey } from "@/content/site";
import { cn } from "@/lib/format";

export const Wrap = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cn("mx-auto w-full max-w-[84rem] px-5 sm:px-8 lg:px-12", className)}>{children}</div>;
export const Hero = ({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) => <Wrap className="pt-14 pb-14 sm:pt-24 sm:pb-20"><h1 className="display max-w-5xl text-[clamp(2.4rem,6.2vw,5.25rem)]">{title}</h1><div className="mt-7 max-w-2xl text-lg text-soft sm:text-xl">{children}</div>{actions && <div className="mt-9 flex flex-wrap gap-3">{actions}</div>}</Wrap>;
/** A real screen from the product, filled with sample data and labelled as such. */
export const Screen = ({ name, priority, className }: { name: ScreenKey; priority?: boolean; className?: string }) => (
  <figure className={className}><div className="overflow-hidden rounded-panel border border-line bg-mist"><Image src={`/screens/${name}.png`} alt={`Loopwise ${SCREENS[name][0].toLowerCase()} screen. ${SCREENS[name][1]}`} width={2560} height={1640} priority={priority} sizes="(min-width: 1024px) 60vw, 100vw" className="aspect-[4/3] w-full object-cover object-left-top sm:aspect-[2560/1640]" /></div><figcaption className="mt-2.5 text-sm text-soft">Product screen with sample data</figcaption></figure>
);
export const Cta = ({ title = "Your next regular is already at the counter." }: { title?: string }) => (
  <section className="on-dark bg-bottle text-white"><Wrap className="flex flex-col items-start gap-9 py-20 sm:py-28 lg:flex-row lg:items-end lg:justify-between"><h2 className="display max-w-3xl text-[clamp(2rem,4.6vw,4rem)]">{title}</h2><div className="flex shrink-0 flex-wrap gap-3"><LinkButton href="/register" variant="accent" size="lg">Get started</LinkButton><LinkButton href="/demo" size="lg" className="border border-white/50 bg-transparent hover:bg-white/10">Book a demo</LinkButton></div></Wrap></section>
);
export const Faq = ({ items }: { items: [string, string][] }) => <div className="divide-y divide-line border-y border-line">{items.map(([q, a]) => <details key={q} className="group"><summary className="flex list-none items-center justify-between gap-6 py-5 text-lg font-semibold [&::-webkit-details-marker]:hidden">{q}<svg viewBox="0 0 20 20" aria-hidden className="size-5 shrink-0 text-leaf"><path d="M3 10h14" stroke="currentColor" strokeWidth="2.5" /><path d="M10 3v14" stroke="currentColor" strokeWidth="2.5" className="group-open:hidden" /></svg></summary><p className="max-w-3xl pb-6 text-soft">{a}</p></details>)}</div>;
export const Points = ({ items }: { items: [string, string][] }) => <dl className="grid gap-x-10 gap-y-7 sm:grid-cols-2">{items.map(([t, d]) => <div key={t}><dt className="font-semibold">{t}</dt><dd className="mt-1 text-soft">{d}</dd></div>)}</dl>;
