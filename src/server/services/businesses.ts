import { and, count, eq, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { CATEGORIES, COUNTRIES, DEFAULT_SEGMENT_SETTINGS, REWARD_TYPES, STAMP_ICONS, type SegmentSettings } from "@/lib/domain";
import { normalizePhone, zHex, zInt, zOptional, zOptionalEmail, zOptionalUrl, zText } from "@/lib/validation";
import { assertCan, type TenantCtx } from "../access";
import { audit } from "../audit";
import { randomCode } from "../crypto";
import { db, t } from "../db";
import { AppError } from "../errors";

const keys = <T extends readonly (readonly [string, string])[]>(list: T) => list.map(([k]) => k) as [string, ...string[]];
export const businessStep = z.object({
  businessName: zText("your business name", 80), category: z.enum(keys(CATEGORIES), "Choose a category."), description: zOptional(400), website: zOptionalUrl, phone: zText("a phone number", 30),
});
export const locationStep = z.object({
  country: z.enum(COUNTRIES.map((c) => c.code) as [string, ...string[]], "Choose a country."), city: zText("a city", 80), address: zText("an address", 200), branchName: zText("a branch name", 80),
});
export const programStep = z.object({
  programName: zText("a program name", 60), rewardType: z.enum(keys(REWARD_TYPES), "Choose a reward type."), stampsRequired: zInt(1, 30), rewardTitle: zText("the reward", 60), rewardDescription: zOptional(300), terms: zOptional(2000),
});
export const brandingStep = z.object({
  cardTitle: zText("a card title", 40), cardDescription: zOptional(120), background: zHex, foreground: zHex, accent: zHex, icon: z.enum(STAMP_ICONS), logoKey: zOptional(200),
});
export const ONBOARDING_STEPS = [businessStep, locationStep, programStep, brandingStep] as const;
const complete = businessStep.extend(locationStep.shape).extend(programStep.shape).extend(brandingStep.shape);

export async function getDraft(userId: string) {
  const [d] = await db().select().from(t.onboardingDrafts).where(eq(t.onboardingDrafts.userId, userId));
  return { step: d?.step ?? 1, data: d?.data ?? {} };
}
/** Each step is validated and stored, so onboarding can be resumed on another device. */
export async function saveDraftStep(userId: string, step: number, input: Record<string, unknown>) {
  const schema = ONBOARDING_STEPS[step - 1];
  if (!schema) throw new AppError("Unknown step.");
  const data = schema.parse(input);
  if ("logoKey" in data) assertOwnLogo(data.logoKey, userId);
  await db().insert(t.onboardingDrafts).values({ userId, step: step + 1, data })
    .onConflictDoUpdate({ target: t.onboardingDrafts.userId, set: { data: sql`${t.onboardingDrafts.data} || ${JSON.stringify(data)}::jsonb`, step: sql`greatest(${t.onboardingDrafts.step}, ${step + 1})`, updatedAt: new Date() } });
}
/** Logos are stored under the uploader's or the tenant's id, so nobody can attach someone else's file. */
export function assertOwnLogo(key: string | null | undefined, ...owners: string[]) {
  if (key && !owners.some((o) => key.startsWith(`logos/${o.replace(/[^0-9a-zA-Z_-]/g, "")}/`))) throw new AppError("Upload the logo again.");
}
const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "business";

/** Creates the tenant, its first branch, owner membership, trial, and first live program, all or nothing. */
export async function completeOnboarding(user: { id: string; email: string }) {
  return db().transaction(async (tx) => {
    const [draft] = await tx.select().from(t.onboardingDrafts).where(eq(t.onboardingDrafts.userId, user.id)).for("update");
    const [already] = await tx.select().from(t.businessMembers).where(eq(t.businessMembers.userId, user.id));
    if (already) return already.businessId; // double submit
    if (!draft) throw new AppError("Start by telling us about your business.");
    const d = complete.parse(draft.data);
    const country = COUNTRIES.find((c) => c.code === d.country)!;
    const phone = normalizePhone(d.phone, d.country);
    if (!phone) throw new AppError("Go back to your business details and enter a valid phone number.");
    const [plan] = await tx.select().from(t.subscriptionPlans).where(eq(t.subscriptionPlans.isPublic, true)).orderBy(sql`${t.subscriptionPlans.key} = 'growth' desc`, t.subscriptionPlans.sortOrder).limit(1);
    if (!plan) throw new Error("No public subscription plan exists. Run npm run db:setup.");
    const [business] = await tx.insert(t.businesses).values({
      name: d.businessName, slug: `${slugify(d.businessName)}-${randomCode(5).toLowerCase()}`, category: d.category, description: d.description, website: d.website, logoKey: d.logoKey,
      contactEmail: user.email, contactPhone: phone, country: country.code, currency: country.currency, locale: country.locale, timezone: country.timezone,
      segmentSettings: DEFAULT_SEGMENT_SETTINGS, dashboardConfig: { defaultRange: "30d" },
    }).returning();
    const businessId = business!.id;
    await tx.insert(t.subscriptions).values({ businessId, planKey: plan.key, status: "trialing", trialEndsAt: new Date(Date.now() + plan.trialDays * 86_400_000) });
    await tx.insert(t.branches).values({ businessId, name: d.branchName, address: d.address, city: d.city, country: d.country, phone });
    await tx.insert(t.businessMembers).values({ businessId, userId: user.id, roleKey: "owner" });
    await tx.insert(t.loyaltyPrograms).values({
      businessId, name: d.programName, status: "active", stampsRequired: d.stampsRequired, rewardType: d.rewardType, rewardTitle: d.rewardTitle, rewardDescription: d.rewardDescription, terms: d.terms, enrollCode: randomCode(8),
      design: { title: d.cardTitle, description: d.cardDescription ?? "", background: d.background, foreground: d.foreground, accent: d.accent, icon: d.icon, logoKey: d.logoKey, fields: [] },
    });
    await tx.delete(t.onboardingDrafts).where(eq(t.onboardingDrafts.userId, user.id));
    await audit(tx, { businessId, actorUserId: user.id, action: "business.created", entityType: "business", entityId: businessId, metadata: { plan: plan.key } });
    return businessId;
  });
}

export async function getChecklist(ctx: TenantCtx) {
  const [[customers], [visits], [team], [campaigns], [user]] = await Promise.all([
    db().select({ n: count() }).from(t.customers).where(eq(t.customers.businessId, ctx.businessId)),
    db().select({ n: count() }).from(t.visits).where(eq(t.visits.businessId, ctx.businessId)),
    db().select({ n: sql<number>`(select count(*) from business_members where business_id = ${ctx.businessId}) + (select count(*) from invitations where business_id = ${ctx.businessId})`.mapWith(Number) }).from(sql`(select 1) x`),
    db().select({ n: count() }).from(t.campaigns).where(and(eq(t.campaigns.businessId, ctx.businessId), isNotNull(t.campaigns.startedAt))),
    db().select({ v: t.users.emailVerified }).from(t.users).where(eq(t.users.id, ctx.userId)),
  ]);
  return [
    { label: "Confirm your email", hint: "Needed before you can invite people or send campaigns.", href: "/app/settings/account", done: !!user?.v },
    { label: "Print your enrollment QR code", hint: "Put it by the till, on tables or on receipts.", href: "/app/programs", done: !!ctx.business.dashboardConfig.qrViewedAt },
    { label: "Enroll your first customer", hint: "Scan the code yourself to see what they see.", href: "/app/programs", done: customers!.n > 0 },
    { label: "Verify a visit", hint: "Open Check-in on any phone and scan the card.", href: "/check-in", done: visits!.n > 0 },
    { label: "Invite your team", hint: "Staff only see the check-in screen.", href: "/app/team", done: team!.n > 1 },
    { label: "Send a campaign", hint: "Bring back people who have not visited lately.", href: "/app/campaigns", done: campaigns!.n > 0 },
  ];
}
export async function patchDashboardConfig(ctx: TenantCtx, patch: Partial<typeof ctx.business.dashboardConfig>) {
  await db().update(t.businesses).set({ dashboardConfig: sql`${t.businesses.dashboardConfig} || ${JSON.stringify(patch)}::jsonb` }).where(eq(t.businesses.id, ctx.businessId));
}

export const businessSettings = z.object({
  name: zText("your business name", 80), category: z.enum(keys(CATEGORIES)), description: zOptional(400), website: zOptionalUrl, contactEmail: zOptionalEmail, contactPhone: zOptional(30),
  timezone: z.string().refine((v) => { try { new Intl.DateTimeFormat("en", { timeZone: v }); return true; } catch { return false; } }, "Choose a valid time zone."), logoKey: zOptional(200),
});
export async function updateBusiness(ctx: TenantCtx, input: z.output<typeof businessSettings>) {
  assertCan(ctx, "settings.manage");
  if (input.logoKey !== ctx.business.logoKey) assertOwnLogo(input.logoKey, ctx.businessId);
  await db().transaction(async (tx) => {
    await tx.update(t.businesses).set(input).where(eq(t.businesses.id, ctx.businessId));
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "business.updated", entityType: "business", entityId: ctx.businessId });
  });
}
export const segmentSettingsSchema = z.object({ newDays: zInt(1, 90), activeDays: zInt(3, 180), inactiveDays: zInt(7, 730), loyalVisits: zInt(2, 200), vipVisits: zInt(3, 1000) })
  .refine((s) => s.inactiveDays > s.activeDays, { path: ["inactiveDays"], message: "This must be longer than the active period." })
  .refine((s) => s.vipVisits > s.loyalVisits, { path: ["vipVisits"], message: "This must be more than the loyal threshold." });
export async function updateSegmentSettings(ctx: TenantCtx, segmentSettings: SegmentSettings) {
  assertCan(ctx, "settings.manage");
  await db().transaction(async (tx) => {
    await tx.update(t.businesses).set({ segmentSettings }).where(eq(t.businesses.id, ctx.businessId));
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "segments.thresholds_updated", metadata: segmentSettings });
  });
}
