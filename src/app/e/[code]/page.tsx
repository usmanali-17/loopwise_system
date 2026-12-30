import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Mark } from "@/components/brand";
import { LoyaltyCard } from "@/components/loyalty-card";
import { LinkButton } from "@/components/ui";
import { CHANNELS, type Channel } from "@/lib/domain";
import { plural } from "@/lib/format";
import { channelReady } from "@/server/messaging/providers";
import { MARKETING_WORDING, PRIVACY_WORDING, getCard, getEnrollmentProgram } from "@/server/services/enrollment";
import { EnrollForm } from "./enroll-form";

export async function generateMetadata({ params }: PageProps<"/e/[code]">): Promise<Metadata> {
  const found = await getEnrollmentProgram((await params).code);
  return { title: found ? { absolute: `${found.business.name} loyalty card` } : "Loyalty card", robots: { index: false } };
}
export default async function Enroll({ params, searchParams }: PageProps<"/e/[code]">) {
  const { code } = await params, { b } = await searchParams, found = await getEnrollmentProgram(code);
  if (!found) notFound();
  const { program: p, business, open } = found;
  // The same phone comes back to the same card without typing anything again.
  const mine = (await cookies()).get(`lw_card_${p.enrollCode.toUpperCase()}`)?.value, card = mine ? await getCard(mine) : null;
  const channels = (Object.keys(CHANNELS) as Channel[]).filter((c) => c === "email" || channelReady(c));
  return (
    <main className="mx-auto w-full max-w-md px-4 py-6">
      <LoyaltyCard design={p.design} business={business.name} stamps={card?.membership.currentStamps ?? 0} required={p.stampsRequired} reward={p.rewardTitle} member={card?.customer.name} />
      {card ? <section className="mt-7"><h1 className="text-2xl font-bold tracking-tight">You already have this card</h1><p className="mt-2 mb-6 text-soft">Open it and show the code at the counter.</p><LinkButton size="lg" className="w-full" href={`/card/${mine}`}>Open my card</LinkButton></section>
        : !open ? <section className="mt-7"><h1 className="text-2xl font-bold tracking-tight">Not open for new members</h1><p className="mt-2 text-soft">{business.name} is not accepting new cards right now. Ask at the counter.</p></section>
        : <section className="mt-7"><h1 className="text-2xl font-bold tracking-tight">Get your {business.name} card</h1><p className="mt-2 mb-6 text-soft">{plural(p.stampsRequired, "stamp")} earn you: {p.rewardTitle}. No app and no password.</p>
          <EnrollForm code={p.enrollCode} branchId={typeof b === "string" ? b : null} business={business.name} channels={channels} privacy={PRIVACY_WORDING} marketing={MARKETING_WORDING} />
          {(p.terms || p.rewardEligibility) && <details className="mt-6 text-[15px]"><summary className="font-medium">Program terms</summary><p className="mt-2 whitespace-pre-line text-soft">{[p.rewardEligibility, p.terms].filter(Boolean).join("\n\n")}</p></details>}</section>}
      <p className="mt-10 flex items-center justify-center gap-2 text-sm text-soft"><Mark className="h-4 text-bottle" />Loyalty card by Loopwise</p>
    </main>
  );
}
