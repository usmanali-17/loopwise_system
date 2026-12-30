"use client";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { Logo } from "@/components/brand";
import { LinkButton } from "@/components/ui";
import { NAV } from "@/content/site";
import { cn } from "@/lib/format";

export function SiteHeader() {
  const path = usePathname(), menu = useRef<HTMLDialogElement>(null), close = () => menu.current?.close();
  const on = (h: string) => path === h || path.startsWith(`${h}/`);
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper">
      <a href="#main" className="sr-only z-50 rounded-control bg-mango px-4 py-2 font-semibold focus:not-sr-only focus:absolute focus:top-3 focus:left-3">Skip to content</a>
      <div className="mx-auto flex h-17 max-w-[84rem] items-center gap-3 px-4 sm:gap-8 sm:px-8 lg:px-12">
        <Link href="/" aria-label="Loopwise home"><Logo /></Link>
        <nav aria-label="Main" className="hidden flex-1 gap-1 xl:flex">{NAV.map((n) => <Link key={n.href} href={n.href} aria-current={on(n.href) ? "page" : undefined} className={cn("rounded-control px-3 py-2 text-[15px] font-medium hover:bg-mist", on(n.href) && "text-leaf")}>{n.label}</Link>)}</nav>
        <div className="ml-auto flex items-center gap-2"><LinkButton href="/login" variant="ghost" className="hidden sm:inline-flex">Login</LinkButton><LinkButton href="/demo" variant="outline" className="hidden md:inline-flex">Book a demo</LinkButton><LinkButton href="/register" className="max-sm:h-10 max-sm:px-3 max-sm:text-sm max-[359px]:hidden">Get started</LinkButton>
          <button type="button" aria-label="Open menu" className="grid size-11 place-items-center rounded-control hover:bg-mist xl:hidden" onClick={() => menu.current?.showModal()}><Menu aria-hidden className="size-6" /></button></div>
      </div>
      <dialog ref={menu} aria-label="Menu" className="on-dark m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-bottle text-white">
        <div className="flex min-h-full flex-col px-5 pb-8"><div className="flex h-17 items-center justify-between"><Logo /><button type="button" aria-label="Close menu" className="grid size-11 place-items-center" onClick={close}><X aria-hidden className="size-6" /></button></div>
          <nav aria-label="Main" className="mt-6 flex flex-col">{NAV.map((n) => <Link key={n.href} href={n.href} onClick={close} aria-current={on(n.href) ? "page" : undefined} className="display py-3 text-3xl aria-[current=page]:text-mango">{n.label}</Link>)}</nav>
          <div className="mt-auto grid gap-3 pt-10"><LinkButton href="/register" onClick={close} variant="accent" size="lg">Get started</LinkButton><LinkButton href="/demo" onClick={close} size="lg" className="border border-white/50 bg-transparent">Book a demo</LinkButton><LinkButton href="/login" onClick={close} size="lg" className="bg-transparent">Login</LinkButton></div></div>
      </dialog>
    </header>
  );
}
