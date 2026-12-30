"use client";
import { useState } from "react";
import { launchCampaign } from "@/app/actions/merchant";
import { Input } from "@/components/ui";
import { Dialog, Field, Form, Submit } from "@/components/ui/form";

export function Launch({ id, reachable, channel, disabled }: { id: string; reachable: number; channel: string; disabled: boolean }) {
  const [later, setLater] = useState(false);
  if (disabled) return null;
  return (
    <Dialog variant="primary" trigger="Send or schedule" title="Send this campaign">
      {(close) => <Form action={launchCampaign} onSuccess={close} success={later ? "Campaign scheduled" : "Campaign is on its way"} build={(v) => ({ id, scheduledAt: later && v.at && !Number.isNaN(Date.parse(String(v.at))) ? new Date(String(v.at)).toISOString() : later ? "" : null })}>
        <fieldset className="space-y-3"><legend className="sr-only">When</legend>{([[false, "Send now"], [true, "Send later"]] as const).map(([v, l]) => <label key={l} className="flex items-center gap-3"><input type="radio" name="when" checked={later === v} onChange={() => setLater(v)} className="size-5 accent-leaf" />{l}</label>)}</fieldset>
        {later && <Field label="Date and time" name="scheduledAt" hint="In this device's time zone. The audience is worked out at that moment."><Input name="at" type="datetime-local" required /></Field>}
        <p className="rounded-control bg-mist px-3.5 py-3">{later ? `About ${reachable} people` : `${reachable} ${reachable === 1 ? "person" : "people"}`} will receive this by {channel}. {!later && "It cannot be recalled once it starts."}</p>
        <Submit busy="Sending…">{later ? "Schedule campaign" : "Send now"}</Submit>
      </Form>}
    </Dialog>
  );
}
