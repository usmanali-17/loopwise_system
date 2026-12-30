import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { SignOutButton } from "@/components/auth/forms";
import { Logo } from "@/components/brand";
import { getSession } from "@/server/access";
import { db, t } from "@/server/db";
import { getDraft } from "@/server/services/businesses";
import { Wizard } from "./wizard";

export const metadata = { title: "Set up your business" };
export default async function Onboarding() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.platformRole === "super_admin") redirect("/admin");
  const [member] = await db().select({ id: t.businessMembers.id }).from(t.businessMembers).where(and(eq(t.businessMembers.userId, session.user.id), eq(t.businessMembers.status, "active")));
  if (member) redirect("/app");
  const draft = await getDraft(session.user.id);
  return (
    <div className="min-h-dvh bg-mist">
      <header className="flex items-center justify-between border-b border-line bg-paper px-5 py-4 sm:px-8"><Logo /><SignOutButton className="text-[15px] font-medium text-soft hover:text-ink" /></header>
      <Wizard initialStep={Math.min(draft.step, 4)} initial={draft.data as Record<string, string>} phone={session.user.phone ?? ""} />
    </div>
  );
}
