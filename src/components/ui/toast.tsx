"use client";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useEffect, useState } from "react";

type Toast = { id: number; tone: "ok" | "error"; text: string };
let next = 1;
export const toast = (text: string, tone: Toast["tone"] = "ok") => { window.dispatchEvent(new CustomEvent("lw-toast", { detail: { id: next++, tone, text } })); };

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    const add = (e: Event) => {
      const item = (e as CustomEvent<Toast>).detail;
      setItems((s) => [...s.slice(-2), item]);
      setTimeout(() => setItems((s) => s.filter((x) => x.id !== item.id)), item.tone === "error" ? 9000 : 4500);
    };
    window.addEventListener("lw-toast", add);
    return () => window.removeEventListener("lw-toast", add);
  }, []);
  return (
    <div role="status" aria-live="polite" className="no-print pointer-events-none fixed inset-x-4 bottom-4 z-[100] flex flex-col items-center gap-2 sm:items-end">
      {items.map((i) => (
        <div key={i.id} className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-panel bg-ink px-4 py-3 text-sm text-white shadow-lg">
          {i.tone === "ok" ? <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-mango" /> : <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-[#ff9d95]" />}
          <p className="flex-1">{i.text}</p>
          <button type="button" aria-label="Dismiss" onClick={() => setItems((s) => s.filter((x) => x.id !== i.id))}><X aria-hidden className="size-4 opacity-70" /></button>
        </div>
      ))}
    </div>
  );
}
