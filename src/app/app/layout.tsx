import { and, desc, eq, isNull } from "drizzle-orm";
import { ScanLine } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { endSupport } from "@/app/actions/admin";
import { Shell, type NavItem } from "@/components/app/shell";
import { AccountMenu, BusinessSwitcher, Notifications } from "@/components/app/topbar";
import { SignOutButton } from "@/components/auth/forms";
import { LinkButton, Notice, TextLink } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { ROLES, type Permission } from "@/lib/domain";
import { fmtDate, fmtDateTime, withinDays } from "@/lib/format";
import { getSession, requirePage } from "@/server/access";
import { db, t } from "@/server/db";

const NAV: (NavItem & { needs: Permission })[] = [
  { href: "/app", label: "Overview", icon: "overview", needs: "overview.view" }, { href: "/app/programs", label: "Loyalty programs", icon: "programs", needs: "programs.view" }, { href: "/app/customers", label: "Customers", icon: "customers", needs: "customers.view", also: ["/app/segments"] },
  { href: "/app/campaigns", label: "Campaigns", icon: "campaigns", needs: "campaigns.view", also: ["/app/automations"] }, { href: "/app/analytics", label: "Analytics", icon: "analytics", needs: "analytics.view" }, { href: "/app/rewards", label: "Rewards", icon: "rewards", needs: "rewards.view" },
  { href: "/app/branches", label: "Branches", icon: "branches", needs: "branches.view" }, { href: "/app/team", label: "Team", icon: "team", needs: "team.view" }, { href: "/app/settings", label: "Settings", icon: "settings", needs: "settings.manage" },
];
const item = "block w-full rounded-control px-3 py-2 text-left text-[15px] hover:bg-mist";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requirePage();
  if (!ctx.permissions.has("overview.view")) redirect("/check-in"); // staff work entirely from the check-in screen
  const session = (await getSession())!;
  const mine = eq(t.notifications.businessId, ctx.businessId);
  const [businesses, notes, unread] = await Promise.all([
    ctx.support ? [{ id: ctx.businessId, name: ctx.business.name }] : db().select({ id: t.businesses.id, name: t.businesses.name }).from(t.businessMembers).innerJoin(t.businesses, eq(t.businesses.id, t.businessMembers.businessId)).where(and(eq(t.businessMembers.userId, ctx.userId), eq(t.businessMembers.status, "active"), isNull(t.businesses.deletedAt))),
    db().select().from(t.notifications).where(mine).orderBy(desc(t.notifications.createdAt)).limit(15), db().$count(t.notifications, and(mine, isNull(t.notifications.readAt))),
  ]);
  const { entitlements: e } = ctx, tz = ctx.business.timezone;
  const trialSoon = e.status === "trialing" && withinDays(e.trialEndsAt, 7);
  const banner = ctx.support ? <Notice tone="warn" action={<ActionButton action={endSupport} input={{}} redirectTo="/admin">End session</ActionButton>}>You are viewing {ctx.business.name} in a read-only support session. The business can see this in its activity log.</Notice>
    : !e.canGrow ? <Notice tone="bad" action={<TextLink href="/contact" className="text-danger">Contact us</TextLink>}>{e.status === "trial_ended" ? "Your trial has ended." : "Your plan is not active."} Cards, check-in and rewards keep working, but campaigns and new programs are paused.</Notice>
    : !session.user.emailVerified ? <Notice tone="warn" action={<TextLink href="/app/settings/account" className="text-mango-ink">Resend the link</TextLink>}>Confirm {session.user.email} to invite your team and send campaigns.</Notice>
    : trialSoon ? <Notice tone="info" action={<TextLink href="/contact" className="text-sky-ink">Choose a plan</TextLink>}>Your trial ends on {fmtDate(e.trialEndsAt, tz)}.</Notice> : null;
  return (
    <Shell home="/app" items={NAV.filter((n) => ctx.permissions.has(n.needs)).map(({ needs: _, ...n }) => n)} banner={banner && <div className="no-print px-4 pt-5 sm:px-8">{banner}</div>}
      footer={<div className="rounded-control bg-white/8 px-3 py-2.5 text-sm"><p className="font-semibold">{e.planName} plan</p><p className="text-white/70">{e.status === "trialing" && e.trialEndsAt ? `Trial until ${fmtDate(e.trialEndsAt, tz)}` : e.status === "active" ? "Active" : e.status.replaceAll("_", " ")}</p></div>}
      top={<><BusinessSwitcher current={ctx.businessId} options={businesses} /><div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        {ctx.permissions.has("checkin.perform") && <LinkButton href="/check-in" variant="accent" size="sm"><ScanLine aria-hidden className="size-4" />Check-in</LinkButton>}
        <Notifications unread={unread} canMark={!ctx.support} items={notes.map((n) => ({ id: n.id, title: n.title, body: n.body, href: n.href, when: fmtDateTime(n.createdAt, tz), unread: !n.readAt }))} />
        <AccountMenu name={ctx.userName} detail={ctx.support ? "Loopwise support" : ROLES[ctx.roleKey]!.name}><Link className={item} href="/app/settings/account">Your account</Link><SignOutButton className={item} /></AccountMenu></div></>}>
      {children}
    </Shell>
  );
}
