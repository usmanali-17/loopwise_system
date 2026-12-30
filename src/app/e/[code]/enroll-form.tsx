"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { enrollCustomer } from "@/app/actions/public";
import { Input } from "@/components/ui";
import { Check, Field, FieldError, Form, Submit } from "@/components/ui/form";
import { CHANNELS, type Channel } from "@/lib/domain";

const FIELD: Record<Channel, string> = { email: "consentEmail", sms: "consentSms", whatsapp: "consentWhatsapp", wallet: "consentWallet" };
export function EnrollForm({ code, branchId, business, channels, privacy, marketing }: { code: string; branchId: string | null; business: string; channels: Channel[]; privacy: string; marketing: string }) {
  const router = useRouter(), [existing, setExisting] = useState<{ sentTo: string | null } | null>(null);
  if (existing) return (
    <div role="status" className="rounded-panel bg-leaf-tint p-5"><h2 className="text-lg font-bold">You are already a member</h2>
      <p className="mt-1">{existing.sentTo ? `We sent your card link to ${existing.sentTo}.` : "We have no email address for you, so we cannot send the link."} You can also give your phone number at the counter and staff will find your card.</p></div>
  );
  return (
    <Form action={enrollCustomer} extra={{ code, branchId }} onSuccess={(r) => { if (r.kind === "created") router.replace(`/card/${r.cardToken}`); else setExisting({ sentTo: r.sentTo }); }}>
      <Field label="Your name"><Input name="name" autoComplete="name" /></Field>
      <Field label="Phone number"><Input name="phone" type="tel" autoComplete="tel" placeholder="0300 1234567" /></Field>
      <Field label="Email" optional hint="We send your card link here, so you can always find it."><Input name="email" type="email" autoComplete="email" /></Field>
      <Field label="Birthday" optional><Input name="birthday" type="date" autoComplete="bday" /></Field>
      <fieldset className="space-y-3 rounded-panel bg-mist p-4"><legend className="sr-only">Offers</legend><p className="text-[15px]"><b>Hear from {business}?</b> <span className="text-soft">{marketing}</span></p>{channels.map((c) => <Check key={c} name={FIELD[c]} label={CHANNELS[c]} />)}</fieldset>
      <div><Check name="privacy" label={<>{privacy} <Link href="/privacy" target="_blank" className="font-medium text-leaf underline">Read it</Link></>} /><FieldError name="privacy" /></div>
      <Submit size="lg" className="w-full" busy="Creating your card…">Get my card</Submit>
    </Form>
  );
}
