import type { Metadata } from "next";
import { Shell } from "@/components/app/shell";
import { AccountMenu } from "@/components/app/topbar";
import { SignOutButton } from "@/components/auth/forms";
import { Badge } from "@/components/ui";
import { requireAdminPage } from "@/server/access";

export const metadata: Metadata = { title: { default: "Admin", template: "%s | Loopwise admin" }, robots: { index: false } };
const NAV = [{ href: "/admin", label: "Overview", icon: "overview" }, { href: "/admin/businesses", label: "Businesses", icon: "branches" }, { href: "/admin/users", label: "Users", icon: "customers" }, { href: "/admin/plans", label: "Plans", icon: "rewards" }, { href: "/admin/leads", label: "Enquiries", icon: "campaigns" }, { href: "/admin/operations", label: "Operations", icon: "analytics" }, { href: "/admin/audit", label: "Audit log", icon: "team" }, { href: "/admin/settings", label: "Settings", icon: "settings" }];
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdminPage();
  return <Shell home="/admin" items={NAV} footer={<p className="px-3 text-sm text-white/70">Internal panel. Every change is logged.</p>} top={<><Badge tone="warn">Platform admin</Badge><div className="ml-auto"><AccountMenu name={user.name} detail={user.email}><SignOutButton className="block w-full rounded-control px-3 py-2 text-left text-[15px] hover:bg-mist" /></AccountMenu></div></>}>{children}</Shell>;
}
