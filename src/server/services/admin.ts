import { and, count, desc, eq, gt, ilike, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { PLAN_FEATURES, type PlanFeature } from "@/lib/domain";
import { zBool, zInt, zOptional, zOptionalDate, zOptionalInt, zText, zUuid } from "@/lib/validation";
import { audit } from "../audit";
import { db, full, t } from "../db";
import { AppError } from "../errors";
import { enqueue } from "../jobs/queue";
import { getEntitlements, usage } from "./plans";

/** Callers are gated by requireAdminPage / adminAction. Every change is written to the audit log with the admin as actor. */
type Admin = { id: string };
const PAGE = 30;
const n = (q: ReturnType<typeof sql>) => sql<number>`(${q})`.mapWith(Number);

export async function platformOverview() {
  const { rows: [totals] } = await db().execute<Record<string, number>>(sql`
    select (select count(*) from businesses where deleted_at is null)::int businesses,
      (select count(distinct v.business_id) from visits v where v.occurred_at > now() - interval '30 days' and v.status = 'verified')::int active,
      (select count(*) from businesses where status = 'suspended')::int suspended,
      (select count(*) from customers where deleted_at is null)::int customers, (select count(*) from loyalty_programs where status in ('active','paused'))::int programs,
      (select count(*) from visits where status = 'verified')::int visits, (select count(*) from visits where status = 'verified' and occurred_at > now() - interval '24 hours')::int visits_day,
      (select count(*) from leads where status = 'new')::int leads`);
  const [plans, jobs, integrations, daily] = await Promise.all([
    db().select({ key: t.subscriptionPlans.key, name: t.subscriptionPlans.name, status: t.subscriptions.status, n: count(t.subscriptions.id) }).from(t.subscriptionPlans).leftJoin(t.subscriptions, eq(t.subscriptions.planKey, t.subscriptionPlans.key)).groupBy(t.subscriptionPlans.key, t.subscriptionPlans.name, t.subscriptions.status, t.subscriptionPlans.sortOrder).orderBy(t.subscriptionPlans.sortOrder),
    jobHealth(),
    db().select().from(t.integrationSettings),
    db().execute<{ bucket: string; visits: number; customers: number; businesses: number }>(sql`
      select to_char(d, 'YYYY-MM-DD') bucket, (select count(*) from visits v where v.status = 'verified' and v.occurred_at >= d and v.occurred_at < d + interval '1 day')::int visits,
        (select count(*) from customers c where c.created_at >= d and c.created_at < d + interval '1 day')::int customers, (select count(*) from businesses b where b.created_at >= d and b.created_at < d + interval '1 day')::int businesses
      from generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') d order by d`),
  ]);
  return { totals: totals!, plans, jobs, integrations, daily: daily.rows };
}
export async function jobHealth() {
  const { rows: [r] } = await db().execute<{ queued: number; overdue: number; running: number; dead: number; done_day: number; oldest_seconds: number | null }>(sql`
    select count(*) filter (where status = 'queued')::int queued, count(*) filter (where status = 'queued' and run_at < now() - interval '5 minutes')::int overdue, count(*) filter (where status = 'running')::int running,
      count(*) filter (where status = 'dead')::int dead, count(*) filter (where status = 'succeeded' and finished_at > now() - interval '24 hours')::int done_day,
      extract(epoch from now() - min(run_at) filter (where status = 'queued' and run_at < now()))::int oldest_seconds from background_jobs`);
  return r!;
}
const like = (q: string) => `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

export async function listBusinesses(f: { q?: string; status?: string; plan?: string; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const rows = await db().select({
    id: t.businesses.id, name: t.businesses.name, category: t.businesses.category, country: t.businesses.country, status: t.businesses.status, createdAt: t.businesses.createdAt, plan: t.subscriptionPlans.name, subscription: t.subscriptions.status, trialEndsAt: t.subscriptions.trialEndsAt,
    customers: n(sql`select count(*) from customers c where c.business_id = ${full(t.businesses.id)} and c.deleted_at is null`), visits30: n(sql`select count(*) from visits v where v.business_id = ${full(t.businesses.id)} and v.status = 'verified' and v.occurred_at > now() - interval '30 days'`), total: sql<number>`count(*) over ()`.mapWith(Number),
  }).from(t.businesses).innerJoin(t.subscriptions, eq(t.subscriptions.businessId, t.businesses.id)).innerJoin(t.subscriptionPlans, eq(t.subscriptionPlans.key, t.subscriptions.planKey))
    .where(and(isNull(t.businesses.deletedAt), f.q ? or(ilike(t.businesses.name, like(f.q)), ilike(t.businesses.contactEmail, like(f.q)), ilike(t.businesses.slug, like(f.q))) : undefined, f.status === "active" || f.status === "suspended" ? eq(t.businesses.status, f.status) : undefined, f.plan ? eq(t.subscriptions.planKey, f.plan) : undefined))
    .orderBy(desc(t.businesses.createdAt)).limit(PAGE).offset((page - 1) * PAGE);
  return { rows, total: rows[0]?.total ?? 0, page, size: PAGE };
}
export async function getBusiness(id: string) {
  if (!zUuid.safeParse(id).success) return null;
  const [business] = await db().select().from(t.businesses).where(eq(t.businesses.id, id));
  if (!business) return null;
  const [entitlements, used, [subscription], members, branches, programs, logs] = await Promise.all([
    getEntitlements(id), usage(id, business.timezone), db().select().from(t.subscriptions).where(eq(t.subscriptions.businessId, id)),
    db().select({ name: t.users.name, email: t.users.email, role: t.businessMembers.roleKey, status: t.businessMembers.status, verified: t.users.emailVerified }).from(t.businessMembers).innerJoin(t.users, eq(t.users.id, t.businessMembers.userId)).where(eq(t.businessMembers.businessId, id)).orderBy(t.businessMembers.createdAt),
    db().select().from(t.branches).where(eq(t.branches.businessId, id)).orderBy(t.branches.createdAt),
    db().select({ id: t.loyaltyPrograms.id, name: t.loyaltyPrograms.name, status: t.loyaltyPrograms.status, members: n(sql`select count(*) from loyalty_memberships m where m.program_id = ${full(t.loyaltyPrograms.id)}`) }).from(t.loyaltyPrograms).where(eq(t.loyaltyPrograms.businessId, id)),
    listAudit({ businessId: id }),
  ]);
  const { rows: [progress] } = await db().execute<Record<string, boolean>>(sql`select exists(select 1 from customers where business_id = ${id}) customers, exists(select 1 from visits where business_id = ${id}) visits, exists(select 1 from campaigns where business_id = ${id} and started_at is not null) campaigns`);
  return { business, entitlements, usage: used, subscription: subscription!, members, branches, programs, logs: logs.rows.slice(0, 20), progress: progress! };
}
export async function setBusinessStatus(admin: Admin, id: string, status: "active" | "suspended", reason: string | null) {
  if (status === "suspended" && !reason) throw new AppError("Give a reason. The business owner will see it.");
  await db().transaction(async (tx) => {
    const [row] = await tx.update(t.businesses).set({ status, suspendedReason: status === "suspended" ? reason : null }).where(eq(t.businesses.id, id)).returning();
    if (!row) throw new AppError("That business was not found.", "not_found");
    await audit(tx, { businessId: id, actorUserId: admin.id, actorType: "support", action: `business.${status === "active" ? "reactivated" : "suspended"}`, entityType: "business", entityId: id, metadata: { reason } });
  });
}
export const subscriptionInput = z.object({ planKey: z.string().min(1), status: z.enum(["trialing", "active", "past_due", "cancelled"]), trialEndsOn: zOptionalDate, branches: zOptionalInt(1, 10_000), programs: zOptionalInt(1, 10_000), team: zOptionalInt(1, 100_000), members: zOptionalInt(1, 100_000_000), messagesPerMonth: zOptionalInt(0, 100_000_000) })
  .refine((v) => v.status !== "trialing" || v.trialEndsOn, { path: ["trialEndsOn"], message: "A trial needs an end date." });
export async function updateSubscription(admin: Admin, businessId: string, input: z.output<typeof subscriptionInput>) {
  const { planKey, status, trialEndsOn, ...limits } = input;
  const limitOverrides = Object.fromEntries(Object.entries(limits).filter(([, v]) => v !== null));
  await db().transaction(async (tx) => {
    const [plan] = await tx.select().from(t.subscriptionPlans).where(eq(t.subscriptionPlans.key, planKey));
    if (!plan) throw new AppError("That plan was not found.", "not_found");
    const [before] = await tx.select().from(t.subscriptions).where(eq(t.subscriptions.businessId, businessId)).for("update");
    await tx.update(t.subscriptions).set({ planKey, status, trialEndsAt: trialEndsOn ? new Date(`${trialEndsOn}T23:59:59Z`) : null, limitOverrides }).where(eq(t.subscriptions.businessId, businessId));
    await audit(tx, { businessId, actorUserId: admin.id, actorType: "support", action: "subscription.updated", entityType: "business", entityId: businessId, metadata: { from: { plan: before?.planKey, status: before?.status }, to: { plan: planKey, status, limitOverrides } } });
  });
}
export const planInput = z.object({
  name: zText("a name", 40), tagline: zText("a tagline", 160), priceAmount: z.preprocess((v) => (v === "" || v == null ? null : String(v)), z.string().regex(/^\d{1,9}(\.\d{1,2})?$/, "Enter an amount like 4500 or 49.99.").nullable()), priceCurrency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a three-letter code like PKR."), priceInterval: z.enum(["month", "year"]), trialDays: zInt(0, 365), isPublic: zBool,
  branches: zOptionalInt(1, 10_000), programs: zOptionalInt(1, 10_000), team: zOptionalInt(1, 100_000), members: zOptionalInt(1, 100_000_000), messagesPerMonth: zOptionalInt(0, 100_000_000),
  features: z.array(z.enum(Object.keys(PLAN_FEATURES) as [PlanFeature, ...PlanFeature[]])).default([]),
});
export async function updatePlan(admin: Admin, key: string, input: z.output<typeof planInput>) {
  const { branches, programs, team, members, messagesPerMonth, ...rest } = input;
  await db().transaction(async (tx) => {
    const [row] = await tx.update(t.subscriptionPlans).set({ ...rest, limits: { branches, programs, team, members, messagesPerMonth } }).where(eq(t.subscriptionPlans.key, key)).returning();
    if (!row) throw new AppError("That plan was not found.", "not_found");
    await audit(tx, { actorUserId: admin.id, actorType: "support", action: "plan.updated", entityType: "plan", entityId: key });
  });
}
export async function listUsers(f: { q?: string; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const rows = await db().select({
    id: t.users.id, name: t.users.name, email: t.users.email, emailVerified: t.users.emailVerified, platformRole: t.users.platformRole, disabledAt: t.users.disabledAt, createdAt: t.users.createdAt, total: sql<number>`count(*) over ()`.mapWith(Number),
    memberships: sql<{ id: string; name: string; role: string }[]>`(select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'role', bm.role_key)), '[]') from business_members bm join businesses b on b.id = bm.business_id where bm.user_id = ${full(t.users.id)})`,
  }).from(t.users).where(f.q ? or(ilike(t.users.name, like(f.q)), ilike(t.users.email, like(f.q))) : undefined).orderBy(desc(t.users.createdAt)).limit(PAGE).offset((page - 1) * PAGE);
  return { rows, total: rows[0]?.total ?? 0, page, size: PAGE };
}
export async function setUserDisabled(admin: Admin, userId: string, disabled: boolean) {
  if (userId === admin.id) throw new AppError("You cannot disable your own account.", "forbidden");
  await db().transaction(async (tx) => {
    const [row] = await tx.update(t.users).set({ disabledAt: disabled ? new Date() : null }).where(eq(t.users.id, userId)).returning();
    if (!row) throw new AppError("That user was not found.", "not_found");
    if (disabled) await tx.delete(t.sessions).where(eq(t.sessions.userId, userId));
    await audit(tx, { actorUserId: admin.id, actorType: "support", action: disabled ? "user.disabled" : "user.enabled", entityType: "user", entityId: userId });
  });
}
export async function listJobs(f: { status?: string; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const status = f.status && ["queued", "running", "succeeded", "dead"].includes(f.status) ? f.status : "dead";
  // Payloads may hold one-time links, so they are never shown here.
  const rows = await db().select({ id: t.backgroundJobs.id, type: t.backgroundJobs.type, status: t.backgroundJobs.status, attempts: t.backgroundJobs.attempts, maxAttempts: t.backgroundJobs.maxAttempts, lastError: t.backgroundJobs.lastError, runAt: t.backgroundJobs.runAt, createdAt: t.backgroundJobs.createdAt, finishedAt: t.backgroundJobs.finishedAt, business: t.businesses.name, businessId: t.businesses.id, total: sql<number>`count(*) over ()`.mapWith(Number) })
    .from(t.backgroundJobs).leftJoin(t.businesses, eq(t.businesses.id, t.backgroundJobs.businessId)).where(eq(t.backgroundJobs.status, status)).orderBy(desc(t.backgroundJobs.createdAt)).limit(PAGE).offset((page - 1) * PAGE);
  return { rows, total: rows[0]?.total ?? 0, page, size: PAGE, status, health: await jobHealth() };
}
export async function retryJob(admin: Admin, id: string) {
  await db().transaction(async (tx) => {
    const [job] = await tx.update(t.backgroundJobs).set({ status: "queued", attempts: 0, runAt: new Date(), finishedAt: null, dedupeKey: null }).where(and(eq(t.backgroundJobs.id, id), eq(t.backgroundJobs.status, "dead"))).returning();
    if (!job) throw new AppError("Only a failed job can be retried.", "conflict");
    await audit(tx, { businessId: job.businessId, actorUserId: admin.id, actorType: "support", action: "job.retried", entityType: "job", entityId: id, metadata: { type: job.type } });
  });
}
export const requestIntegrationCheck = () => enqueue(db(), "integrations.check", {}, { dedupeKey: "integrations.check" });

export async function listAudit(f: { businessId?: string; q?: string; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  const rows = await db().select({ id: t.auditLogs.id, action: t.auditLogs.action, actorType: t.auditLogs.actorType, metadata: t.auditLogs.metadata, createdAt: t.auditLogs.createdAt, ipAddress: t.auditLogs.ipAddress, actor: t.users.email, business: t.businesses.name, businessId: t.businesses.id, total: sql<number>`count(*) over ()`.mapWith(Number) })
    .from(t.auditLogs).leftJoin(t.users, eq(t.users.id, t.auditLogs.actorUserId)).leftJoin(t.businesses, eq(t.businesses.id, t.auditLogs.businessId))
    .where(and(f.businessId ? eq(t.auditLogs.businessId, f.businessId) : undefined, f.q ? or(ilike(t.auditLogs.action, like(f.q)), ilike(t.users.email, like(f.q)), ilike(t.businesses.name, like(f.q))) : undefined)).orderBy(desc(t.auditLogs.createdAt)).limit(PAGE).offset((page - 1) * PAGE);
  return { rows, total: rows[0]?.total ?? 0, page, size: PAGE };
}
export async function failedCampaigns() {
  return db().select({ id: t.campaigns.id, name: t.campaigns.name, channel: t.campaigns.channel, business: t.businesses.name, businessId: t.businesses.id, failed: sql<number>`count(*)`.mapWith(Number), error: sql<string>`max(${t.campaignMessages.error})`, last: sql<Date>`max(${t.campaignMessages.createdAt})`.mapWith((v) => new Date(v)) })
    .from(t.campaignMessages).innerJoin(t.campaigns, eq(t.campaigns.id, t.campaignMessages.campaignId)).innerJoin(t.businesses, eq(t.businesses.id, t.campaigns.businessId)).where(eq(t.campaignMessages.status, "failed")).groupBy(t.campaigns.id, t.businesses.id).orderBy(sql`max(${t.campaignMessages.createdAt}) desc`).limit(20);
}
export async function walletHealth() {
  return db().select({ platform: t.walletPasses.platform, passes: count(), installed: n(sql`count(*) filter (where ${t.walletPasses.status} = 'installed')`), failing: n(sql`count(*) filter (where ${t.walletPasses.lastError} is not null)`), behind: n(sql`count(*) filter (where ${t.walletPasses.syncedVersion} < ${t.loyaltyMemberships.version} and ${t.walletPasses.status} = 'installed')`) })
    .from(t.walletPasses).innerJoin(t.loyaltyMemberships, eq(t.loyaltyMemberships.id, t.walletPasses.membershipId)).groupBy(t.walletPasses.platform);
}

/* Support access: read-only, one hour, always with a reason, and visible to the business in its own activity log. */
export async function startSupport(admin: Admin, businessId: string, reason: string) {
  await db().transaction(async (tx) => {
    await tx.update(t.supportSessions).set({ endedAt: new Date() }).where(and(eq(t.supportSessions.adminUserId, admin.id), isNull(t.supportSessions.endedAt)));
    await tx.insert(t.supportSessions).values({ adminUserId: admin.id, businessId, reason, expiresAt: new Date(Date.now() + 3_600_000) });
    await audit(tx, { businessId, actorUserId: admin.id, actorType: "support", action: "support.session_started", metadata: { reason } });
  });
}
export async function endSupport(admin: Admin) {
  const ended = await db().update(t.supportSessions).set({ endedAt: new Date() }).where(and(eq(t.supportSessions.adminUserId, admin.id), isNull(t.supportSessions.endedAt), gt(t.supportSessions.expiresAt, new Date()))).returning();
  for (const s of ended) await audit(db(), { businessId: s.businessId, actorUserId: admin.id, actorType: "support", action: "support.session_ended" });
}

export const leadInput = z.object({ kind: z.enum(["demo", "sales"]), name: zText("your name", 100), email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(200)), phone: zOptional(30), company: zText("your business name", 120), category: zOptional(40), locations: zOptional(20), message: zOptional(2000) });
export const createLead = (input: z.output<typeof leadInput>) => db().insert(t.leads).values(input);
export const listLeads = () => db().select().from(t.leads).orderBy(sql`array_position(array['new','contacted','closed'], ${t.leads.status})`, desc(t.leads.createdAt)).limit(200);
export async function setLeadStatus(admin: Admin, id: string, status: "new" | "contacted" | "closed") {
  await db().update(t.leads).set({ status }).where(eq(t.leads.id, id));
  await audit(db(), { actorUserId: admin.id, actorType: "support", action: "lead.updated", entityType: "lead", entityId: id, metadata: { status } });
}
