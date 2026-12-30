"use client";
import { Camera, CircleCheck, Gift, Minus, Plus, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { confirmVisit, lookupCard, redeemReward } from "@/app/actions/merchant";
import { LoyaltyCard } from "@/components/loyalty-card";
import { Button, Input, Select } from "@/components/ui";
import { fmtDate, memberCodeDisplay, plural } from "@/lib/format";
import type { CheckinCard } from "@/server/services/loyalty";
import { Scanner } from "./scanner";

const BRANCH_KEY = "lw-branch";
type Done = { title: string; detail: string; reward?: string };
const lost = { ok: false as const, error: "No connection. Nothing was recorded yet. Try again; it will not count twice." };

export function CheckIn({ business, branches, canRedeem, tz }: { business: string; branches: { id: string; name: string }[]; canRedeem: boolean; tz: string }) {
  const [branchId, setBranchId] = useState(branches[0]!.id), [query, setQuery] = useState(""), [scanning, setScanning] = useState(false);
  const [cards, setCards] = useState<CheckinCard[]>([]), [picked, setPicked] = useState<CheckinCard | null>(null), [stamps, setStamps] = useState(1);
  const [error, setError] = useState<string | null>(null), [done, setDone] = useState<Done | null>(null), [pending, start] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { const saved = localStorage.getItem(BRANCH_KEY); if (saved && branches.some((b) => b.id === saved)) setBranchId(saved); }, [branches]); // eslint-disable-line react-hooks/set-state-in-effect -- device preference, only known after mount
  useEffect(() => { if (picked || done) heading.current?.focus(); }, [picked, done]);

  const find = useCallback((q: string) => {
    setError(null); setDone(null); setScanning(false);
    start(async () => {
      const r = await lookupCard({ query: q, branchId }).catch(() => lost);
      if (!r.ok) { setError(r.error); setCards([]); return; }
      setCards(r.data); setPicked(r.data.length === 1 ? r.data[0]! : null); setStamps(1);
    });
  }, [branchId]);
  const reset = (scan = false) => { setPicked(null); setCards([]); setDone(null); setError(null); setQuery(""); setScanning(scan); };
  const confirm = () => picked && start(async () => {
    const r = await confirmVisit({ token: picked.token, stamps }).catch(() => lost);
    if (!r.ok) return setError(r.error);
    navigator.vibrate?.(60);
    const { earned, stamps: now, required, customerName } = r.data;
    setDone({ title: earned.length ? `${customerName} earned a reward` : `Stamped for ${customerName}`, detail: earned.length ? `A new card starts with ${plural(now, "stamp")}.` : `${now} of ${required} stamps. ${plural(required - now, "more stamp")} to go.`, reward: earned[0]?.title });
  });
  const redeem = (rewardId: string) => picked && start(async () => {
    const r = await redeemReward({ token: picked.token, rewardId }).catch(() => lost);
    if (!r.ok) return setError(r.error);
    navigator.vibrate?.(60);
    setDone({ title: "Reward redeemed", detail: `Give ${picked.customerName}: ${r.data.title}.` });
  });
  const alert = error && <p role="alert" className="rounded-panel bg-danger-tint px-4 py-3 font-medium text-danger">{error}</p>;

  if (done) return (
    <section className="flex min-h-[70dvh] flex-col items-center justify-center gap-3 text-center">
      <CircleCheck aria-hidden className="size-20 animate-stamp text-leaf" /><h2 ref={heading} tabIndex={-1} className="text-3xl font-bold outline-none">{done.title}</h2><p className="text-lg text-soft">{done.detail}</p>
      {done.reward && <p className="rounded-panel bg-mango-tint px-5 py-3 text-lg font-semibold text-mango-ink">{done.reward}</p>}
      <div className="mt-6 grid w-full gap-3"><Button size="lg" onClick={() => reset(true)}><Camera aria-hidden className="size-5" />Scan next card</Button>{done.reward && canRedeem && picked && <Button size="lg" variant="outline" onClick={() => find(picked.memberCode)}>Use the reward now</Button>}<Button size="lg" variant="ghost" onClick={() => reset()}>Done</Button></div>
    </section>
  );
  if (picked) return (
    <section className="space-y-4 pb-28">
      <h2 ref={heading} tabIndex={-1} className="text-2xl font-bold break-words outline-none">{picked.customerName}</h2>
      <p className="text-soft">{plural(picked.visitCount, "visit")}{picked.lastVisitAt ? `, last on ${fmtDate(picked.lastVisitAt, tz)}` : ""}</p>
      {alert}
      {picked.rewards.length > 0 && <ul className="space-y-2">{picked.rewards.map((r) => <li key={r.id} className="flex items-center gap-3 rounded-panel bg-mango-tint p-4"><Gift aria-hidden className="size-6 shrink-0 text-mango-ink" /><div className="min-w-0 flex-1"><p className="font-semibold">{r.title}</p><p className="text-sm text-mango-ink">{r.expiresAt ? `Use by ${fmtDate(r.expiresAt, tz)}` : "Ready to use"}</p></div>{canRedeem && <Button variant="accent" disabled={pending} onClick={() => redeem(r.id)}>Redeem</Button>}</li>)}</ul>}
      <LoyaltyCard design={picked.design} business={business} stamps={picked.stamps} required={picked.required} reward={picked.rewardTitle} />
      {picked.blocker ? <p className="rounded-panel bg-sky-tint px-4 py-3 text-sky-ink">{picked.blocker}</p> : picked.maxStampsPerVisit > 1 && (
        <div className="flex items-center justify-between rounded-panel border border-line bg-paper p-3 pl-4"><span className="font-medium">Stamps to add</span><div className="flex items-center gap-2"><Button variant="outline" aria-label="One less" className="w-11 px-0" disabled={stamps <= 1} onClick={() => setStamps(stamps - 1)}><Minus aria-hidden className="size-4" /></Button><output className="tnum w-8 text-center text-lg font-bold">{stamps}</output><Button variant="outline" aria-label="One more" className="w-11 px-0" disabled={stamps >= picked.maxStampsPerVisit} onClick={() => setStamps(stamps + 1)}><Plus aria-hidden className="size-4" /></Button></div></div>)}
      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-paper p-3"><div className="mx-auto flex max-w-xl gap-2"><Button size="lg" variant="outline" onClick={() => reset()}>Back</Button><Button size="lg" className="flex-1" disabled={pending || !!picked.blocker} onClick={confirm}>{pending ? "Working…" : `Add ${plural(stamps, "stamp")}`}</Button></div></div>
    </section>
  );
  return (
    <div className="space-y-4">
      {branches.length > 1 && <label className="block text-[15px] font-medium">Branch<Select className="mt-1.5" value={branchId} onChange={(e) => { setBranchId(e.target.value); localStorage.setItem(BRANCH_KEY, e.target.value); reset(); }}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></label>}
      {scanning ? <Scanner onCode={find} onClose={() => setScanning(false)} /> : <button type="button" onClick={() => { setError(null); setScanning(true); }} className="on-dark flex aspect-[4/3] w-full flex-col items-center justify-center gap-4 rounded-2xl bg-bottle text-white hover:bg-leaf"><Camera aria-hidden className="size-14 text-mango" /><span className="text-xl font-bold">Scan a card</span></button>}
      <form onSubmit={(e) => { e.preventDefault(); if (query.trim()) find(query); }} className="flex items-end gap-2"><label className="min-w-0 flex-1 text-[15px] font-medium">Or type a card code, phone or email<Input className="mt-1.5" value={query} onChange={(e) => setQuery(e.target.value)} autoCapitalize="off" autoCorrect="off" enterKeyHint="search" /></label><Button type="submit" disabled={pending || !query.trim()}><Search aria-hidden className="size-4" />{pending ? "Looking…" : "Find"}</Button></form>
      {alert}
      {cards.length > 1 && <section><h2 className="mb-2 font-semibold">{cards[0]!.customerName} has {cards.length} cards</h2><ul className="space-y-2">{cards.map((c) => <li key={c.membershipId}><button type="button" className="flex w-full items-center justify-between gap-3 rounded-panel border border-line bg-paper p-4 text-left hover:border-ink" onClick={() => { setPicked(c); setStamps(1); }}><span><span className="block font-semibold">{c.programName}</span><span className="text-sm text-soft">{memberCodeDisplay(c.memberCode)}</span></span><span className="tnum font-bold">{c.stamps}/{c.required}</span></button></li>)}</ul></section>}
    </div>
  );
}
