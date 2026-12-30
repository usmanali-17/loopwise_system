import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { normalizePhone } from "@/lib/validation";
import { assertBranch, assertCan, type TenantCtx } from "../access";
import { audit } from "../audit";
import { randomToken, signToken, verifyToken } from "../crypto";
import { db, t, type Tx } from "../db";
import { AppError } from "../errors";
import { enqueue } from "../jobs/queue";

type Membership = typeof t.loyaltyMemberships.$inferSelect;
type Program = typeof t.loyaltyPrograms.$inferSelect;
type CheckinToken = { m: string; b: string; u: string; n: string };

const CHECKIN_TTL = 5 * 60;
const FLAG_WINDOW_MINUTES = 10;
const FLAG_VISITS = 40; // one person verifying more than this in ten minutes is worth a look

export const QR_PREFIX = "LW:";
export const qrPayload = (memberCode: string) => `${QR_PREFIX}${memberCode}`;
export function parseMemberCode(input: string): string | null {
  const code = input.trim().toUpperCase().replace(/^LW:/, "").replace(/[\s-]/g, "");
  return /^[A-HJKMNP-TV-Z2-9]{10}$/.test(code) ? code : null;
}


/** Why a stamp cannot be given right now, or null if it can. Runs inside the confirming transaction and also for display. */
async function visitBlocker(ex: Tx | ReturnType<typeof db>, ctx: TenantCtx, m: Membership, p: Program, customerStatus: string, branchId: string): Promise<string | null> {
  if (p.status === "paused") return "This program is paused.";
  if (p.status !== "active") return "This program is not active.";
  if (customerStatus !== "active") return "This customer's card is deactivated.";
  const [branch] = await ex.select().from(t.branches).where(and(eq(t.branches.id, branchId), eq(t.branches.businessId, ctx.businessId)));
  if (!branch || branch.status !== "active") return "This branch is not active.";
  if (!p.allBranches) {
    const [ok] = await ex.select().from(t.programBranches).where(and(eq(t.programBranches.programId, p.id), eq(t.programBranches.branchId, branchId)));
    if (!ok) return `${p.name} is not offered at ${branch.name}.`;
  }
  const tz = ctx.business.timezone;
  const [recent] = await ex.select({
    last: sql<Date | null>`max(${t.visits.occurredAt})`.mapWith((v) => (v ? new Date(v) : null)),
    today: sql<number>`count(*) filter (where ${t.visits.occurredAt} >= date_trunc('day', now() at time zone ${tz}) at time zone ${tz})`.mapWith(Number),
  }).from(t.visits).where(and(eq(t.visits.membershipId, m.id), eq(t.visits.status, "verified"), gte(t.visits.occurredAt, sql`now() - interval '40 days'`)));
  if (recent!.last) {
    const wait = Math.ceil((recent!.last.getTime() + p.minMinutesBetweenVisits * 60_000 - Date.now()) / 60_000);
    if (wait > 0) return `Already stamped recently. The next stamp is possible in ${wait >= 120 ? `${Math.ceil(wait / 60)} hours` : `${wait} minute${wait === 1 ? "" : "s"}`}.`;
  }
  if (recent!.today >= p.maxVisitsPerDay) return `Daily limit reached (${p.maxVisitsPerDay} a day). They can be stamped again tomorrow.`;
  return null;
}

/** Exact match only, by card code, phone or email. Staff can identify the person in front of them but not browse the customer list. */
export async function lookupForCheckin(ctx: TenantCtx, query: string, branchId: string) {
  assertCan(ctx, "checkin.perform");
  assertBranch(ctx, branchId);
  const code = parseMemberCode(query);
  const email = query.includes("@") ? query.trim().toLowerCase() : null;
  const phone = !code && !email ? normalizePhone(query, ctx.business.country) : null;
  if (!code && !email && !phone) throw new AppError("Enter a full card code, phone number or email address.");
  const rows = await db().select({ m: t.loyaltyMemberships, p: t.loyaltyPrograms, c: t.customers }).from(t.loyaltyMemberships)
    .innerJoin(t.loyaltyPrograms, eq(t.loyaltyPrograms.id, t.loyaltyMemberships.programId))
    .innerJoin(t.customers, eq(t.customers.id, t.loyaltyMemberships.customerId))
    .where(and(
      eq(t.loyaltyMemberships.businessId, ctx.businessId), isNull(t.customers.deletedAt), inArray(t.loyaltyPrograms.status, ["active", "paused"]),
      code ? eq(t.loyaltyMemberships.memberCode, code) : email ? eq(t.customers.email, email) : eq(t.customers.phone, phone!),
    )).orderBy(asc(t.loyaltyMemberships.createdAt)).limit(10);
  if (!rows.length) throw new AppError("No card found. Check the code, or ask the customer to enroll with your QR code.", "not_found");
  return Promise.all(rows.map(async ({ m, p, c }) => ({
    membershipId: m.id, customerName: c.name, programName: p.name, stamps: m.currentStamps, required: p.stampsRequired, rewardTitle: p.rewardTitle,
    maxStampsPerVisit: p.maxStampsPerVisit, design: p.design, visitCount: c.visitCount, lastVisitAt: c.lastVisitAt, memberCode: m.memberCode,
    blocker: await visitBlocker(db(), ctx, m, p, c.status, branchId),
    rewards: await db().select({ id: t.rewards.id, title: t.rewards.title, description: t.rewards.description, expiresAt: t.rewards.expiresAt }).from(t.rewards)
      .where(and(eq(t.rewards.membershipId, m.id), usableReward())).orderBy(asc(t.rewards.earnedAt)),
    // Five-minute proof that this person looked up this card at this branch. Its nonce is the idempotency key.
    token: signToken("checkin", { m: m.id, b: branchId, u: ctx.userId, n: randomToken(12) } satisfies CheckinToken, CHECKIN_TTL),
  })));
}
export type CheckinCard = Awaited<ReturnType<typeof lookupForCheckin>>[number];
export const usableReward = () => and(eq(t.rewards.status, "available"), or(isNull(t.rewards.expiresAt), sql`${t.rewards.expiresAt} > now()`));

function openToken(ctx: TenantCtx, token: string): CheckinToken {
  const p = verifyToken<CheckinToken>("checkin", token);
  if (!p || p.u !== ctx.userId) throw new AppError("This check-in has expired. Scan the card again.", "conflict");
  assertBranch(ctx, p.b);
  return p;
}
/** Every balance change locks this row first, so concurrent requests for one card are handled strictly one at a time. */
async function lockMembership(tx: Tx, businessId: string, membershipId: string) {
  const [m] = await tx.select().from(t.loyaltyMemberships).where(and(eq(t.loyaltyMemberships.id, membershipId), eq(t.loyaltyMemberships.businessId, businessId))).for("update");
  if (!m) throw new AppError("That card was not found.", "not_found");
  const [p] = await tx.select().from(t.loyaltyPrograms).where(eq(t.loyaltyPrograms.id, m.programId));
  return { m, p: p! };
}
const syncWallet = (tx: Tx, businessId: string, membershipId: string) =>
  enqueue(tx, "wallet.sync", { membershipId }, { businessId, dedupeKey: `wallet:${membershipId}` });

/** Turns full cards into rewards. Returns the new balance and the rewards created. */
async function issueRewards(tx: Tx, m: Membership, p: Program, balance: number, visitId: string | null, actorUserId: string | null) {
  const earned: { id: string; title: string }[] = [];
  while (balance >= p.stampsRequired) {
    balance -= p.stampsRequired;
    const [reward] = await tx.insert(t.rewards).values({
      businessId: m.businessId, programId: p.id, membershipId: m.id, customerId: m.customerId, visitId, title: p.rewardTitle, description: p.rewardDescription,
      expiresAt: p.rewardExpiryDays ? new Date(Date.now() + p.rewardExpiryDays * 86_400_000) : null,
    }).returning({ id: t.rewards.id, title: t.rewards.title });
    await tx.insert(t.stampTransactions).values({ businessId: m.businessId, membershipId: m.id, visitId, rewardId: reward!.id, type: "reward", delta: -p.stampsRequired, balanceAfter: balance, actorUserId });
    await enqueue(tx, "automation.event", { trigger: "reward_available", membershipId: m.id, occurrence: reward!.id }, { businessId: m.businessId });
    earned.push(reward!);
  }
  return { balance, earned };
}
async function refreshCustomerVisits(tx: Tx, customerId: string) {
  await tx.execute(sql`
    update customers c set visit_count = v.n, first_visit_at = v.first, last_visit_at = v.last, updated_at = now()
    from (select count(*)::int n, min(occurred_at) first, max(occurred_at) last from visits where customer_id = ${customerId} and status = 'verified') v
    where c.id = ${customerId}`);
}

export type VisitResult = { visitId: string; stamps: number; required: number; earned: { id: string; title: string }[]; customerName: string; replayed: boolean };

export async function confirmVisit(ctx: TenantCtx, input: { token: string; stamps: number }): Promise<VisitResult> {
  assertCan(ctx, "checkin.perform");
  const tok = openToken(ctx, input.token);
  return db().transaction(async (tx) => {
    const { m, p } = await lockMembership(tx, ctx.businessId, tok.m);
    const [c] = await tx.select().from(t.customers).where(eq(t.customers.id, m.customerId));
    const [done] = await tx.select().from(t.visits).where(and(eq(t.visits.businessId, ctx.businessId), eq(t.visits.idempotencyKey, tok.n)));
    if (done) {
      const earned = await tx.select({ id: t.rewards.id, title: t.rewards.title }).from(t.rewards).where(eq(t.rewards.visitId, done.id));
      return { visitId: done.id, stamps: m.currentStamps, required: p.stampsRequired, earned, customerName: c!.name, replayed: true };
    }
    if (!Number.isInteger(input.stamps) || input.stamps < 1 || input.stamps > p.maxStampsPerVisit) throw new AppError(`This program allows up to ${p.maxStampsPerVisit} stamp${p.maxStampsPerVisit === 1 ? "" : "s"} a visit.`);
    const blocker = await visitBlocker(tx, ctx, m, p, c!.status, tok.b);
    if (blocker) throw new AppError(blocker, "conflict");

    const [velocity] = await tx.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(t.visits)
      .where(and(eq(t.visits.staffUserId, ctx.userId), eq(t.visits.businessId, ctx.businessId), gte(t.visits.occurredAt, sql`now() - make_interval(mins => ${FLAG_WINDOW_MINUTES})`)));
    const flagged = velocity!.n >= FLAG_VISITS;
    const [visit] = await tx.insert(t.visits).values({
      businessId: ctx.businessId, branchId: tok.b, programId: p.id, membershipId: m.id, customerId: m.customerId, staffUserId: ctx.userId, idempotencyKey: tok.n, flagged,
    }).returning();
    const stamped = m.currentStamps + input.stamps;
    await tx.insert(t.stampTransactions).values({ businessId: ctx.businessId, membershipId: m.id, visitId: visit!.id, type: "earn", delta: input.stamps, balanceAfter: stamped, actorUserId: ctx.userId });
    const { balance, earned } = await issueRewards(tx, m, p, stamped, visit!.id, ctx.userId);
    await tx.update(t.loyaltyMemberships).set({ currentStamps: balance, lifetimeStamps: m.lifetimeStamps + input.stamps, lastStampAt: new Date(), version: m.version + 1 }).where(eq(t.loyaltyMemberships.id, m.id));
    await refreshCustomerVisits(tx, m.customerId);

    await syncWallet(tx, ctx.businessId, m.id);
    if (c!.visitCount === 0) await enqueue(tx, "automation.event", { trigger: "first_visit", membershipId: m.id, occurrence: "first" }, { businessId: ctx.businessId });
    for (let s = m.currentStamps + 1; s <= stamped; s++) {
      await enqueue(tx, "automation.event", { trigger: "milestone", membershipId: m.id, occurrence: `${visit!.id}:${s}`, stamps: s }, { businessId: ctx.businessId });
    }
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "visit.verified", entityType: "customer", entityId: m.customerId, branchId: tok.b, metadata: { visitId: visit!.id, stamps: input.stamps, program: p.name, rewards: earned.length }, ipAddress: ctx.ip });
    if (flagged && velocity!.n === FLAG_VISITS) {
      await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, actorType: "system", action: "visit.unusual_volume", branchId: tok.b, metadata: { visits: velocity!.n + 1, minutes: FLAG_WINDOW_MINUTES } });
      await tx.insert(t.notifications).values({ businessId: ctx.businessId, type: "visit.unusual_volume", title: "Unusual check-in volume", body: `${ctx.userName} verified more than ${FLAG_VISITS} visits in ${FLAG_WINDOW_MINUTES} minutes.`, href: "/app/team" });
    }
    return { visitId: visit!.id, stamps: balance, required: p.stampsRequired, earned, customerName: c!.name, replayed: false };
  });
}

export async function redeemReward(ctx: TenantCtx, input: { token: string; rewardId: string }) {
  assertCan(ctx, "rewards.redeem");
  const tok = openToken(ctx, input.token);
  return db().transaction(async (tx) => {
    const { m, p } = await lockMembership(tx, ctx.businessId, tok.m);
    const [reward] = await tx.select().from(t.rewards).where(and(eq(t.rewards.id, input.rewardId), eq(t.rewards.membershipId, m.id))).for("update");
    if (!reward) throw new AppError("That reward does not belong to this card.", "not_found");
    const key = `${tok.n}:${reward.id}`;
    const [done] = await tx.select().from(t.rewardRedemptions).where(eq(t.rewardRedemptions.rewardId, reward.id));
    if (done) {
      if (done.idempotencyKey === key) return { title: reward.title, redeemedAt: done.redeemedAt, replayed: true };
      throw new AppError("This reward has already been redeemed.", "conflict");
    }
    if (reward.status !== "available") throw new AppError(`This reward is ${reward.status}.`, "conflict");
    if (reward.expiresAt && reward.expiresAt <= new Date()) throw new AppError("This reward has expired.", "conflict");
    const [branch] = await tx.select().from(t.branches).where(and(eq(t.branches.id, tok.b), eq(t.branches.businessId, ctx.businessId), eq(t.branches.status, "active")));
    if (!branch) throw new AppError("This branch is not active.", "conflict");
    if (!p.allBranches) {
      const [ok] = await tx.select().from(t.programBranches).where(and(eq(t.programBranches.programId, p.id), eq(t.programBranches.branchId, tok.b)));
      if (!ok) throw new AppError(`${p.name} rewards cannot be used at ${branch.name}.`, "conflict");
    }
    const [redemption] = await tx.insert(t.rewardRedemptions).values({ businessId: ctx.businessId, rewardId: reward.id, branchId: tok.b, staffUserId: ctx.userId, idempotencyKey: key }).returning();
    await tx.update(t.rewards).set({ status: "redeemed", closedAt: redemption!.redeemedAt }).where(eq(t.rewards.id, reward.id));
    await tx.update(t.loyaltyMemberships).set({ version: m.version + 1 }).where(eq(t.loyaltyMemberships.id, m.id));
    await syncWallet(tx, ctx.businessId, m.id);
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "reward.redeemed", entityType: "customer", entityId: m.customerId, branchId: tok.b, metadata: { rewardId: reward.id, title: reward.title }, ipAddress: ctx.ip });
    return { title: reward.title, redeemedAt: redemption!.redeemedAt, replayed: false };
  });
}

/** Managers limited to certain branches may only correct cards whose customer belongs to, or has visited, one of them. */
export function customerInScope(ctx: TenantCtx) {
  if (!ctx.branchIds) return undefined;
  if (!ctx.branchIds.length) return sql`false`;
  return or(
    inArray(t.customers.homeBranchId, ctx.branchIds),
    sql`exists (select 1 from ${t.visits} v where v.customer_id = ${t.customers.id} and v.branch_id in ${ctx.branchIds})`,
  );
}
async function assertCustomerScope(tx: Tx, ctx: TenantCtx, customerId: string) {
  const [ok] = await tx.select({ id: t.customers.id }).from(t.customers).where(and(eq(t.customers.id, customerId), eq(t.customers.businessId, ctx.businessId), customerInScope(ctx)));
  if (!ok) throw new AppError("That customer was not found.", "not_found");
}

export async function adjustStamps(ctx: TenantCtx, input: { membershipId: string; delta: number; reason: string }) {
  assertCan(ctx, "stamps.adjust");
  if (!Number.isInteger(input.delta) || input.delta === 0 || Math.abs(input.delta) > 30) throw new AppError("Enter a change between -30 and 30.");
  if (!input.reason.trim()) throw new AppError("Give a reason for the correction.");
  return db().transaction(async (tx) => {
    const { m, p } = await lockMembership(tx, ctx.businessId, input.membershipId);
    await assertCustomerScope(tx, ctx, m.customerId);
    const next = m.currentStamps + input.delta;
    if (next < 0) throw new AppError(`This card only has ${m.currentStamps} stamp${m.currentStamps === 1 ? "" : "s"}.`);
    await tx.insert(t.stampTransactions).values({ businessId: ctx.businessId, membershipId: m.id, type: "adjust", delta: input.delta, balanceAfter: next, reason: input.reason.trim(), actorUserId: ctx.userId });
    const { balance, earned } = await issueRewards(tx, m, p, next, null, ctx.userId);
    await tx.update(t.loyaltyMemberships).set({ currentStamps: balance, lifetimeStamps: Math.max(0, m.lifetimeStamps + input.delta), version: m.version + 1 }).where(eq(t.loyaltyMemberships.id, m.id));
    await syncWallet(tx, ctx.businessId, m.id);
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "stamps.adjusted", entityType: "customer", entityId: m.customerId, metadata: { delta: input.delta, reason: input.reason.trim() }, ipAddress: ctx.ip });
    return { stamps: balance, earned };
  });
}

/** Reverses a mistaken visit, including a reward it produced, unless that reward has already been handed over. */
export async function voidVisit(ctx: TenantCtx, input: { visitId: string; reason: string }) {
  assertCan(ctx, "stamps.adjust");
  if (!input.reason.trim()) throw new AppError("Give a reason for voiding this visit.");
  return db().transaction(async (tx) => {
    const [found] = await tx.select().from(t.visits).where(and(eq(t.visits.id, input.visitId), eq(t.visits.businessId, ctx.businessId)));
    if (!found) throw new AppError("That visit was not found.", "not_found");
    assertBranch(ctx, found.branchId);
    const { m } = await lockMembership(tx, ctx.businessId, found.membershipId);
    const [visit] = await tx.select().from(t.visits).where(eq(t.visits.id, found.id)); // re-read under the lock
    if (visit!.status === "voided") throw new AppError("This visit is already voided.", "conflict");
    const rewards = await tx.select().from(t.rewards).where(eq(t.rewards.visitId, visit!.id)).for("update");
    if (rewards.some((r) => r.status === "redeemed")) throw new AppError("The reward from this visit was already redeemed, so the visit cannot be voided.", "conflict");
    const ledger = await tx.select().from(t.stampTransactions).where(eq(t.stampTransactions.visitId, visit!.id));
    const net = ledger.reduce((sum, l) => sum + l.delta, 0);
    const balance = m.currentStamps - net;
    if (balance < 0) throw new AppError("The stamps from this visit have already been used, so it cannot be voided.", "conflict");
    await tx.insert(t.stampTransactions).values({ businessId: ctx.businessId, membershipId: m.id, visitId: visit!.id, type: "void", delta: -net, balanceAfter: balance, reason: input.reason.trim(), actorUserId: ctx.userId });
    if (rewards.length) await tx.update(t.rewards).set({ status: "cancelled", closedAt: new Date() }).where(and(eq(t.rewards.visitId, visit!.id), eq(t.rewards.status, "available")));
    await tx.update(t.visits).set({ status: "voided", voidedAt: new Date() }).where(eq(t.visits.id, visit!.id));
    const gained = ledger.filter((l) => l.type === "earn").reduce((sum, l) => sum + l.delta, 0);
    await tx.update(t.loyaltyMemberships).set({ currentStamps: balance, lifetimeStamps: Math.max(0, m.lifetimeStamps - gained), version: m.version + 1 }).where(eq(t.loyaltyMemberships.id, m.id));
    await refreshCustomerVisits(tx, m.customerId);
    await syncWallet(tx, ctx.businessId, m.id);
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "visit.voided", entityType: "customer", entityId: m.customerId, branchId: visit!.branchId, metadata: { visitId: visit!.id, reason: input.reason.trim() }, ipAddress: ctx.ip });
    return { stamps: balance };
  });
}

export async function cancelReward(ctx: TenantCtx, input: { rewardId: string; reason: string }) {
  assertCan(ctx, "rewards.manage");
  if (!input.reason.trim()) throw new AppError("Give a reason for cancelling this reward.");
  return db().transaction(async (tx) => {
    const [r] = await tx.select().from(t.rewards).where(and(eq(t.rewards.id, input.rewardId), eq(t.rewards.businessId, ctx.businessId)));
    if (!r) throw new AppError("That reward was not found.", "not_found");
    const { m } = await lockMembership(tx, ctx.businessId, r.membershipId);
    const [closed] = await tx.update(t.rewards).set({ status: "cancelled", closedAt: new Date() }).where(and(eq(t.rewards.id, r.id), eq(t.rewards.status, "available"))).returning();
    if (!closed) throw new AppError("Only an available reward can be cancelled.", "conflict");
    await tx.update(t.loyaltyMemberships).set({ version: m.version + 1 }).where(eq(t.loyaltyMemberships.id, m.id));
    await syncWallet(tx, ctx.businessId, m.id);
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "reward.cancelled", entityType: "customer", entityId: r.customerId, metadata: { rewardId: r.id, reason: input.reason.trim() }, ipAddress: ctx.ip });
  });
}

/** Daily job. Each card is handled in its own short transaction, so one failure cannot hold up the rest. */
export async function expireRewardsAndStamps() {
  const due = await db().select({ id: t.rewards.id, membershipId: t.rewards.membershipId, businessId: t.rewards.businessId }).from(t.rewards)
    .where(and(eq(t.rewards.status, "available"), lte(t.rewards.expiresAt, sql`now()`)));
  for (const r of due) {
    await db().transaction(async (tx) => {
      const { m } = await lockMembership(tx, r.businessId, r.membershipId);
      const [done] = await tx.update(t.rewards).set({ status: "expired", closedAt: new Date() }).where(and(eq(t.rewards.id, r.id), eq(t.rewards.status, "available"))).returning();
      if (!done) return;
      await tx.update(t.loyaltyMemberships).set({ version: m.version + 1 }).where(eq(t.loyaltyMemberships.id, m.id));
      await syncWallet(tx, r.businessId, m.id);
    });
  }
  const lapsed = sql`${t.loyaltyMemberships.lastStampAt} < now() - make_interval(days => ${t.loyaltyPrograms.stampExpiryDays})`;
  const stale = await db().select({ id: t.loyaltyMemberships.id, businessId: t.loyaltyMemberships.businessId }).from(t.loyaltyMemberships)
    .innerJoin(t.loyaltyPrograms, eq(t.loyaltyPrograms.id, t.loyaltyMemberships.programId))
    .where(and(sql`${t.loyaltyPrograms.stampExpiryDays} is not null`, sql`${t.loyaltyMemberships.currentStamps} > 0`, lapsed));
  for (const s of stale) {
    await db().transaction(async (tx) => {
      const { m, p } = await lockMembership(tx, s.businessId, s.id);
      if (!m.currentStamps || !p.stampExpiryDays || !m.lastStampAt || m.lastStampAt.getTime() > Date.now() - p.stampExpiryDays * 86_400_000) return;
      await tx.insert(t.stampTransactions).values({ businessId: m.businessId, membershipId: m.id, type: "expire", delta: -m.currentStamps, balanceAfter: 0, reason: `No visit for ${p.stampExpiryDays} days` });
      await tx.update(t.loyaltyMemberships).set({ currentStamps: 0, version: m.version + 1 }).where(eq(t.loyaltyMemberships.id, m.id));
      await syncWallet(tx, m.businessId, m.id);
    });
  }
  return { rewards: due.length, cards: stale.length };
}

export async function listRewards(ctx: TenantCtx, f: { status?: string; page?: number }) {
  assertCan(ctx, "rewards.view");
  const size = 25, page = Math.max(1, f.page ?? 1);
  const where = and(eq(t.rewards.businessId, ctx.businessId), f.status ? eq(t.rewards.status, f.status) : undefined, customerInScope(ctx));
  const rows = await db().select({
    id: t.rewards.id, title: t.rewards.title, status: t.rewards.status, earnedAt: t.rewards.earnedAt, expiresAt: t.rewards.expiresAt,
    customerId: t.customers.id, customer: t.customers.name, program: t.loyaltyPrograms.name, redeemedAt: t.rewardRedemptions.redeemedAt, branch: t.branches.name, staff: t.users.name,
    total: sql<number>`count(*) over ()`.mapWith(Number),
  }).from(t.rewards).innerJoin(t.customers, eq(t.customers.id, t.rewards.customerId)).innerJoin(t.loyaltyPrograms, eq(t.loyaltyPrograms.id, t.rewards.programId))
    .leftJoin(t.rewardRedemptions, eq(t.rewardRedemptions.rewardId, t.rewards.id)).leftJoin(t.branches, eq(t.branches.id, t.rewardRedemptions.branchId)).leftJoin(t.users, eq(t.users.id, t.rewardRedemptions.staffUserId))
    .where(where).orderBy(desc(t.rewards.earnedAt)).limit(size).offset((page - 1) * size);
  const counts = await db().select({ status: t.rewards.status, n: sql<number>`count(*)`.mapWith(Number) }).from(t.rewards)
    .innerJoin(t.customers, eq(t.customers.id, t.rewards.customerId)).where(and(eq(t.rewards.businessId, ctx.businessId), customerInScope(ctx))).groupBy(t.rewards.status);
  // "In progress" and "eligible" are positions on a card rather than stored rewards.
  const [progress] = await db().select({
    inProgress: sql<number>`count(*) filter (where ${t.loyaltyMemberships.currentStamps} > 0)`.mapWith(Number),
    oneAway: sql<number>`count(*) filter (where ${t.loyaltyPrograms.stampsRequired} - ${t.loyaltyMemberships.currentStamps} = 1)`.mapWith(Number),
  }).from(t.loyaltyMemberships).innerJoin(t.loyaltyPrograms, eq(t.loyaltyPrograms.id, t.loyaltyMemberships.programId))
    .innerJoin(t.customers, eq(t.customers.id, t.loyaltyMemberships.customerId)).where(and(eq(t.loyaltyMemberships.businessId, ctx.businessId), isNull(t.customers.deletedAt), customerInScope(ctx)));
  return { rows, total: rows[0]?.total ?? 0, page, size, counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) as Record<string, number>, progress: progress! };
}
