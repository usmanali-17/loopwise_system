"use client";
import { BarChart3, Building2, Gift, LayoutDashboard, Megaphone, Menu, ScanLine, Settings, Stamp, Users, UsersRound, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { cn } from "@/lib/format";
import { Logo } from "../brand";

const ICONS: Record<string, LucideIcon> = { overview: LayoutDashboard, programs: Stamp, customers: Users, campaigns: Megaphone, analytics: BarChart3, rewards: Gift, branches: Building2, team: UsersRound, settings: Settings, checkin: ScanLine };
export type NavItem = { href: string; label: string; icon: string; also?: string[] };

function Nav({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const path = usePathname();
  const active = (i: NavItem) => (i.href === "/app" || i.href === "/admin" ? path === i.href : [i.href, ...(i.also ?? [])].some((h) => path === h || path.startsWith(`${h}/`)));
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {items.map((i) => { const Icon = ICONS[i.icon]; return (
        <Link key={i.href} href={i.href} onClick={onNavigate} aria-current={active(i) ? "page" : undefined} className={cn("flex h-11 items-center gap-3 rounded-control px-3 text-[15px] font-medium text-white/75 hover:bg-white/8 hover:text-white lg:h-10", active(i) && "bg-white/12 text-white")}>
          {Icon && <Icon aria-hidden className={cn("size-[18px]", active(i) && "text-mango")} />}{i.label}
        </Link>); })}
    </nav>
  );
}
export function Shell({ items, top, footer, banner, children, home }: { items: NavItem[]; top: React.ReactNode; footer: React.ReactNode; banner?: React.ReactNode; children: React.ReactNode; home: string }) {
  const menu = useRef<HTMLDialogElement>(null);
  return (
    <div className="min-h-dvh bg-mist lg:grid lg:grid-cols-[15.5rem_1fr]">
      <a href="#main" className="sr-only z-50 rounded-control bg-mango px-4 py-2 font-semibold focus:not-sr-only focus:absolute focus:top-3 focus:left-3">Skip to content</a>
      <aside className="no-print on-dark sticky top-0 hidden h-dvh flex-col gap-7 overflow-y-auto bg-bottle p-4 text-white lg:flex">
        <Link href={home} className="px-3 pt-2"><Logo /></Link><Nav items={items} /><div className="mt-auto">{footer}</div>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-paper px-4 sm:px-8">
          <button type="button" aria-label="Open menu" className="grid size-11 place-items-center rounded-control hover:bg-mist lg:hidden" onClick={() => menu.current?.showModal()}><Menu aria-hidden className="size-5" /></button>
          {top}
        </header>
        <dialog ref={menu} aria-label="Menu" onClick={(e) => { if (e.target === e.currentTarget) menu.current?.close(); }} className="on-dark m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-bottle p-4 text-white">
          <div className="flex h-full flex-col gap-6"><div className="flex items-center justify-between pl-3"><Logo /><button type="button" aria-label="Close menu" className="grid size-11 place-items-center" onClick={() => menu.current?.close()}><X aria-hidden className="size-5" /></button></div><Nav items={items} onNavigate={() => menu.current?.close()} /><div className="mt-auto">{footer}</div></div>
        </dialog>
        {banner}
        <main id="main" className="mx-auto w-full max-w-[84rem] flex-1 px-4 py-7 sm:px-8 sm:py-9">{children}</main>
      </div>
    </div>
  );
}
