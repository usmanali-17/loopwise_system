"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { requestMyDeletion, setMyConsent } from "@/app/actions/public";
import { ActionButton, Check } from "@/components/ui/form";
import { toast } from "@/components/ui/toast";
import type { Channel } from "@/lib/domain";

export function ConsentToggles({ token, items }: { token: string; items: { channel: Channel; label: string; on: boolean; needsEmail: boolean }[] }) {
  const [pending, start] = useTransition(), router = useRouter();
  return <div className="space-y-3">{items.map((i) => <Check key={i.channel} label={i.label} hint={i.needsEmail ? "Ask at the counter to add your email address first." : undefined} checked={i.on} disabled={pending || (i.needsEmail && !i.on)} onChange={(e) => { const granted = e.target.checked; start(async () => { const r = await setMyConsent({ token, channel: i.channel, granted }).catch(() => ({ ok: false as const, error: "We could not reach the server. Try again." })); if (!r.ok) { toast(r.error, "error"); return; } toast(granted ? "Turned on" : "Turned off"); router.refresh(); }); }} />)}</div>;
}
export const DeleteRequest = ({ token, business }: { token: string; business: string }) => <ActionButton action={requestMyDeletion} input={{ token }} success="Your request was sent" confirm={{ title: "Ask to be deleted?", body: `${business} will erase your details, your stamps and any unused rewards. This cannot be undone once they do.`, label: "Send request" }}>Ask to be deleted</ActionButton>;
