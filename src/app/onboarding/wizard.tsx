"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { finishOnboarding, saveOnboardingStep, uploadOnboardingLogo } from "@/app/actions/account";
import { DesignFields } from "@/components/design-fields";
import { LogoUpload } from "@/components/logo-upload";
import { LoyaltyCard } from "@/components/loyalty-card";
import type { ActionResult } from "@/lib/action-result";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { Field, Form, Submit } from "@/components/ui/form";
import { CATEGORIES, COUNTRIES, DEFAULT_DESIGN, REWARD_TYPES, type CardDesign, type StampIcon } from "@/lib/domain";
import { cn } from "@/lib/format";

const STEPS = ["Business", "Location", "Program", "Card design"];
const HEADINGS = ["Tell us about your business", "Where do customers visit you?", "What do customers earn?", "Make the card yours"];

export function Wizard({ initialStep, initial, phone }: { initialStep: number; initial: Record<string, string>; phone: string }) {
  const router = useRouter();
  const [step, setStep] = useState(initialStep), [d, setD] = useState<Record<string, string>>({ phone, ...initial });
  const [design, setDesign] = useState<CardDesign>({ ...DEFAULT_DESIGN, title: d.cardTitle ?? "", description: d.cardDescription ?? "", background: d.background ?? DEFAULT_DESIGN.background, foreground: d.foreground ?? DEFAULT_DESIGN.foreground, accent: d.accent ?? DEFAULT_DESIGN.accent, icon: (d.icon as StampIcon) ?? "ring", logoKey: d.logoKey || null });
  const save = async (data: Record<string, unknown>): Promise<ActionResult<unknown>> => {
    const r = await saveOnboardingStep({ step, data });
    if (!r.ok || step < 4) return r;
    return finishOnboarding({});
  };
  const required = Math.min(30, Math.max(1, Number(d.stampsRequired) || 8));
  const live = (k: string) => ({ name: k, defaultValue: d[k] ?? "", onChange: (e: { target: { value: string } }) => setD((s) => ({ ...s, [k]: e.target.value })) });
  return (
    <main className="mx-auto grid max-w-5xl gap-10 px-5 py-8 sm:px-8 lg:grid-cols-[1fr_22rem] lg:py-14">
      <div className="min-w-0">
        <ol className="mb-8 flex gap-2" aria-label="Progress">{STEPS.map((s, i) => <li key={s} className="flex-1" aria-current={i + 1 === step ? "step" : undefined}><div className={cn("h-1.5 rounded-full", i < step ? "bg-bottle" : "bg-line")} /><span className={cn("mt-2 block text-sm max-sm:sr-only", i + 1 === step ? "font-semibold" : "text-soft")}>{s}</span></li>)}</ol>
        <h1 className="mb-6 text-3xl font-bold tracking-tight">{HEADINGS[step - 1]}</h1>
        <Form key={step} action={save} build={(v) => { setD((s) => ({ ...s, ...(v as Record<string, string>) })); return step === 4 && !v.cardTitle ? { ...v, cardTitle: d.programName?.slice(0, 40) } : v; }} onSuccess={() => { if (step < 4) { setStep(step + 1); window.scrollTo(0, 0); } else router.replace("/app"); }}>
          {step === 1 && <>
            <Field label="Business name"><Input {...live("businessName")} autoComplete="organization" autoFocus /></Field>
            <Field label="Category"><Select {...live("category")}><option value="">Choose one</option>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Phone number"><Input {...live("phone")} type="tel" autoComplete="tel" /></Field>
            <Field label="Short description" optional><Textarea {...live("description")} rows={3} /></Field>
            <Field label="Website" optional><Input {...live("website")} inputMode="url" placeholder="yourcafe.pk" /></Field>
          </>}
          {step === 2 && <>
            <Field label="Country" hint="Sets your currency and time zone."><Select {...live("country")} defaultValue={d.country ?? "PK"}>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select></Field>
            <Field label="City"><Input {...live("city")} defaultValue={d.city ?? "Lahore"} autoComplete="address-level2" /></Field>
            <Field label="Address"><Input {...live("address")} autoComplete="street-address" /></Field>
            <Field label="Branch name" hint="You can add more branches later."><Input {...live("branchName")} defaultValue={d.branchName ?? "Main branch"} /></Field>
          </>}
          {step === 3 && <>
            <Field label="Program name"><Input {...live("programName")} placeholder="Coffee card" autoFocus /></Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Reward type"><Select {...live("rewardType")} defaultValue={d.rewardType ?? "free_item"}>{REWARD_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field label="Stamps needed" hint="Most cards use 6 to 10."><Input {...live("stampsRequired")} defaultValue={d.stampsRequired ?? "8"} type="number" min={1} max={30} inputMode="numeric" /></Field>
            </div>
            <Field label="Reward"><Input {...live("rewardTitle")} placeholder="Free coffee of your choice" /></Field>
            <Field label="Reward details" optional><Textarea {...live("rewardDescription")} rows={2} /></Field>
            <Field label="Terms and conditions" optional hint="For example: one stamp per visit, not exchangeable for cash."><Textarea {...live("terms")} rows={3} /></Field>
          </>}
          {step === 4 && <>
            <input type="hidden" name="icon" value={design.icon} /><input type="hidden" name="logoKey" value={design.logoKey ?? ""} />
            <LogoUpload value={design.logoKey ?? null} upload={uploadOnboardingLogo} onChange={(logoKey) => setDesign((x) => ({ ...x, logoKey }))} />
            <Field label="Card title"><Input name="cardTitle" maxLength={40} value={design.title} placeholder={d.programName} onChange={(e) => setDesign({ ...design, title: e.target.value })} /></Field>
            <Field label="Card description" optional><Input name="cardDescription" maxLength={120} value={design.description} onChange={(e) => setDesign({ ...design, description: e.target.value })} /></Field>
            <DesignFields design={design} onChange={setDesign} />
          </>}
          <div className="flex justify-between gap-3 pt-2">{step > 1 ? <Button variant="outline" onClick={() => setStep(step - 1)}>Back</Button> : <span />}<Submit>{step === 4 ? "Create my program" : "Continue"}</Submit></div>
        </Form>
      </div>
      <aside className="lg:pt-24"><div className="lg:sticky lg:top-8"><p className="mb-3 text-sm text-soft">What customers will see</p>
        <LoyaltyCard business={d.businessName || "Your business"} stamps={Math.min(3, required)} required={required} reward={d.rewardTitle || "Your reward"} member="Ayesha" design={{ ...design, title: design.title || d.programName || "Your card" }} /></div></aside>
    </main>
  );
}
