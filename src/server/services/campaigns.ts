import { and, desc, eq, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { AUTOMATION_TRIGGERS, CAMPAIGN_TYPES, CHANNELS, unknownMergeFields, type Channel } from "@/lib/domain";
import { zOptional, zOptionalDate, zOptionalUrl, zOptionalUuid, zText } from "@/lib/validation";
import { assertCan, assertOwnBranches, type TenantCtx } from "../tenant";
import { audit } from "../audit";
import { db, full, t } from "../db";
import { AppError } from "../errors";
import { enqueue } from "../jobs/queue";
import { channelReady } from "../messaging/providers";
import { currentConsents } from "./customers";
import { createMessages, remainingAllowance } from "./messages";
import { assertCanGrow, assertFeature } from "./plans";
import { METRIC_SQL, audienceWhere, resolveSegment } from "./segments";
import { assertVerified } from "./team";

export const ATTRIBUTION_DAYS = 7;
const keysOf = <T extends object>(o: T) => Object.keys(o) as [string, ...string[]];
const template = <T extends string | null>(v: z.ZodType<T>) => v.superRefine((s, ctx) => {
  const bad = s ? unknownMergeFields(s) : [];
  if (bad.length) ctx.addIssue({ code: "custom", message: `{{${bad[0]}}} is not a field we can fill in.` });
});
const content = {
  segmentKey: z.string().min(1).max(64), branchId: zOptionalUuid, programId: zOptionalUuid, channel: z.enum(keysOf(CHANNELS), "Choose a channel."),
  subject: template(zOptional(120)), body: template(zText("a message", 1500)), ctaLabel: zOptional(30), ctaUrl: zOptionalUrl,
  whatsappTemplate: z.preprocess((v) => (v === "" ? null : (v ?? null)), z.string().regex(/^[a-z0-9_]{1,512}$/, "Use the template's exact name: lowercase letters, numbers and underscores.").nullable()),
};
const channelRules = (v: { channel: string; subject: string | null; whatsappTemplate: string | null; body: string }, ctx: z.RefinementCtx) => {
  if (v.channel === "email" && !v.subject) ctx.addIssue({ code: "custom", path: ["subject"], message: "Enter a subject line." });
  if (v.channel === "whatsapp" && !v.whatsappTemplate) ctx.addIssue({ code: "custom", path: ["whatsappTemplate"], message: "WhatsApp needs the name of a template approved by Meta." });
  if (v.channel === "wallet" && v.body.length > 200) ctx.addIssue({ code: "custom", path: ["body"], message: "Keep wallet messages under 200 characters." });
};
export const campaignInput = z.object({ name: zText("a campaign name", 80), description: zOptional(300), type: z.enum(keysOf(CAMPAIGN_TYPES)), offerExpiresOn: zOptionalDate, ...content }).superRefine(channelRules);
export const automationInput = z.object({
  name: zText("a name", 80), trigger: z.enum(keysOf(AUTOMATION_TRIGGERS)), days: z.coerce.number().int().min(0).max(365).optional(), stamps: z.coerce.number().int().min(1).max(30).optional(), delayMinutes: z.coerce.number().int().min(0).max(43_200).default(0), ...content,
}).superRefine((v, ctx) => {
  channelRules(v, ctx);
  if (v.trigger === "inactive" && !(v.days && v.days >= 7)) ctx.addIssue({ code: "custom", path: ["days"], message: "Enter 7 days or more." });
  if (v.trigger === "birthday" && (v.days === undefined || v.days > 30)) ctx.addIssue({ code: "custom", path: ["days"], message: "Enter 0 to 30 days before the birthday." });
  if (v.trigger === "milestone" && !v.stamps) ctx.addIssue({ code: "custom", path: ["stamps"], message: "Enter the number of stamps." });
});
type CampaignInput = z.output<typeof campaignInput>;

async function assertContentRefs(ctx: TenantCtx, v: { segmentKey: string; branchId: string | null; programId: string | null }) {
  await resolveSegment(ctx.business, v.segmentKey);
  if (v.branchId) await assertOwnBranches(ctx.businessId, [v.branchId]);
  if (v.programId) {
    const [p] = await db().select({ id: t.loyaltyPrograms.id }).from(t.loyaltyPrograms).where(and(eq(t.loyaltyPrograms.id, v.programId), eq(t.loyaltyPrograms.businessId, ctx.businessId)));
    if (!p) throw new AppError("That program was not found.", "not_found");
  }
}
async function own(ctx: TenantCtx, id: string) {
  const [c] = z.uuid().safeParse(id).success ? await db().select().from(t.campaigns).where(and(eq(t.campaigns.id, id), eq(t.campaigns.businessId, ctx.businessId))) : [];
  if (!c) throw new AppError("That campaign was not found.", "not_found");
  return c;
}

export async function saveCampaign(ctx: TenantCtx, id: string | null, input: CampaignInput) {
  assertCan(ctx, "campaigns.manage");
  assertFeature(ctx.entitlements, "campaigns");
  await assertContentRefs(ctx, input);
  if (id) {
    const [row] = await db().update(t.campaigns).set(input).where(and(eq(t.campaigns.id, id), eq(t.campaigns.businessId, ctx.businessId), eq(t.campaigns.status, "draft"))).returning({ id: t.campaigns.id });
    if (!row) throw new AppError("Only a draft can be edited.", "conflict");
    return row.id;
  }
  const [row] = await db().insert(t.campaigns).values({ ...input, businessId: ctx.businessId, createdBy: ctx.userId }).returning({ id: t.campaigns.id });
  return row!.id;
}

/** What would happen if this were sent now. Uses the same consent and address rules as the real send. */
export async function previewAudience(ctx: TenantCtx, f: { segmentKey: string; branchId: string | null; programId: string | null; channel: string }) {
  assertCan(ctx, "campaigns.view");
  const people = await db().select({ id: t.customers.id, email: t.customers.email, phone: t.customers.phone, wallet: sql<boolean>`exists (select 1 from loyalty_memberships m join wallet_passes w on w.membership_id = m.id where m.customer_id = ${full(t.customers.id)} and w.status = 'installed')` })
    .from(t.customers).where(await audienceWhere(ctx.business, f));
  const channel = f.channel as Channel;
  let noConsent = 0, noAddress = 0;
  for (let i = 0; i < people.length; i += 1000) {
    const chunk = people.slice(i, i + 1000);
    const consents = await currentConsents(db(), chunk.map((p) => p.id));
    for (const p of chunk) {
      if (consents.get(p.id)?.[channel] !== true) noConsent++;
      else if (!(channel === "email" ? p.email : channel === "wallet" ? p.wallet : p.phone)) noAddress++;
    }
  }
  return { audience: people.length, noConsent, noAddress, reachable: people.length - noConsent - noAddress, allowance: await remainingAllowance(db(), ctx.business) };
}

export async function launchCampaign(ctx: TenantCtx, id: string, scheduledAt: Date | null) {
  assertCan(ctx, "campaigns.manage");
  assertFeature(ctx.entitlements, "campaigns");
  assertCanGrow(ctx.entitlements);
  await assertVerified(ctx.userId);
  const c = await own(ctx, id);
  if (!channelReady(c.channel as Channel)) throw new AppError(`${CHANNELS[c.channel as Channel]} is not connected yet, so this cannot be sent. The campaign is saved as a draft.`, "unavailable");
  if (scheduledAt && scheduledAt.getTime() < Date.now() - 60_000) throw new AppError("Choose a time in the future.");
  if (scheduledAt && scheduledAt.getTime() > Date.now() + 365 * 86_400_000) throw new AppError("Choose a time within the next year.");
  await assertContentRefs(ctx, c);
  await db().transaction(async (tx) => {
    const [row] = await tx.update(t.campaigns).set({ status: "scheduled", scheduledAt: scheduledAt ?? new Date(), lastError: null }).where(and(eq(t.campaigns.id, id), eq(t.campaigns.status, "draft"))).returning();
    if (!row) throw new AppError("This campaign has already been launched.", "conflict");
    if (!scheduledAt) await enqueue(tx, "campaign.launch", { campaignId: id }, { businessId: ctx.businessId, dedupeKey: `campaign:${id}` });
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: scheduledAt ? "campaign.scheduled" : "campaign.launched", entityType: "campaign", entityId: id, metadata: { name: c.name, channel: c.channel } });
  });
}
export async function cancelCampaign(ctx: TenantCtx, id: string) {
  assertCan(ctx, "campaigns.manage");
  const [row] = await db().update(t.campaigns).set({ status: "draft", scheduledAt: null }).where(and(eq(t.campaigns.id, id), eq(t.campaigns.businessId, ctx.businessId), eq(t.campaigns.status, "scheduled"))).returning();
  if (!row) throw new AppError("This campaign has already started.", "conflict");
  await audit(db(), { businessId: ctx.businessId, actorUserId: ctx.userId, action: "campaign.unscheduled", entityType: "campaign", entityId: id, metadata: { name: row.name } });
}
export async function deleteCampaign(ctx: TenantCtx, id: string) {
  assertCan(ctx, "campaigns.manage");
  const [row] = await db().delete(t.campaigns).where(and(eq(t.campaigns.id, id), eq(t.campaigns.businessId, ctx.businessId), eq(t.campaigns.status, "draft"))).returning();
  if (!row) throw new AppError("Only a draft can be deleted.", "conflict");
}

/** Job handler. The audience snapshot, the messages and the status change commit together, so a retry starts clean. */
export async function runCampaign(campaignId: string) {
  const sent = await db().transaction(async (tx) => {
    const [c] = await tx.select().from(t.campaigns).where(eq(t.campaigns.id, campaignId)).for("update");
    if (!c || c.status !== "scheduled") return null;
    const [business] = await tx.select().from(t.businesses).where(eq(t.businesses.id, c.businessId));
    if (business!.status !== "active") {
      await tx.update(t.campaigns).set({ status: "failed", lastError: "The business was suspended", completedAt: new Date() }).where(eq(t.campaigns.id, c.id));
      return null;
    }
    const people = await tx.select({ id: t.customers.id }).from(t.customers).where(await audienceWhere(business!, c));
    const outcome = await createMessages(tx, business!, c, people.map((p) => p.id), { campaignId: c.id });
    const entries = [...outcome].map(([customerId, exclusion]) => ({ campaignId: c.id, businessId: c.businessId, customerId, exclusion }));
    for (let i = 0; i < entries.length; i += 1000) await tx.insert(t.campaignAudiences).values(entries.slice(i, i + 1000)).onConflictDoNothing();
    const queued = entries.filter((e) => !e.exclusion).length;
    await tx.update(t.campaigns).set({ status: queued ? "sending" : "sent", startedAt: new Date(), completedAt: queued ? null : new Date() }).where(eq(t.campaigns.id, c.id));
    return { queued, c };
  });
  if (sent) await db().insert(t.notifications).values({ businessId: sent.c.businessId, type: "campaign.started", title: `"${sent.c.name}" is on its way`, body: sent.queued ? `${sent.queued} message${sent.queued === 1 ? "" : "s"} queued.` : "Nobody in the audience could be messaged. Open the campaign to see why.", href: `/app/campaigns/${sent.c.id}` });
}
/** Runs every minute. */
export async function advanceCampaigns() {
  const due = await db().select({ id: t.campaigns.id, businessId: t.campaigns.businessId }).from(t.campaigns).where(and(eq(t.campaigns.status, "scheduled"), lte(t.campaigns.scheduledAt, sql`now()`)));
  for (const c of due) await enqueue(db(), "campaign.launch", { campaignId: c.id }, { businessId: c.businessId, dedupeKey: `campaign:${c.id}` });
  await db().execute(sql`
    update campaigns c set status = case when exists (select 1 from campaign_messages m where m.campaign_id = c.id and m.status in ('sent','delivered')) then 'sent' else 'failed' end, completed_at = now(),
      last_error = (select max(error) from campaign_messages m where m.campaign_id = c.id and m.status = 'failed')
    where c.status = 'sending' and not exists (select 1 from campaign_messages m where m.campaign_id = c.id and m.status in ('queued','sending'))`);
}

const cid = full(t.campaigns.id);
const stats = {
  audience: sql<number>`(select count(*) from campaign_audiences a where a.campaign_id = ${cid})`.mapWith(Number),
  attempted: sql<number>`(select count(*) from campaign_messages m where m.campaign_id = ${cid} and m.status <> 'suppressed')`.mapWith(Number),
  sent: sql<number>`(select count(*) from campaign_messages m where m.campaign_id = ${cid} and m.sent_at is not null)`.mapWith(Number),
  delivered: sql<number>`(select count(*) from campaign_messages m where m.campaign_id = ${cid} and m.delivered_at is not null)`.mapWith(Number),
  failed: sql<number>`(select count(*) from campaign_messages m where m.campaign_id = ${cid} and m.status = 'failed')`.mapWith(Number),
  clicked: sql<number>`(select count(*) from campaign_messages m where m.campaign_id = ${cid} and m.clicked_at is not null)`.mapWith(Number),
  returned: sql<number>`(select count(*) from campaign_messages m where m.campaign_id = ${cid} and m.sent_at is not null and exists (select 1 from visits v where v.business_id = m.business_id and v.customer_id = m.customer_id and v.status = 'verified' and v.occurred_at > m.sent_at and v.occurred_at < m.sent_at + make_interval(days => ${ATTRIBUTION_DAYS})))`.mapWith(Number),
  cost: sql<string | null>`(select sum(m.cost_amount)::text || ' ' || max(m.cost_currency) from campaign_messages m where m.campaign_id = ${cid} and m.cost_amount is not null)`,
};
export async function listCampaigns(ctx: TenantCtx) {
  assertCan(ctx, "campaigns.view");
  return db().select({ campaign: t.campaigns, ...stats }).from(t.campaigns).where(eq(t.campaigns.businessId, ctx.businessId)).orderBy(desc(t.campaigns.createdAt)).limit(200);
}
export async function getCampaign(ctx: TenantCtx, id: string) {
  assertCan(ctx, "campaigns.view");
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await db().select({ campaign: t.campaigns, ...stats }).from(t.campaigns).where(and(eq(t.campaigns.id, id), eq(t.campaigns.businessId, ctx.businessId)));
  if (!row) return null;
  const [exclusions, messages, segment] = await Promise.all([
    db().select({ reason: t.campaignAudiences.exclusion, n: sql<number>`count(*)`.mapWith(Number) }).from(t.campaignAudiences).where(and(eq(t.campaignAudiences.campaignId, id), sql`${t.campaignAudiences.exclusion} is not null`)).groupBy(t.campaignAudiences.exclusion),
    db().select({ id: t.campaignMessages.id, customerId: t.customers.id, customer: t.customers.name, status: t.campaignMessages.status, error: t.campaignMessages.error, sentAt: t.campaignMessages.sentAt, clickedAt: t.campaignMessages.clickedAt, provider: t.campaignMessages.provider })
      .from(t.campaignMessages).innerJoin(t.customers, eq(t.customers.id, t.campaignMessages.customerId)).where(eq(t.campaignMessages.campaignId, id)).orderBy(desc(t.campaignMessages.createdAt)).limit(100),
    resolveSegment(ctx.business, row.campaign.segmentKey).then((s) => s.name).catch(() => "Deleted segment"),
  ]);
  return { ...row, exclusions, messages, segment };
}

/* Automations */

export async function listAutomations(ctx: TenantCtx) {
  assertCan(ctx, "campaigns.view");
  const count = (cond: ReturnType<typeof sql>) => sql<number>`(select count(*) from automation_executions e where e.automation_id = ${full(t.automations.id)} and ${cond})`.mapWith(Number);
  return db().select({ automation: t.automations, sent: count(sql`e.status = 'sent'`), skipped: count(sql`e.status = 'skipped'`), failed: count(sql`e.status = 'failed'`), pending: count(sql`e.status = 'pending'`) }).from(t.automations).where(eq(t.automations.businessId, ctx.businessId)).orderBy(desc(t.automations.createdAt));
}
export async function getAutomation(ctx: TenantCtx, id: string) {
  assertCan(ctx, "campaigns.view");
  if (!z.uuid().safeParse(id).success) return null;
  const [automation] = await db().select().from(t.automations).where(and(eq(t.automations.id, id), eq(t.automations.businessId, ctx.businessId)));
  if (!automation) return null;
  const executions = await db().select({ id: t.automationExecutions.id, status: t.automationExecutions.status, detail: t.automationExecutions.detail, createdAt: t.automationExecutions.createdAt, runAt: t.automationExecutions.runAt, customerId: t.customers.id, customer: t.customers.name })
    .from(t.automationExecutions).innerJoin(t.customers, eq(t.customers.id, t.automationExecutions.customerId)).where(eq(t.automationExecutions.automationId, id)).orderBy(desc(t.automationExecutions.createdAt)).limit(100);
  return { automation, executions };
}
export async function saveAutomation(ctx: TenantCtx, id: string | null, input: z.output<typeof automationInput>) {
  assertCan(ctx, "campaigns.manage");
  assertFeature(ctx.entitlements, "automations");
  await assertContentRefs(ctx, input);
  const { days, stamps, ...rest } = input;
  const values = { ...rest, config: input.trigger === "milestone" ? { stamps } : input.trigger === "inactive" || input.trigger === "birthday" ? { days } : {} };
  const [row] = id
    ? await db().update(t.automations).set(values).where(and(eq(t.automations.id, id), eq(t.automations.businessId, ctx.businessId))).returning({ id: t.automations.id })
    : await db().insert(t.automations).values({ ...values, businessId: ctx.businessId, status: "paused" }).returning({ id: t.automations.id });
  if (!row) throw new AppError("That automation was not found.", "not_found");
  await audit(db(), { businessId: ctx.businessId, actorUserId: ctx.userId, action: id ? "automation.updated" : "automation.created", entityType: "automation", entityId: row.id, metadata: { name: input.name } });
  return row.id;
}
export async function setAutomationActive(ctx: TenantCtx, id: string, active: boolean) {
  assertCan(ctx, "campaigns.manage");
  if (active) {
    assertFeature(ctx.entitlements, "automations");
    assertCanGrow(ctx.entitlements);
    await assertVerified(ctx.userId);
  }
  const found = await getAutomation(ctx, id);
  if (!found) throw new AppError("That automation was not found.", "not_found");
  const channel = found.automation.channel as Channel;
  if (active && !channelReady(channel)) throw new AppError(`${CHANNELS[channel]} is not connected yet, so this cannot be switched on.`, "unavailable");
  await db().update(t.automations).set({ status: active ? "active" : "paused" }).where(eq(t.automations.id, id));
  await audit(db(), { businessId: ctx.businessId, actorUserId: ctx.userId, action: active ? "automation.activated" : "automation.paused", entityType: "automation", entityId: id, metadata: { name: found.automation.name } });
}
export async function deleteAutomation(ctx: TenantCtx, id: string) {
  assertCan(ctx, "campaigns.manage");
  const [row] = await db().delete(t.automations).where(and(eq(t.automations.id, id), eq(t.automations.businessId, ctx.businessId))).returning();
  if (!row) throw new AppError("That automation was not found.", "not_found");
  await audit(db(), { businessId: ctx.businessId, actorUserId: ctx.userId, action: "automation.deleted", metadata: { name: row.name } });
}

async function schedule(a: typeof t.automations.$inferSelect, customerId: string, occurrence: string) {
  await db().transaction(async (tx) => {
    const runAt = new Date(Date.now() + a.delayMinutes * 60_000);
    // The unique dedupe key is what guarantees one message per occurrence, however often the trigger is evaluated.
    const [e] = await tx.insert(t.automationExecutions).values({ businessId: a.businessId, automationId: a.id, customerId, dedupeKey: `${customerId}:${occurrence}`, runAt }).onConflictDoNothing().returning();
    if (e) await enqueue(tx, "automation.execute", { executionId: e.id }, { businessId: a.businessId, runAt });
  });
}
/** Reacts to something that just happened on a card. */
export async function handleAutomationEvent(p: { trigger: string; membershipId: string; occurrence: string; stamps?: number }) {
  const [m] = await db().select().from(t.loyaltyMemberships).where(eq(t.loyaltyMemberships.id, p.membershipId));
  if (!m) return;
  const list = await db().select().from(t.automations).where(and(eq(t.automations.businessId, m.businessId), eq(t.automations.trigger, p.trigger), eq(t.automations.status, "active")));
  for (const a of list) {
    if (a.programId && a.programId !== m.programId) continue;
    if (p.trigger === "milestone" && a.config.stamps !== p.stamps) continue;
    await schedule(a, m.customerId, p.occurrence);
  }
}
/** Daily job: triggers that depend on time passing. */
export async function scanTimedAutomations() {
  const list = await db().select({ a: t.automations, b: t.businesses }).from(t.automations).innerJoin(t.businesses, eq(t.businesses.id, t.automations.businessId))
    .where(and(inArray(t.automations.trigger, ["inactive", "birthday"]), eq(t.automations.status, "active"), eq(t.businesses.status, "active")));
  for (const { a, b } of list) {
    const days = a.config.days ?? 30;
    // A window, not an exact day, so a missed run still catches people. The dedupe key stops repeats.
    const timing = a.trigger === "inactive" ? sql`${METRIC_SQL.days_since_visit} between ${days} and ${days + 6}` : sql`${METRIC_SQL.days_to_birthday} between ${Math.max(0, days - 1)} and ${days}`;
    const people = await db().select({ id: t.customers.id, lastVisitAt: t.customers.lastVisitAt, inDays: METRIC_SQL.days_to_birthday }).from(t.customers).where(and(await audienceWhere(b, a), timing));
    for (const p of people) await schedule(a, p.id, a.trigger === "birthday" ? `birthday:${new Date(Date.now() + (p.inDays ?? 0) * 86_400_000).getUTCFullYear()}` : `inactive:${p.lastVisitAt?.toISOString() ?? "never"}`);
  }
}
/** Conditions are checked again at the moment of sending: someone who came back yesterday must not get "we miss you" today. */
export async function executeAutomation(executionId: string) {
  await db().transaction(async (tx) => {
    const [row] = await tx.select({ e: t.automationExecutions, a: t.automations, b: t.businesses }).from(t.automationExecutions)
      .innerJoin(t.automations, eq(t.automations.id, t.automationExecutions.automationId)).innerJoin(t.businesses, eq(t.businesses.id, t.automationExecutions.businessId))
      .where(and(eq(t.automationExecutions.id, executionId), eq(t.automationExecutions.status, "pending"))).for("update", { of: t.automationExecutions });
    if (!row) return;
    const { e, a, b } = row;
    const skip = (detail: string) => tx.update(t.automationExecutions).set({ status: "skipped", detail, finishedAt: new Date() }).where(eq(t.automationExecutions.id, e.id));
    if (a.status !== "active") return void (await skip("The automation was paused"));
    if (b.status !== "active") return void (await skip("The business is not active"));
    const still = a.trigger === "inactive" ? sql`coalesce(${t.customers.lastVisitAt}, ${t.customers.createdAt}) <= now() - make_interval(days => ${a.config.days ?? 30})` : undefined;
    const [match] = await tx.select({ id: t.customers.id }).from(t.customers).where(and(await audienceWhere(b, a), eq(t.customers.id, e.customerId), still));
    if (!match) return void (await skip("The customer no longer matches the conditions"));
    const [existing] = await tx.select().from(t.campaignMessages).where(eq(t.campaignMessages.executionId, e.id));
    if (existing) return;
    const outcome = (await createMessages(tx, b, a, [e.customerId], { executionId: e.id })).get(e.customerId);
    if (outcome) await skip({ no_consent: "No consent for this channel", no_address: "No contact details for this channel", no_wallet_pass: "No wallet card installed", allowance: "Monthly message allowance reached" }[outcome]);
  });
}
