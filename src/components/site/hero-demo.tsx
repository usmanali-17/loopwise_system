"use client";
import { Gift, Stamp as StampIcon } from "lucide-react";
import { useState } from "react";
import { LoyaltyCard } from "@/components/loyalty-card";
import { Button } from "@/components/ui";
import type { CardDesign } from "@/lib/domain";
import { cn } from "@/lib/format";

const DESIGN: CardDesign = { title: "Coffee card", description: "", background: "#FFB51F", foreground: "#0C1613", accent: "#0E3B2E", icon: "coffee", fields: [] };
type Event = { id: number; text: string; reward: boolean };
/** The same card component customers see, driven by a visitor instead of a barista. Nothing is saved. */
export function HeroDemo() {
  const [stamps, setStamps] = useState(6), [ready, setReady] = useState(false), [log, setLog] = useState<Event[]>([]), [visits, setVisits] = useState(27);
  const add = (text: string, reward = false) => setLog((l) => [{ id: (l[0]?.id ?? 0) + 1, text, reward }, ...l].slice(0, 4));
  const stamp = () => {
    const next = stamps + 1;
    setVisits(visits + 1); setStamps(next);
    add(next === 8 ? "Ayesha filled her card and earned a free coffee" : `Ayesha’s visit was verified, ${next} of 8 stamps`, next === 8);
    if (next === 8) setReady(true);
  };
  const redeem = () => { setStamps(0); setReady(false); add("Ayesha’s free coffee was redeemed", true); };
  return (
    <div className="grid items-stretch gap-10 lg:grid-cols-[1fr_minmax(20rem,26rem)_1fr] lg:gap-12">
      <section className="flex flex-col justify-center"><h2 className="text-lg font-semibold">At the counter</h2><p className="mt-2 max-w-sm text-white/80">Staff scan the customer’s code and confirm the visit. Try it.</p>
        <div className="mt-6">{ready ? <Button variant="accent" size="lg" onClick={redeem}><Gift aria-hidden className="size-5" />Redeem the reward</Button> : <Button variant="accent" size="lg" onClick={stamp}><StampIcon aria-hidden className="size-5" />Add 1 stamp</Button>}</div></section>
      <div><LoyaltyCard design={DESIGN} business="Sample cafe" stamps={stamps} required={8} reward="Free coffee" member="Ayesha" ready={ready ? "Free coffee" : null} animateLast={log.length > 0} /></div>
      <section className="flex flex-col justify-center lg:border-l lg:border-white/20 lg:pl-12"><h2 className="text-lg font-semibold">On your dashboard</h2><p className="mt-3"><span className="tnum text-5xl font-bold">{visits}</span> <span className="text-white/80">visits today</span></p>
        <ul aria-live="polite" className="mt-5 min-h-36 space-y-3 text-[15px]">{log.length ? log.map((e, i) => <li key={e.id} className={cn("flex gap-3", i > 0 && "text-white/70")}><span aria-hidden className={cn("mt-2 size-2 shrink-0 rounded-full", e.reward ? "bg-mango" : "bg-white")} />{e.text}</li>) : <li className="text-white/80">Each verified visit appears here with the time, the branch and the person who confirmed it.</li>}</ul></section>
    </div>
  );
}
