import { and, count, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import { PLAN_LIMIT_LABELS, type PlanFeature, type PlanLimits } from "@/lib/domain";
import { db, t, type Executor } from "../db";
import { AppError } from "../errors";

export type Entitlements = {
  planKey: string; planName: string; status: string; trialEndsAt: Date | null;
  limits: PlanLimits; features: ReadonlySet<PlanFeature>;
  /** False once a trial lapses or a plan is cancelled. Stamps, redemptions and cards always keep working. */
  canGrow: boolean;
};

export async function getEntitlements(businessId: string): Promise<Entitlements> {
  const [row] = await db().select().from(t.subscriptions)
    .innerJoin(t.subscriptionPlans, eq(t.subscriptionPlans.key, t.subscriptions.planKey)).where(eq(t.subscriptions.businessId, businessId));
  if (!row) throw new Error(`Business ${businessId} has no subscription`);
  const { subscriptions: s, subscription_plans: p } = row;
  const trialLive = s.status === "trialing" && (!s.trialEndsAt || s.trialEndsAt > new Date());
  return {
    planKey: p.key, planName: p.name, status: s.status === "trialing" && !trialLive ? "trial_ended" : s.status, trialEndsAt: s.trialEndsAt,
    limits: { ...p.limits, ...s.limitOverrides }, features: new Set(p.features),
    canGrow: trialLive || s.status === "active" || s.status === "past_due",
  };
}

export function monthStart(tz: string) { return sql`date_trunc('month', now() at time zone ${tz}) at time zone ${tz}`; }

export async function usage(businessId: string, tz: string, ex: Executor = db()): Promise<Record<keyof PlanLimits, number>> {
  const one = async (q: Promise<{ n: number }[]>) => (await q)[0]!.n;
  const [branches, programs, members, invites, customers, messages] = await Promise.all([
    one(ex.select({ n: count() }).from(t.branches).where(and(eq(t.branches.businessId, businessId), eq(t.branches.status, "active")))),
    one(ex.select({ n: count() }).from(t.loyaltyPrograms).where(and(eq(t.loyaltyPrograms.businessId, businessId), inArray(t.loyaltyPrograms.status, ["active", "paused"])))),
    one(ex.select({ n: count() }).from(t.businessMembers).where(and(eq(t.businessMembers.businessId, businessId), eq(t.businessMembers.status, "active")))),
    one(ex.select({ n: count() }).from(t.invitations).where(and(eq(t.invitations.businessId, businessId), isNull(t.invitations.acceptedAt), isNull(t.invitations.revokedAt), sql`${t.invitations.expiresAt} > now()`))),
    one(ex.select({ n: count() }).from(t.customers).where(and(eq(t.customers.businessId, businessId), isNull(t.customers.deletedAt)))),
    one(ex.select({ n: count() }).from(t.campaignMessages).where(and(eq(t.campaignMessages.businessId, businessId), gte(t.campaignMessages.createdAt, monthStart(tz)), ne(t.campaignMessages.status, "suppressed")))),
  ]);
  return { branches, programs, team: members + invites, members: customers, messagesPerMonth: messages };
}

export async function assertWithinLimit(businessId: string, tz: string, ent: Entitlements, key: keyof PlanLimits, ex?: Executor) {
  assertCanGrow(ent);
  const limit = ent.limits[key];
  if (limit === null || limit === undefined) return;
  if ((await usage(businessId, tz, ex))[key] >= limit) {
    throw new AppError(`Your ${ent.planName} plan includes ${limit} ${PLAN_LIMIT_LABELS[key].toLowerCase()}. Contact us to raise it.`, "limit");
  }
}
export function assertCanGrow(ent: Entitlements) {
  if (!ent.canGrow) throw new AppError(ent.status === "trial_ended" ? "Your trial has ended. Cards and check-in keep working. Contact us to choose a plan." : "Your plan is not active. Contact us to reactivate it.", "limit");
}
export function assertFeature(ent: Entitlements, feature: PlanFeature) {
  if (!ent.features.has(feature)) throw new AppError(`This is not part of the ${ent.planName} plan. Contact us to upgrade.`, "limit");
}
