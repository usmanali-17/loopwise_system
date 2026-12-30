import type { Metadata } from "next";
import { LeadForm } from "@/components/site/lead-form";
import { Wrap } from "@/components/site/parts";

export const metadata: Metadata = { title: "Book a demo", description: "See Loopwise with a card made for your business.", alternates: { canonical: "/demo" } };
export default function Demo() {
  return <Wrap className="grid gap-14 py-16 sm:py-24 lg:grid-cols-2 lg:gap-24"><div><h1 className="display text-[clamp(2.3rem,5vw,4.25rem)]">See it with your own card.</h1><p className="mt-6 text-xl text-soft">Tell us a little about your business. In the demo we will:</p><ul className="mt-6 space-y-4 text-lg"><li>Set up a card with your reward and colours.</li><li>Enrol with your phone and take a stamp, as a customer would.</li><li>Go through the dashboard and answer your questions.</li></ul></div><LeadForm kind="demo" /></Wrap>;
}
