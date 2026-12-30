"use client";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { saveProgram, uploadBusinessLogo } from "@/app/actions/merchant";
import { DesignFields } from "@/components/design-fields";
import { LogoUpload } from "@/components/logo-upload";
import { LoyaltyCard } from "@/components/loyalty-card";
import { Button, Input, Panel, Select, Textarea } from "@/components/ui";
import { Check, Field, FieldError, Form, Submit } from "@/components/ui/form";
import { DEFAULT_DESIGN, REWARD_TYPES, type CardDesign } from "@/lib/domain";
import { cn } from "@/lib/format";
import { stampStripSvg } from "@/lib/stamps";

export type ProgramValues = { name: string; description: string | null; type: string; stampsRequired: number; rewardType: string; rewardTitle: string; rewardDescription: string | null; rewardEligibility: string | null; rewardExpiryDays: number | null; stampExpiryDays: number | null; minMinutesBetweenVisits: number; maxVisitsPerDay: number; maxStampsPerVisit: number; terms: string | null; allBranches: boolean; branchIds: string[]; design: CardDesign };
const PREVIEWS = { web: "Web card", apple: "Apple Wallet", google: "Google Wallet" } as const;

export function ProgramForm({ id, business, businessLogo, branches, initial }: { id: string | null; business: string; businessLogo: string | null; branches: { id: string; name: string }[]; initial?: ProgramValues }) {
  const p = initial;
  const [design, setDesign] = useState<CardDesign>(p?.design ?? { ...DEFAULT_DESIGN, title: "", logoKey: businessLogo });
  const [required, setRequired] = useState(p?.stampsRequired ?? 8), [reward, setReward] = useState(p?.rewardTitle ?? ""), [all, setAll] = useState(p?.allBranches ?? true), [view, setView] = useState<keyof typeof PREVIEWS>("web");
  const n = Math.min(30, Math.max(1, required || 1)), shown = { ...design, title: design.title || "Card title" };
  return (
    <Form action={saveProgram} className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]" redirectTo={(pid) => `/app/programs/${pid}`} success={id ? "Program saved" : "Draft created"}
      build={(v) => ({ id, program: { ...v, allBranches: all, branchIds: all ? [] : v.branchIds, design: { ...design } } })}>
      <div className="min-w-0 space-y-6">
        <Panel title="Program"><div className="space-y-5">
          <Field label="Name" name="program.name"><Input name="name" defaultValue={p?.name} placeholder="Coffee card" /></Field>
          <Field label="Description" name="program.description" optional><Textarea name="description" rows={2} defaultValue={p?.description ?? ""} /></Field>
          <div className="grid gap-5 sm:grid-cols-2"><Field label="One stamp is given for" name="program.type"><Select name="type" defaultValue={p?.type ?? "visit"}><option value="visit">A visit</option><option value="purchase">A qualifying purchase</option></Select></Field><Field label="Stamps needed" name="program.stampsRequired"><Input name="stampsRequired" type="number" min={1} max={30} value={required || ""} onChange={(e) => setRequired(Number(e.target.value))} /></Field></div>
        </div></Panel>
        <Panel title="Reward"><div className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2"><Field label="Type" name="program.rewardType"><Select name="rewardType" defaultValue={p?.rewardType ?? "free_item"}>{REWARD_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field><Field label="Reward" name="program.rewardTitle"><Input name="rewardTitle" value={reward} onChange={(e) => setReward(e.target.value)} placeholder="Free coffee" /></Field></div>
          <Field label="Details" name="program.rewardDescription" optional><Textarea name="rewardDescription" rows={2} defaultValue={p?.rewardDescription ?? ""} /></Field>
          <Field label="Who can use it, and when" name="program.rewardEligibility" optional hint="Shown on the card. For example: weekdays only, any size."><Input name="rewardEligibility" defaultValue={p?.rewardEligibility ?? ""} /></Field>
          <div className="grid gap-5 sm:grid-cols-2"><Field label="Reward expires after (days)" name="program.rewardExpiryDays" optional hint="Leave empty for no expiry."><Input name="rewardExpiryDays" type="number" min={1} defaultValue={p?.rewardExpiryDays ?? ""} /></Field><Field label="Stamps expire after (days)" name="program.stampExpiryDays" optional hint="Counted from the last visit."><Input name="stampExpiryDays" type="number" min={7} defaultValue={p?.stampExpiryDays ?? ""} /></Field></div>
          <Field label="Terms and conditions" name="program.terms" optional><Textarea name="terms" rows={4} defaultValue={p?.terms ?? ""} /></Field>
        </div></Panel>
        <Panel title="Stamp rules"><div className="grid gap-5 sm:grid-cols-3">
          <Field label="Wait between visits" name="program.minMinutesBetweenVisits"><Select name="minMinutesBetweenVisits" defaultValue={p?.minMinutesBetweenVisits ?? 240}>{([[0, "No wait"], [30, "30 minutes"], [60, "1 hour"], [240, "4 hours"], [720, "12 hours"], [1200, "20 hours"], [10080, "7 days"]] as const).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          <Field label="Visits a day" name="program.maxVisitsPerDay"><Input name="maxVisitsPerDay" type="number" min={1} max={20} defaultValue={p?.maxVisitsPerDay ?? 1} /></Field><Field label="Stamps per visit, at most" name="program.maxStampsPerVisit"><Input name="maxStampsPerVisit" type="number" min={1} max={10} defaultValue={p?.maxStampsPerVisit ?? 1} /></Field>
        </div><p className="mt-4 text-sm text-soft">These limits are checked on the server for every stamp, so they hold on every phone and branch.</p></Panel>
        <Panel title="Branches"><Check label="Available at every branch" hint="Including branches you add later." checked={all} onChange={(e) => setAll(e.target.checked)} />{!all && <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2">{branches.map((b) => <Check key={b.id} name="branchIds[]" value={b.id} label={b.name} defaultChecked={p?.branchIds.includes(b.id)} />)}</div>}<FieldError name="program.branchIds" /></Panel>
        <Panel title="Card design"><div className="space-y-5">
          <LogoUpload value={design.logoKey ?? null} upload={uploadBusinessLogo} onChange={(logoKey) => setDesign((d) => ({ ...d, logoKey }))} />
          <Field label="Card title" name="program.design.title"><Input maxLength={40} value={design.title} onChange={(e) => setDesign({ ...design, title: e.target.value })} /></Field>
          <Field label="Card description" name="program.design.description" optional hint="Shown on the web card."><Input maxLength={120} value={design.description} onChange={(e) => setDesign({ ...design, description: e.target.value })} /></Field>
          <DesignFields design={design} onChange={setDesign} />
          <fieldset><legend className="text-[15px] font-medium">Extra fields <span className="font-normal text-soft">(up to three)</span></legend>
            {design.fields.map((f, i) => { const upd = (patch: Partial<typeof f>) => setDesign({ ...design, fields: design.fields.map((x, j) => (j === i ? { ...x, ...patch } : x)) }); return <div key={i} className="mt-2 flex gap-2"><Input aria-label={`Field ${i + 1} label`} maxLength={24} placeholder="Hours" value={f.label} onChange={(e) => upd({ label: e.target.value })} className="w-2/5" /><Input aria-label={`Field ${i + 1} value`} maxLength={80} placeholder="8am to midnight" value={f.value} onChange={(e) => upd({ value: e.target.value })} /><Button variant="ghost" aria-label={`Remove field ${i + 1}`} className="w-11 px-0" onClick={() => setDesign({ ...design, fields: design.fields.filter((_, j) => j !== i) })}><X aria-hidden className="size-4" /></Button></div>; })}
            {["0.label", "0.value", "1.label", "1.value", "2.label", "2.value"].map((k) => <FieldError key={k} name={`program.design.fields.${k}`} />)}
            {design.fields.length < 3 && <Button size="sm" variant="outline" className="mt-3" onClick={() => setDesign({ ...design, fields: [...design.fields, { label: "", value: "" }] })}><Plus aria-hidden className="size-4" />Add a field</Button>}</fieldset>
        </div></Panel>
        <Submit>{id ? "Save changes" : "Create draft"}</Submit>
      </div>
      <aside className="lg:sticky lg:top-24">
        <div role="tablist" aria-label="Preview" className="mb-3 flex gap-1 rounded-control bg-line p-1">{Object.entries(PREVIEWS).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k as keyof typeof PREVIEWS)} className={cn("flex-1 rounded-[5px] py-1.5 text-sm font-medium text-soft", view === k && "bg-paper text-ink")}>{l}</button>)}</div>
        {view === "web" ? <LoyaltyCard design={shown} business={business} stamps={Math.min(3, n)} required={n} reward={reward || "Your reward"} member="Ayesha" /> : <WalletPreview kind={view} design={shown} business={business} stamps={Math.min(3, n)} required={n} reward={reward || "Your reward"} />}
        <p className="mt-3 text-sm text-soft">{view === "web" ? "Shown exactly as customers see it." : `${PREVIEWS[view]} controls the final layout, so spacing and type may differ a little.`}</p>
      </aside>
    </Form>
  );
}
function WalletPreview({ kind, design: d, business, stamps, required, reward }: { kind: "apple" | "google"; design: CardDesign; business: string; stamps: number; required: number; reward: string }) {
  const [w, h] = kind === "apple" ? [375, 144] : [375, 122];
  // eslint-disable-next-line @next/next/no-img-element -- generated inline SVG, the same drawing the server sends to the wallet
  const strip = <img alt="" className="w-full" src={`data:image/svg+xml,${encodeURIComponent(stampStripSvg(d, stamps, required, w, h))}`} />;
  const cell = (label: string, value: string, right = false) => <div className={right ? "text-right" : ""}><p className="text-xs font-semibold" style={{ color: d.accent }}>{label}</p><p className="font-medium">{value}</p></div>;
  const qr = <div className="mx-auto grid size-28 place-items-center rounded-lg bg-white text-center text-xs text-ink">Customer&apos;s QR code</div>;
  return kind === "apple" ? <div className="overflow-hidden rounded-xl" style={{ background: d.background, color: d.foreground }}><div className="flex items-center justify-between p-3.5"><p className="font-semibold">{d.title}</p>{cell("STAMPS", `${stamps}/${required}`, true)}</div>{strip}<div className="flex justify-between gap-4 p-3.5">{cell("REWARD", reward)}{cell("MEMBER", "Ayesha", true)}</div>{d.fields.length > 0 && <div className="flex gap-6 px-3.5 pb-3">{d.fields.map((f, i) => <div key={i}>{cell(f.label.toUpperCase(), f.value)}</div>)}</div>}<div className="p-5">{qr}</div></div>
    : <div className="overflow-hidden rounded-3xl" style={{ background: d.background, color: d.foreground }}><div className="p-5"><p className="text-sm opacity-80">{business}</p><p className="mt-1 text-xl font-medium">{d.title}</p><div className="my-5">{qr}</div><div className="flex justify-between">{cell("Stamps", `${stamps}/${required}`)}{cell("Reward", reward, true)}</div></div>{strip}</div>;
}
