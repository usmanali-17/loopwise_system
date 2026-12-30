"use client";
import { useState } from "react";
import { submitLead } from "@/app/actions/public";
import { Input, Select, Textarea } from "@/components/ui";
import { Field, Form, Submit } from "@/components/ui/form";
import { CATEGORIES } from "@/lib/domain";

export function LeadForm({ kind }: { kind: "demo" | "sales" }) {
  const [done, setDone] = useState(false);
  if (done) return <div role="status" className="rounded-panel bg-leaf-tint p-6"><h2 className="text-xl font-bold">We have your message</h2><p className="mt-2">{kind === "demo" ? "We will write to you to agree a time." : "We will reply by email."}</p></div>;
  return (
    <Form action={submitLead} extra={{ kind }} onSuccess={() => setDone(true)}>
      <div className="grid gap-5 sm:grid-cols-2"><Field label="Your name"><Input name="name" autoComplete="name" /></Field><Field label="Business name"><Input name="company" autoComplete="organization" /></Field><Field label="Email"><Input name="email" type="email" autoComplete="email" /></Field><Field label="Phone" optional><Input name="phone" type="tel" autoComplete="tel" /></Field>
        <Field label="Type of business" optional><Select name="category" defaultValue=""><option value="">Choose one</option>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field><Field label="Locations" optional><Select name="locations" defaultValue=""><option value="">Choose one</option><option>1</option><option>2 to 5</option><option>6 to 20</option><option>More than 20</option></Select></Field></div>
      <Field label={kind === "demo" ? "Anything you would like to see" : "How can we help?"} optional><Textarea name="message" rows={5} maxLength={2000} /></Field>
      <div className="absolute left-[-9999px]" aria-hidden><label>Leave this empty<input name="company_url" tabIndex={-1} autoComplete="off" /></label></div>
      <Submit size="lg" busy="Sending…">{kind === "demo" ? "Request a demo" : "Send message"}</Submit><p className="text-sm text-soft">We use these details only to answer you.</p>
    </Form>
  );
}
