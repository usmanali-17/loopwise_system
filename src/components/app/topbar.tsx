"use client";
import { Bell } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import { markNotificationsRead, switchBusiness } from "@/app/actions/merchant";
import { toast } from "../ui/toast";

const pop = "absolute right-0 z-40 mt-2 rounded-panel border border-line bg-paper shadow-lg";
export function BusinessSwitcher({ current, options }: { current: string; options: { id: string; name: string }[] }) {
  const [pending, start] = useTransition(), router = useRouter();
  if (options.length < 2) return <p className="min-w-0 truncate font-semibold">{options[0]?.name}</p>;
  return <select aria-label="Business" value={current} disabled={pending} className="h-10 max-w-56 min-w-0 truncate rounded-control border border-line bg-paper px-2 font-semibold" onChange={(e) => { const id = e.target.value; start(async () => { const r = await switchBusiness({ id }); if (r.ok) { router.push("/app"); router.refresh(); } else toast(r.error, "error"); }); }}>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>;
}
export function Notifications({ items, unread, canMark }: { items: { id: string; title: string; body: string | null; href: string | null; when: string; unread: boolean }[]; unread: number; canMark: boolean }) {
  const router = useRouter();
  return (
    <details className="relative" onToggle={(e) => { if (e.currentTarget.open && unread && canMark) void markNotificationsRead({}).then(() => router.refresh()); }}>
      <summary aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="relative grid size-11 list-none place-items-center rounded-control hover:bg-mist [&::-webkit-details-marker]:hidden"><Bell aria-hidden className="size-5" />{unread > 0 && <span className="absolute top-2 right-2 size-2.5 rounded-full border-2 border-paper bg-danger" />}</summary>
      <div className={`${pop} w-80 max-w-[calc(100vw-2rem)]`}>
        <p className="border-b border-line px-4 py-3 font-semibold">Notifications</p>
        {items.length ? <ul className="max-h-96 divide-y divide-line overflow-y-auto">{items.map((n) => { const body = <><p className="font-medium">{n.title}</p>{n.body && <p className="text-sm text-soft">{n.body}</p>}<p className="mt-1 text-sm text-soft">{n.when}</p></>; return <li key={n.id}>{n.href ? <Link className="block px-4 py-3 hover:bg-mist" href={n.href}>{body}</Link> : <div className="px-4 py-3">{body}</div>}</li>; })}</ul> : <p className="px-4 py-8 text-center text-soft">Nothing yet.</p>}
      </div>
    </details>
  );
}
export function AccountMenu({ name, detail, children }: { name: string; detail: string; children: ReactNode }) {
  return (
    <details className="relative">
      <summary aria-label="Account" className="grid size-10 list-none place-items-center rounded-full bg-bottle font-semibold text-white [&::-webkit-details-marker]:hidden">{name.charAt(0).toUpperCase()}</summary>
      <div className={`${pop} w-60 p-2`}><div className="mb-1 border-b border-line px-3 py-2"><p className="truncate font-semibold">{name}</p><p className="truncate text-sm text-soft">{detail}</p></div>{children}</div>
    </details>
  );
}
