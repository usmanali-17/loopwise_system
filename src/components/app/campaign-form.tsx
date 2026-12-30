"use client";
import { saveAutomation, saveCampaign } from "@/app/actions/merchant";
import { Input, Panel, Select } from "@/components/ui";
import { Field, Form, Submit } from "@/components/ui/form";
import { AUTOMATION_TRIGGERS, CAMPAIGN_TYPES } from "@/lib/domain";
import { useState } from "react";
import { MessageFields, useMessage, type MessageValues, type Options } from "./message-fields";

/** Editable starting points, not finished copy. */
const STARTERS: Record<string, [string, string]> = {
  welcome: ["Welcome to {{business_name}}", "Hi {{customer_name}}, thank you for joining. You have {{stamps}} stamps so far, and {{stamps_left}} more earn you: {{reward}}."],
  win_back: ["We have kept your stamps, {{customer_name}}", "Hi {{customer_name}}, it has been a while. Your card still has {{stamps}} stamps on it, and {{stamps_left}} more earn you: {{reward}}. Come and see us soon."],
  reward_reminder: ["Your reward is waiting", "Hi {{customer_name}}, you have a reward ready to use at {{business_name}}: {{reward}}. Show your card at the counter."],
  birthday: ["Happy birthday, {{customer_name}}", "Hi {{customer_name}}, everyone at {{business_name}} wishes you a happy birthday. Stop by this week and celebrate with us."],
  returning: ["Good to see you again", "Hi {{customer_name}}, thanks for coming back. {{stamps_left}} more stamps earn you: {{reward}}."],
  promotion: ["Something new at {{business_name}}", "Hi {{customer_name}}, we have an offer for you until {{offer_expires}}."],
  milestone: ["You are nearly there", "Hi {{customer_name}}, you have {{stamps}} stamps. Only {{stamps_left}} to go for: {{reward}}."], custom: ["", ""],
};
export type CampaignValues = MessageValues & { name: string; description: string | null; type: string; offerExpiresOn: string | null };
const content = (v: MessageValues) => ({ segmentKey: v.segmentKey, branchId: v.branchId, programId: v.programId, channel: v.channel, body: v.body, subject: v.channel === "email" ? v.subject : null, whatsappTemplate: v.channel === "whatsapp" ? v.whatsappTemplate : null, ctaLabel: v.channel === "wallet" ? null : v.ctaLabel, ctaUrl: v.channel === "wallet" ? null : v.ctaUrl });

export function CampaignForm({ id, options, initial }: { id: string | null; options: Options; initial: CampaignValues }) {
  const [v, set] = useMessage(!id && !initial.body ? { ...initial, subject: STARTERS[initial.type]![0], body: STARTERS[initial.type]![1] } : initial);
  const untouched = (body: string) => !body || Object.values(STARTERS).some((s) => s[1] === body);
  return (
    <Form action={saveCampaign} className="space-y-6" redirectTo={(cid) => `/app/campaigns/${cid}`} build={(f) => ({ id, campaign: { ...content(v), name: f.name, description: f.description, type: f.type, offerExpiresOn: f.offerExpiresOn } })}>
      <Panel title="Campaign"><div className="grid gap-5 sm:grid-cols-2">
        <Field label="Name" name="campaign.name" hint="Only your team sees this."><Input name="name" defaultValue={initial.name} autoFocus={!id} /></Field>
        <Field label="Purpose" name="campaign.type"><Select name="type" defaultValue={initial.type} onChange={(e) => { const s = STARTERS[e.target.value]!; if (untouched(v.body)) set({ ...v, subject: s[0], body: s[1] }); }}>{Object.entries(CAMPAIGN_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Description" name="campaign.description" optional><Input name="description" defaultValue={initial.description ?? ""} /></Field><Field label="Offer ends on" name="campaign.offerExpiresOn" optional><Input name="offerExpiresOn" type="date" defaultValue={initial.offerExpiresOn ?? ""} /></Field>
      </div></Panel>
      <MessageFields v={v} set={set} options={options} prefix="campaign" audienceTitle="Who receives it" />
      <Submit>Save and review</Submit>
    </Form>
  );
}
export type AutomationValues = MessageValues & { name: string; trigger: string; config: { days?: number; stamps?: number }; delayMinutes: number };
const FOR_TRIGGER: Record<string, string> = { first_visit: "welcome", milestone: "milestone", reward_available: "reward_reminder", inactive: "win_back", birthday: "birthday" };
export function AutomationForm({ id, options, initial }: { id: string | null; options: Options; initial: AutomationValues }) {
  const start = (t: string) => { const s = STARTERS[FOR_TRIGGER[t]!]!; return { subject: s[0], body: s[1] }; };
  const [v, set] = useMessage(!id && !initial.body ? { ...initial, ...start(initial.trigger) } : initial), [trigger, setTrigger] = useState(initial.trigger);
  return (
    <Form action={saveAutomation} className="space-y-6" success="Automation saved" redirectTo={(aid) => `/app/automations/${aid}`} build={(f) => ({ id, automation: { ...content(v), name: f.name, trigger, days: f.days, stamps: f.stamps, delayMinutes: f.delayMinutes } })}>
      <Panel title="When it runs"><div className="grid gap-5 sm:grid-cols-2">
        <Field label="Name" name="automation.name"><Input name="name" defaultValue={initial.name} /></Field>
        <Field label="When a customer" name="automation.trigger"><Select value={trigger} onChange={(e) => { const t = e.target.value; setTrigger(t); if (!v.body || Object.values(STARTERS).some((s) => s[1] === v.body)) set({ ...v, ...start(t) }); }}>{Object.entries(AUTOMATION_TRIGGERS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        {trigger === "inactive" && <Field label="Days without a visit" name="automation.days"><Input name="days" type="number" min={7} max={365} defaultValue={initial.config.days ?? 30} /></Field>}
        {trigger === "birthday" && <Field label="Days before the birthday" name="automation.days"><Input name="days" type="number" min={0} max={30} defaultValue={initial.config.days ?? 3} /></Field>}
        {trigger === "milestone" && <Field label="Stamps reached" name="automation.stamps"><Input name="stamps" type="number" min={1} max={30} defaultValue={initial.config.stamps ?? 5} /></Field>}
        <Field label="Send" name="automation.delayMinutes"><Select name="delayMinutes" defaultValue={initial.delayMinutes}>{([[0, "Right away"], [60, "1 hour later"], [180, "3 hours later"], [1440, "1 day later"], [4320, "3 days later"], [10080, "7 days later"]] as const).map(([m, l]) => <option key={m} value={m}>{l}</option>)}</Select></Field>
      </div><p className="mt-4 text-sm text-soft">Each customer gets it once per occasion. Conditions are checked again just before sending, so nobody who has just come back is told you miss them.</p></Panel>
      <MessageFields v={v} set={set} options={options} prefix="automation" audienceTitle="Only for" />
      <Submit>Save automation</Submit>
    </Form>
  );
}
