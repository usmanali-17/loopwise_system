import type { Metadata } from "next";
import { LeadForm } from "@/components/site/lead-form";
import { Wrap } from "@/components/site/parts";
import { siteContact } from "@/server/site";

export const metadata: Metadata = { title: "Contact", description: "Ask about plans, several locations, or help with your account.", alternates: { canonical: "/contact" } };
export default async function Contact() {
  const c = await siteContact();
  return <Wrap className="grid gap-14 py-16 sm:py-24 lg:grid-cols-2 lg:gap-24"><div><h1 className="display text-[clamp(2.3rem,5vw,4.25rem)]">Talk to us.</h1><p className="mt-6 text-xl text-soft">Ask about plans, several locations, or help with your account.</p><address className="mt-8 space-y-2 text-lg not-italic">{c.email && <p><a className="font-semibold text-leaf hover:underline" href={`mailto:${c.email}`}>{c.email}</a></p>}{c.phone && <p><a className="font-semibold text-leaf hover:underline" href={`tel:${c.phone}`}>{c.phone}</a></p>}{c.address && <p>{c.address}</p>}</address><p className="mt-8 text-soft">Do you have a loyalty card and a question about it? The business that gave it to you can help, because they manage their own customers.</p></div><LeadForm kind="sales" /></Wrap>;
}
