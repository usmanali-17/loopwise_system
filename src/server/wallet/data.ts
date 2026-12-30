import { and, eq } from "drizzle-orm";
import { db, t } from "../db";
import { usableReward } from "../services/loyalty";

/** Everything a wallet pass shows, always read fresh from the database: a pass is a view, never a source. */
export async function loadPassData(membershipId: string) {
  const [row] = await db().select({ membership: t.loyaltyMemberships, program: t.loyaltyPrograms, customer: t.customers, business: t.businesses }).from(t.loyaltyMemberships)
    .innerJoin(t.loyaltyPrograms, eq(t.loyaltyPrograms.id, t.loyaltyMemberships.programId)).innerJoin(t.customers, eq(t.customers.id, t.loyaltyMemberships.customerId)).innerJoin(t.businesses, eq(t.businesses.id, t.loyaltyMemberships.businessId))
    .where(eq(t.loyaltyMemberships.id, membershipId));
  if (!row) return null;
  const rewards = await db().select({ title: t.rewards.title, expiresAt: t.rewards.expiresAt }).from(t.rewards).where(and(eq(t.rewards.membershipId, membershipId), usableReward()));
  return { ...row, rewards, voided: !!row.customer.deletedAt || row.customer.status !== "active" || row.program.status === "archived" };
}
export type PassData = NonNullable<Awaited<ReturnType<typeof loadPassData>>>;
