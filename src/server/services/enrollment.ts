import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { firstName } from "@/lib/format";
import { normalizePhone } from "@/lib/validation";
import { audit } from "../audit";
import { randomCode, randomToken } from "../crypto";
import { db, t, type Tx } from "../db";
import { env } from "../env";
import { AppError } from "../errors";
import { enqueue } from "../jobs/queue";
import { actionEmail } from "../messaging/templates";
import { getEntitlements, usage } from "./plans";
import { usableReward } from "./loyalty";

export const cardUrl = (token: string) => `${env().APP_URL}/card/${token}`;
export const enrollUrl = (code: string) => `${env().APP_URL}/e/${code}`;

export async function getEnrollmentProgram(code: string) {
  const [row] = await db().select({ program: t.loyaltyPrograms, business: t.businesses }).from(t.loyaltyPrograms)
    .innerJoin(t.businesses, eq(t.businesses.id, t.loyaltyPrograms.businessId))
    .where(and(eq(t.loyaltyPrograms.enrollCode, code.toUpperCase()), isNull(t.businesses.deletedAt)));
  if (!row) return null;
  return { ...row, open: row.program.status === "active" && row.business.status === "active" };
}

export type EnrollInput = {
  code: string; branchId: string | null; name: string; phone: string; email: string | null; birthday: string | null;
  consents: { email: boolean; sms: boolean; whatsapp: boolean; wallet: boolean };
};
export const PRIVACY_WORDING = "I agree that my details are used to run this loyalty card, as described in the privacy policy.";
export const MARKETING_WORDING = "Offers and reminders from this business. Optional, and can be changed at any time.";

/**
 * Creates the customer, membership and card. If the phone or email already belongs to someone, their card is NOT shown:
 * a phone number is not proof of identity. The link goes to the email on file, or staff can open it in person.
 */
export async function enroll(input: EnrollInput): Promise<{ kind: "created"; cardToken: string } | { kind: "existing"; sentTo: string | null }> {
  const found = await getEnrollmentProgram(input.code);
  if (!found?.open) throw new AppError("This program is not accepting new members right now.", "unavailable");
  const { program, business } = found;
  const phone = normalizePhone(input.phone, business.country);
  if (!phone) throw new AppError("Enter a valid phone number.");
  let branchId = input.branchId;
  if (branchId) {
    const [b] = await db().select({ id: t.branches.id }).from(t.branches).where(and(eq(t.branches.id, branchId), eq(t.branches.businessId, business.id), eq(t.branches.status, "active")));
    branchId = b?.id ?? null;
  }
  return db().transaction(async (tx) => {
    // Two submissions of the same form must not race each other into two profiles.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${business.id}:${phone}`}, 0))`);
    const [existing] = await tx.select().from(t.customers).where(and(
      eq(t.customers.businessId, business.id), isNull(t.customers.deletedAt), input.email ? or(eq(t.customers.phone, phone), eq(t.customers.email, input.email)) : eq(t.customers.phone, phone),
    )).limit(1);
    if (existing) {
      if (existing.status === "active") {
        const membership = await findOrCreateMembership(tx, business.id, program.id, existing.id, branchId);
        if (existing.email) await sendCardLink(tx, business, existing.name, existing.email, membership.cardToken);
      }
      return { kind: "existing" as const, sentTo: existing.status === "active" && existing.email ? maskEmail(existing.email) : null };
    }
    const [customer] = await tx.insert(t.customers).values({ businessId: business.id, name: input.name, phone, email: input.email, birthday: input.birthday, homeBranchId: branchId }).returning();
    await tx.insert(t.customerConsents).values([
      { businessId: business.id, customerId: customer!.id, channel: "privacy", granted: true, source: "enrollment", wording: PRIVACY_WORDING },
      ...(["email", "sms", "whatsapp", "wallet"] as const).map((channel) => ({
        businessId: business.id, customerId: customer!.id, channel, granted: input.consents[channel] && (channel !== "email" || !!input.email), source: "enrollment", wording: MARKETING_WORDING,
      })),
    ]);
    const membership = await findOrCreateMembership(tx, business.id, program.id, customer!.id, branchId);
    if (input.email) await sendCardLink(tx, business, input.name, input.email, membership.cardToken);
    await audit(tx, { businessId: business.id, actorType: "customer", action: "customer.enrolled", entityType: "customer", entityId: customer!.id, branchId, metadata: { program: program.name } });
    await warnNearCustomerLimit(tx, business);
    return { kind: "created" as const, cardToken: membership.cardToken };
  });
}

export async function findOrCreateMembership(tx: Tx, businessId: string, programId: string, customerId: string, branchId: string | null) {
  const [created] = await tx.insert(t.loyaltyMemberships).values({ businessId, programId, customerId, branchId, cardToken: randomToken(24), memberCode: randomCode(10) })
    .onConflictDoNothing({ target: [t.loyaltyMemberships.programId, t.loyaltyMemberships.customerId] }).returning();
  if (created) return created;
  const [m] = await tx.select().from(t.loyaltyMemberships).where(and(eq(t.loyaltyMemberships.programId, programId), eq(t.loyaltyMemberships.customerId, customerId)));
  return m!;
}
async function sendCardLink(tx: Tx, business: { id: string; name: string }, name: string, email: string, token: string) {
  await enqueue(tx, "email.transactional", {
    to: email, ...actionEmail({ subject: `Your ${business.name} loyalty card`, intro: `Hi ${firstName(name)}, here is your loyalty card for ${business.name}. Keep this email so you can always find it again.`, label: "Open my card", url: cardUrl(token) }),
  }, { businessId: business.id });
}
/** Going over the allowance never turns a customer away at the counter. The owner is told instead. */
async function warnNearCustomerLimit(tx: Tx, business: { id: string; timezone: string }) {
  const { limits, planName } = await getEntitlements(business.id);
  if (limits.members === null) return;
  const { members } = await usage(business.id, business.timezone, tx);
  if (members === limits.members) await tx.insert(t.notifications).values({ businessId: business.id, type: "plan.limit", title: "Customer allowance reached", body: `Your ${planName} plan includes ${limits.members} customers. New customers can still join. Contact us to move to a larger plan.`, href: "/app/settings" });
}
const maskEmail = (e: string) => e.replace(/^(.)(.*)(@.*)$/, (_, a: string, b: string, c: string) => a + "•".repeat(Math.min(6, Math.max(2, b.length))) + c);

export async function getCard(cardToken: string) {
  if (!/^[\w-]{20,64}$/.test(cardToken)) return null;
  const [row] = await db().select({ membership: t.loyaltyMemberships, program: t.loyaltyPrograms, customer: t.customers, business: t.businesses }).from(t.loyaltyMemberships)
    .innerJoin(t.loyaltyPrograms, eq(t.loyaltyPrograms.id, t.loyaltyMemberships.programId)).innerJoin(t.customers, eq(t.customers.id, t.loyaltyMemberships.customerId))
    .innerJoin(t.businesses, eq(t.businesses.id, t.loyaltyMemberships.businessId))
    .where(and(eq(t.loyaltyMemberships.cardToken, cardToken), isNull(t.customers.deletedAt), isNull(t.businesses.deletedAt)));
  if (!row) return null;
  const [rewards, visits] = await Promise.all([
    db().select().from(t.rewards).where(and(eq(t.rewards.membershipId, row.membership.id), usableReward())).orderBy(t.rewards.earnedAt),
    db().select({ id: t.visits.id, occurredAt: t.visits.occurredAt, branch: t.branches.name }).from(t.visits).innerJoin(t.branches, eq(t.branches.id, t.visits.branchId))
      .where(and(eq(t.visits.membershipId, row.membership.id), eq(t.visits.status, "verified"))).orderBy(desc(t.visits.occurredAt)).limit(10),
  ]);
  return { ...row, rewards, visits };
}
export type CardData = NonNullable<Awaited<ReturnType<typeof getCard>>>;
