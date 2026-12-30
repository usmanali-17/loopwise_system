import { and, asc, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Channel } from "@/lib/domain";
import { normalizePhone, zOptionalDate, zOptionalEmail, zText, zUuid } from "@/lib/validation";
import { assertCan, type TenantCtx } from "../tenant";
import { audit } from "../audit";
import { db, full, t, type Executor } from "../db";
import { AppError } from "../errors";
import { enqueue } from "../jobs/queue";
import { customerInScope } from "./loyalty";
import { assertFeature } from "./plans";
import { audienceWhere, metricsColumn } from "./segments";

export type CustomerFilter = { q?: string; segment?: string; branchId?: string; programId?: string; status?: string; sort?: string; page?: number };
const c = t.customers;
const like = (q: string) => `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

async function where(ctx: TenantCtx, f: CustomerFilter): Promise<SQL | undefined> {
  const deactivated = f.status === "deactivated";
  const base = deactivated ? and(eq(c.businessId, ctx.businessId), isNull(c.deletedAt), eq(c.status, "deactivated"))
    : await audienceWhere(ctx.business, { segmentKey: f.segment || "all", branchId: f.branchId, programId: f.programId });
  const digits = f.q?.replace(/\D/g, "").replace(/^0+/, "") ?? "";
  return and(base, customerInScope(ctx), f.q ? sql`(${c.name} ilike ${like(f.q)} or ${c.email} ilike ${like(f.q)} ${digits.length >= 3 ? sql`or ${c.phone} like ${`%${digits}%`}` : sql``})` : undefined);
}
const SORTS: Record<string, SQL[]> = {
  recent: [desc(c.createdAt)], name: [asc(sql`lower(${c.name})`)], visits: [desc(c.visitCount)], last_visit: [sql`${c.lastVisitAt} desc nulls last`], quiet: [sql`${c.lastVisitAt} asc nulls first`],
};
export async function listCustomers(ctx: TenantCtx, f: CustomerFilter, size = 25) {
  assertCan(ctx, "customers.view");
  const page = Math.max(1, f.page ?? 1);
  const cond = await where(ctx, f);
  const [rows, [total]] = await Promise.all([
    db().select({
      id: c.id, name: c.name, email: c.email, phone: c.phone, status: c.status, visitCount: c.visitCount, lastVisitAt: c.lastVisitAt, createdAt: c.createdAt, metrics: metricsColumn,
      branch: sql<string | null>`(select b.name from branches b where b.id = ${full(c.homeBranchId)})`,
      programs: sql<{ name: string; stamps: number; required: number }[]>`(select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'stamps', m.current_stamps, 'required', p.stamps_required) order by m.created_at), '[]') from loyalty_memberships m join loyalty_programs p on p.id = m.program_id where m.customer_id = ${full(c.id)})`,
    }).from(c).where(cond).orderBy(...(SORTS[f.sort ?? "recent"] ?? SORTS.recent!), asc(c.id)).limit(size).offset((page - 1) * size),
    db().select({ n: sql<number>`count(*)`.mapWith(Number) }).from(c).where(cond),
  ]);
  return { rows, total: total!.n, page, size };
}
async function own(ctx: TenantCtx, id: string, ex: Executor = db()) {
  const [row] = zUuid.safeParse(id).success ? await ex.select().from(c).where(and(eq(c.id, id), eq(c.businessId, ctx.businessId), isNull(c.deletedAt), customerInScope(ctx))) : [];
  if (!row) throw new AppError("That customer was not found.", "not_found");
  return row;
}
export async function getCustomer(ctx: TenantCtx, id: string) {
  assertCan(ctx, "customers.view");
  const customer = await own(ctx, id).catch(() => null);
  if (!customer) return null;
  const [[metrics], memberships, visits, ledger, rewards, messages, notes, consents] = await Promise.all([
    db().select({ m: metricsColumn }).from(c).where(eq(c.id, id)),
    db().select({ m: t.loyaltyMemberships, p: t.loyaltyPrograms, wallets: sql<{ platform: string; status: string }[]>`(select coalesce(jsonb_agg(jsonb_build_object('platform', w.platform, 'status', w.status)), '[]') from wallet_passes w where w.membership_id = ${t.loyaltyMemberships.id})` })
      .from(t.loyaltyMemberships).innerJoin(t.loyaltyPrograms, eq(t.loyaltyPrograms.id, t.loyaltyMemberships.programId)).where(eq(t.loyaltyMemberships.customerId, id)).orderBy(asc(t.loyaltyMemberships.createdAt)),
    db().select({ id: t.visits.id, occurredAt: t.visits.occurredAt, status: t.visits.status, branch: t.branches.name, program: t.loyaltyPrograms.name, staff: t.users.name })
      .from(t.visits).innerJoin(t.branches, eq(t.branches.id, t.visits.branchId)).innerJoin(t.loyaltyPrograms, eq(t.loyaltyPrograms.id, t.visits.programId)).leftJoin(t.users, eq(t.users.id, t.visits.staffUserId))
      .where(eq(t.visits.customerId, id)).orderBy(desc(t.visits.occurredAt)).limit(100),
    db().select({ id: t.stampTransactions.id, type: t.stampTransactions.type, delta: t.stampTransactions.delta, balanceAfter: t.stampTransactions.balanceAfter, reason: t.stampTransactions.reason, createdAt: t.stampTransactions.createdAt, actor: t.users.name })
      .from(t.stampTransactions).innerJoin(t.loyaltyMemberships, eq(t.loyaltyMemberships.id, t.stampTransactions.membershipId)).leftJoin(t.users, eq(t.users.id, t.stampTransactions.actorUserId))
      .where(eq(t.loyaltyMemberships.customerId, id)).orderBy(desc(t.stampTransactions.seq)).limit(100),
    db().select({ id: t.rewards.id, title: t.rewards.title, status: t.rewards.status, earnedAt: t.rewards.earnedAt, expiresAt: t.rewards.expiresAt, closedAt: t.rewards.closedAt }).from(t.rewards).where(eq(t.rewards.customerId, id)).orderBy(desc(t.rewards.earnedAt)),
    db().select({ id: t.campaignMessages.id, channel: t.campaignMessages.channel, status: t.campaignMessages.status, createdAt: t.campaignMessages.createdAt, clickedAt: t.campaignMessages.clickedAt, campaign: t.campaigns.name, automation: t.automations.name })
      .from(t.campaignMessages).leftJoin(t.campaigns, eq(t.campaigns.id, t.campaignMessages.campaignId)).leftJoin(t.automationExecutions, eq(t.automationExecutions.id, t.campaignMessages.executionId)).leftJoin(t.automations, eq(t.automations.id, t.automationExecutions.automationId))
      .where(eq(t.campaignMessages.customerId, id)).orderBy(desc(t.campaignMessages.createdAt)).limit(50),
    db().select({ id: t.customerNotes.id, body: t.customerNotes.body, createdAt: t.customerNotes.createdAt, author: t.users.name }).from(t.customerNotes).leftJoin(t.users, eq(t.users.id, t.customerNotes.authorId)).where(eq(t.customerNotes.customerId, id)).orderBy(desc(t.customerNotes.createdAt)),
    currentConsents(db(), [id]),
  ]);
  return { customer, metrics: metrics!.m, memberships, visits, ledger, rewards, messages, notes, consents: consents.get(id) ?? {} };
}

/** Latest entry per channel wins. No entry means no consent. */
export async function currentConsents(ex: Executor, customerIds: string[]) {
  const out = new Map<string, Partial<Record<Channel | "privacy", boolean>>>();
  if (!customerIds.length) return out;
  const cc = t.customerConsents;
  const rows = await ex.selectDistinctOn([cc.customerId, cc.channel], { customerId: cc.customerId, channel: cc.channel, granted: cc.granted }).from(cc)
    .where(sql`${cc.customerId} in ${customerIds}`).orderBy(cc.customerId, cc.channel, desc(cc.createdAt), desc(cc.id));
  for (const r of rows) out.set(r.customerId, { ...out.get(r.customerId), [r.channel]: r.granted });
  return out;
}
export async function recordConsent(ex: Executor, input: { businessId: string; customerId: string; channel: Channel; granted: boolean; source: "unsubscribe" | "staff" | "customer"; wording?: string }) {
  // clock_timestamp: two changes inside one transaction must still have an order.
  await ex.insert(t.customerConsents).values({ ...input, createdAt: sql`clock_timestamp()` });
}

export const customerInput = z.object({ name: zText("a name", 100), phone: zText("a phone number", 30), email: zOptionalEmail, birthday: zOptionalDate });
export async function updateCustomer(ctx: TenantCtx, id: string, input: z.output<typeof customerInput>) {
  assertCan(ctx, "customers.manage");
  await own(ctx, id);
  const phone = normalizePhone(input.phone, ctx.business.country);
  if (!phone) throw new AppError("Enter a valid phone number.");
  const [clash] = await db().select({ id: c.id }).from(c).where(and(eq(c.businessId, ctx.businessId), isNull(c.deletedAt), sql`${c.id} <> ${id}`, input.email ? sql`(${c.phone} = ${phone} or ${c.email} = ${input.email})` : eq(c.phone, phone))).limit(1);
  if (clash) throw new AppError("Another customer already has that phone number or email.", "conflict");
  await db().transaction(async (tx) => {
    await tx.update(c).set({ ...input, phone }).where(eq(c.id, id));
    await touchCards(tx, ctx.businessId, id);
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "customer.updated", entityType: "customer", entityId: id, ipAddress: ctx.ip });
  });
}
async function touchCards(tx: Executor, businessId: string, customerId: string) {
  const cards = await tx.update(t.loyaltyMemberships).set({ version: sql`${t.loyaltyMemberships.version} + 1` }).where(eq(t.loyaltyMemberships.customerId, customerId)).returning({ id: t.loyaltyMemberships.id });
  for (const m of cards) await enqueue(tx, "wallet.sync", { membershipId: m.id }, { businessId, dedupeKey: `wallet:${m.id}` });
}
export async function addNote(ctx: TenantCtx, id: string, body: string) {
  assertCan(ctx, "customers.manage");
  await own(ctx, id);
  await db().insert(t.customerNotes).values({ businessId: ctx.businessId, customerId: id, authorId: ctx.userId, body });
}
/** Staff may record a withdrawal at any time. A grant must come from the customer. */
export async function withdrawConsent(ctx: TenantCtx, id: string, channel: Channel) {
  assertCan(ctx, "customers.manage");
  await own(ctx, id);
  await db().transaction(async (tx) => {
    await recordConsent(tx, { businessId: ctx.businessId, customerId: id, channel, granted: false, source: "staff" });
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "customer.consent_withdrawn", entityType: "customer", entityId: id, metadata: { channel }, ipAddress: ctx.ip });
  });
}
export async function setCustomerActive(ctx: TenantCtx, id: string, active: boolean) {
  assertCan(ctx, "customers.delete");
  await own(ctx, id);
  await db().transaction(async (tx) => {
    await tx.update(c).set({ status: active ? "active" : "deactivated" }).where(eq(c.id, id));
    await touchCards(tx, ctx.businessId, id);
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: active ? "customer.reactivated" : "customer.deactivated", entityType: "customer", entityId: id, ipAddress: ctx.ip });
  });
}
/** Erases everything that identifies the person. Visits and rewards stay as anonymous counts, so past reports still add up. */
export async function eraseCustomer(ctx: TenantCtx, id: string) {
  assertCan(ctx, "customers.delete");
  await own(ctx, id);
  await db().transaction(async (tx) => {
    await tx.update(c).set({ name: "Deleted customer", email: null, phone: null, birthday: null, status: "deleted", deletedAt: new Date() }).where(eq(c.id, id));
    await tx.delete(t.customerNotes).where(eq(t.customerNotes.customerId, id));
    await tx.update(t.campaignMessages).set({ recipient: "", body: "", subject: null, ctaUrl: null, status: sql`case when ${t.campaignMessages.status} = 'queued' then 'suppressed' else ${t.campaignMessages.status} end` }).where(eq(t.campaignMessages.customerId, id));
    await tx.update(t.rewards).set({ status: "cancelled", closedAt: new Date() }).where(and(eq(t.rewards.customerId, id), eq(t.rewards.status, "available")));
    await touchCards(tx, ctx.businessId, id); // the wallet job voids the passes
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "customer.erased", entityType: "customer", entityId: id, ipAddress: ctx.ip });
  });
}

/** Quotes every cell, and defuses text a spreadsheet would otherwise run as a formula. */
export const csv = (rows: unknown[][]) => "\uFEFF" + rows.map((r) => r.map((v) => {
  let s = v instanceof Date ? v.toISOString() : v == null ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^\+\d+$/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
}).join(",")).join("\r\n");

export async function exportCustomers(ctx: TenantCtx, f: CustomerFilter) {
  assertCan(ctx, "customers.export");
  assertFeature(ctx.entitlements, "exports");
  const { rows, total } = await listCustomers(ctx, { ...f, page: 1 }, 50_000);
  const consents = await currentConsents(db(), rows.map((r) => r.id));
  await audit(db(), { businessId: ctx.businessId, actorUserId: ctx.userId, action: "customers.exported", metadata: { rows: rows.length, total, filter: { ...f, q: f.q ? "[search]" : undefined } }, ipAddress: ctx.ip });
  return csv([
    ["Name", "Email", "Phone", "Status", "Enrolled (UTC)", "Branch", "Programs", "Visits", "Last visit (UTC)", "Rewards earned", "Rewards redeemed", "Email consent", "SMS consent", "WhatsApp consent"],
    ...rows.map((r) => {
      const k = consents.get(r.id) ?? {};
      return [r.name, r.email, r.phone, r.status, r.createdAt, r.branch, r.programs.map((p) => `${p.name} ${p.stamps}/${p.required}`).join("; "), r.visitCount, r.lastVisitAt, r.metrics.rewards_earned, r.metrics.rewards_redeemed, k.email ? "yes" : "no", k.sms ? "yes" : "no", k.whatsapp ? "yes" : "no"];
    }),
  ]);
}
