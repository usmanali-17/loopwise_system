import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Cta, Wrap } from "@/components/site/parts";
import { TextLink } from "@/components/ui";
import { GUIDES } from "@/content/guides";

export const generateStaticParams = () => GUIDES.map(({ slug }) => ({ slug }));
export const dynamicParams = false;
export async function generateMetadata({ params }: PageProps<"/resources/[slug]">): Promise<Metadata> {
  const { slug } = await params, g = GUIDES.find((x) => x.slug === slug);
  return g ? { title: g.title, description: g.summary, alternates: { canonical: `/resources/${slug}` } } : {};
}
export default async function Guide({ params }: PageProps<"/resources/[slug]">) {
  const { slug } = await params, at = GUIDES.findIndex((x) => x.slug === slug), g = GUIDES[at];
  if (!g) notFound();
  const next = GUIDES[(at + 1) % GUIDES.length]!;
  return (<><Wrap className="py-16 sm:py-24"><article className="mx-auto max-w-2xl"><TextLink href="/resources">All resources</TextLink><h1 className="display mt-6 text-[clamp(2.1rem,4.6vw,3.5rem)]">{g.title}</h1><p className="mt-5 text-xl text-soft">{g.summary}</p>{g.sections.map((s) => <section key={s.heading} className="mt-12"><h2 className="text-2xl font-bold">{s.heading}</h2>{s.body.map((p) => <p key={p} className="mt-4 text-lg leading-relaxed">{p}</p>)}{s.list && <ul className="mt-5 list-disc space-y-2 pl-6 text-lg marker:text-leaf">{s.list.map((l) => <li key={l}>{l}</li>)}</ul>}</section>)}<p className="mt-16 border-t border-line pt-6 text-lg">Next: <TextLink href={`/resources/${next.slug}`}>{next.title}</TextLink></p></article></Wrap><Cta /></>);
}
