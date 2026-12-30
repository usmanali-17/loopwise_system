"use client";
import { useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/action-result";
import { Button } from "./ui";
import { logoUrl } from "./loyalty-card";
import { toast } from "./ui/toast";

export function LogoUpload({ value, onChange, upload, name }: { value: string | null; onChange?: (key: string | null) => void; upload: (f: FormData) => Promise<ActionResult<string>>; name?: string }) {
  const [key, setKey] = useState(value), [pending, start] = useTransition(), input = useRef<HTMLInputElement>(null);
  const set = (k: string | null) => { setKey(k); onChange?.(k); };
  return (
    <div className="flex items-center gap-4">
      {name && <input type="hidden" name={name} value={key ?? ""} />}
      <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-panel border border-line bg-mist">
        {/* eslint-disable-next-line @next/next/no-img-element -- user upload, already resized */}
        {key ? <img src={logoUrl(key)!} alt="Your logo" className="size-full object-contain" /> : <span className="text-xs text-soft">No logo</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-label="Logo image" onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const form = new FormData();
          form.set("file", file);
          start(async () => { const r = await upload(form).catch((): ActionResult<string> => ({ ok: false, error: "The upload did not go through. Images can be up to 3 MB." })); if (r.ok) set(r.data); else toast(r.error, "error"); });
        }} />
        <Button variant="outline" size="sm" disabled={pending} onClick={() => input.current?.click()}>{pending ? "Uploading…" : key ? "Replace logo" : "Upload logo"}</Button>
        {key && <Button variant="ghost" size="sm" onClick={() => set(null)}>Remove</Button>}
        <span className="w-full text-sm text-soft">PNG, JPG or WebP, up to 3 MB.</span>
      </div>
    </div>
  );
}
