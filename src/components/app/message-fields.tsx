"use client";
import { useEffect, useRef, useState } from "react";
import { previewAudience } from "@/app/actions/merchant";
import { Input, Notice, Panel, Select, Textarea } from "@/components/ui";
import { Field } from "@/components/ui/form";
import { CHANNELS, MERGE_FIELDS, renderTemplate, type Channel } from "@/lib/domain";
import { num, plural } from "@/lib/format";

export type MessageValues = { segmentKey: string; branchId: string | null; programId: string | null; channel: string; subject: string | null; body: string; ctaLabel: string | null; ctaUrl: string | null; whatsappTemplate: string | null };
export type Options = { segments: { key: string; name: string }[]; branches: { id: string; name: string }[]; programs: { id: string; name: string }[]; ready: Record<Channel, boolean>; business: string };
type Audience = { audience: number; noConsent: number; noAddress: number; reachable: number; allowance: number | null };
const SAMPLE = { customer_name: "Ayesha", reward: "Free coffee", stamps: "6", stamps_left: "2", offer_expires: "31 Jan 2027", card_link: "(link to their card)" };

export function useMessage(initial: MessageValues) { return useState<MessageValues>(initial); }
/** Audience, channel and content. Campaigns and automations share these steps, so they behave the same. */
export function MessageFields({ v, set, options, prefix, audienceTitle }: { v: MessageValues; set: (v: MessageValues) => void; options: Options; prefix: string; audienceTitle: string }) {
  const [audience, setAudience] = useState<Audience | null>(null), body = useRef<HTMLTextAreaElement>(null), ch = v.channel as Channel;
  const { segmentKey, branchId, programId, channel } = v;
  useEffect(() => { let live = true; void previewAudience({ segmentKey, branchId, programId, channel }).then((r) => { if (live) setAudience(r.ok ? r.data : null); }, () => {}); return () => { live = false; }; }, [segmentKey, branchId, programId, channel]);
  const upd = (p: Partial<MessageValues>) => set({ ...v, ...p });
  const insert = (key: string) => { const el = body.current!, at = el.selectionStart ?? v.body.length, next = `${v.body.slice(0, at)}{{${key}}}${v.body.slice(el.selectionEnd ?? at)}`; upd({ body: next }); requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at + key.length + 4, at + key.length + 4); }); };
  const values = { ...SAMPLE, business_name: options.business };
  return (<>
    <Panel title={audienceTitle}><div className="grid gap-5 sm:grid-cols-3">
      <Field label="Segment" name={`${prefix}.segmentKey`}><Select value={v.segmentKey} onChange={(e) => upd({ segmentKey: e.target.value })}>{options.segments.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</Select></Field>
      <Field label="Branch"><Select value={v.branchId ?? ""} onChange={(e) => upd({ branchId: e.target.value || null })}><option value="">All branches</option>{options.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
      <Field label="Program"><Select value={v.programId ?? ""} onChange={(e) => upd({ programId: e.target.value || null })}><option value="">All programs</option>{options.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
    </div></Panel>
    <Panel title="Channel">
      <div role="radiogroup" aria-label="Channel" className="grid grid-cols-2 gap-3 lg:grid-cols-4">{(Object.entries(CHANNELS) as [Channel, string][]).map(([k, l]) => <label key={k} className="flex cursor-pointer flex-col rounded-panel border border-line p-3.5 has-checked:border-bottle has-checked:bg-leaf-tint"><span className="flex items-center gap-2 font-medium"><input type="radio" name="channel" value={k} checked={v.channel === k} onChange={() => upd({ channel: k })} className="size-4 accent-leaf" />{l}</span><span className="mt-1 text-sm text-soft">{options.ready[k] ? "Connected" : "Not connected yet"}</span></label>)}</div>
      {!options.ready[ch] && <div className="mt-4"><Notice tone="warn">{CHANNELS[ch]} has not been set up on this Loopwise server. You can prepare the message, but it cannot be sent yet.</Notice></div>}
      {audience && <p className="mt-4" role="status"><b>{plural(audience.reachable, "person", "people")}</b> can be messaged right now, out of {num(audience.audience)}. <span className="text-soft">{[audience.noConsent && `${num(audience.noConsent)} have not agreed to ${CHANNELS[ch]}`, audience.noAddress && `${num(audience.noAddress)} have no ${ch === "email" ? "email address" : ch === "wallet" ? "wallet card" : "phone number"}`, audience.allowance !== null && `${num(audience.allowance)} messages left this month`].filter(Boolean).join(". ")}{(audience.noConsent || audience.noAddress || audience.allowance !== null) && "."}</span></p>}
    </Panel>
    <Panel title="Message"><div className="grid gap-6 lg:grid-cols-[1fr_18rem]"><div className="space-y-5">
      {ch === "email" && <Field label="Subject" name={`${prefix}.subject`}><Input maxLength={120} value={v.subject ?? ""} onChange={(e) => upd({ subject: e.target.value })} /></Field>}
      {ch === "whatsapp" && <Field label="Approved template name" name={`${prefix}.whatsappTemplate`} hint="WhatsApp only allows templates approved by Meta. The first placeholder is the customer's name, the second is the message below."><Input value={v.whatsappTemplate ?? ""} onChange={(e) => upd({ whatsappTemplate: e.target.value })} /></Field>}
      <Field label="Message" name={`${prefix}.body`}><Textarea ref={body} rows={6} maxLength={ch === "wallet" ? 200 : 1500} value={v.body} onChange={(e) => upd({ body: e.target.value })} /></Field>
      <div><p className="mb-2 text-sm text-soft">Insert a detail</p><div className="flex flex-wrap gap-2">{Object.entries(MERGE_FIELDS).map(([k, l]) => <button key={k} type="button" onClick={() => insert(k)} className="rounded-full border border-line px-3 py-1 text-sm hover:border-ink">{l}</button>)}</div></div>
      {ch !== "wallet" && <div className="grid gap-5 sm:grid-cols-2"><Field label="Button text" name={`${prefix}.ctaLabel`} optional><Input maxLength={30} value={v.ctaLabel ?? ""} onChange={(e) => upd({ ctaLabel: e.target.value })} /></Field><Field label="Button link" name={`${prefix}.ctaUrl`} optional hint="Leave empty to open their loyalty card."><Input inputMode="url" value={v.ctaUrl ?? ""} onChange={(e) => upd({ ctaUrl: e.target.value })} /></Field></div>}
    </div><div><p className="mb-2 text-sm text-soft">Preview with sample details</p><div className="rounded-panel bg-mist p-4">{ch === "email" && <p className="mb-2 font-bold break-words">{renderTemplate(v.subject ?? "", values) || "Subject"}</p>}<p className="text-[15px] break-words whitespace-pre-line">{renderTemplate(v.body, values) || "Your message"}</p>{v.ctaLabel && ch !== "wallet" && <p className="mt-4 inline-block rounded-control bg-bottle px-4 py-2 text-sm font-semibold text-white">{v.ctaLabel}</p>}{ch === "email" && <p className="mt-4 text-sm text-soft underline">Unsubscribe</p>}</div></div></div></Panel>
  </>);
}
