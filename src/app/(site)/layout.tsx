import Link from "next/link";
import { Logo } from "@/components/brand";
import { SiteHeader } from "@/components/site/header";
import { Wrap } from "@/components/site/parts";
import { FEATURES, INDUSTRIES } from "@/content/site";
import { siteContact } from "@/server/site";

export const revalidate = 300;
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const c = await siteContact(), social = ([["Instagram", c.instagram], ["LinkedIn", c.linkedin], ["X", c.x]] as const).filter((s) => s[1]);
  const groups: [string, [string, string][]][] = [
    ["Product", [["Platform", "/platform"], ...FEATURES.map((f): [string, string] => [f.name, `/features#${f.slug}`]), ["Pricing", "/pricing"]]], ["Solutions", INDUSTRIES.map((i) => [i.name, `/solutions/${i.slug}`])],
    ["Company", [["How it works", "/how-it-works"], ["Resources", "/resources"], ["Book a demo", "/demo"], ["Contact", "/contact"], ["Login", "/login"]]], ["Legal", [["Privacy policy", "/privacy"], ["Terms of service", "/terms"]]],
  ];
  return (
    <><SiteHeader /><main id="main">{children}</main>
      <footer className="border-t border-line bg-paper"><Wrap className="py-14"><div className="grid gap-10 lg:grid-cols-[1.4fr_3fr]"><div><Logo /><p className="mt-4 max-w-xs text-soft">Digital loyalty for local businesses. Starting in Lahore.</p><address className="mt-5 space-y-1 not-italic">{c.email && <p><a className="font-medium hover:underline" href={`mailto:${c.email}`}>{c.email}</a></p>}{c.phone && <p><a className="font-medium hover:underline" href={`tel:${c.phone}`}>{c.phone}</a></p>}{c.address && <p className="text-soft">{c.address}</p>}</address>{social.length > 0 && <ul className="mt-5 flex gap-4">{social.map(([l, h]) => <li key={l}><a className="font-medium hover:underline" href={h!} rel="noopener" target="_blank">{l}</a></li>)}</ul>}</div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">{groups.map(([g, links]) => <nav key={g} aria-label={g}><h2 className="mb-3 font-semibold">{g}</h2><ul className="space-y-1">{links.map(([l, h]) => <li key={l}><Link href={h} className="inline-block py-1 text-soft hover:text-ink">{l}</Link></li>)}</ul></nav>)}</div></div>
        <p className="mt-14 text-sm text-soft">© {new Date().getFullYear()} {c.legalName ?? "Loopwise"}</p></Wrap></footer></>
  );
}
