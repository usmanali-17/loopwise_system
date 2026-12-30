import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/auth/forms";
import { Logo } from "@/components/brand";
import { buttonClass, LinkButton } from "@/components/ui";
import { getSession } from "@/server/access";
import { db, t } from "@/server/db";

export const metadata = { title: "Account suspended" };
export default async function Suspended() {
  const session = await getSession();
  if (!session) redirect("/login");
  const [b] = await db().select({ name: t.businesses.name, reason: t.businesses.suspendedReason }).from(t.businesses).innerJoin(t.businessMembers, eq(t.businessMembers.businessId, t.businesses.id)).where(and(eq(t.businessMembers.userId, session.user.id), eq(t.businesses.status, "suspended")));
  if (!b) redirect("/app");
  return <main className="mx-auto max-w-md px-5 py-10"><Logo className="mb-12" /><h1 className="text-3xl font-bold tracking-tight">{b.name} is suspended</h1><p className="mt-2 text-soft">Check-in, enrollment and campaigns are off. Your data is safe.</p>{b.reason && <p className="mt-4 rounded-panel bg-mist p-4">{b.reason}</p>}<div className="mt-6 flex gap-2"><LinkButton href="/contact">Contact Loopwise</LinkButton><SignOutButton className={buttonClass({ variant: "outline" })} /></div></main>;
}
