import { eq, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { DEFAULT_DESIGN, DEFAULT_SEGMENT_SETTINGS } from "@/lib/domain";
import { buildTenantCtx, type TenantCtx } from "@/server/tenant";
import { randomCode, randomToken } from "@/server/crypto";
import { db, t } from "@/server/db";
import { confirmVisit, lookupForCheckin } from "@/server/services/loyalty";

const uid = () => randomBytes(5).toString("hex");
let phone = 3000000000;
export async function makeUser(name = "Test Person", verified = true) {
  const [u] = await db().insert(t.users).values({ id: uid(), name, email: `${uid()}@example.com`, emailVerified: verified }).returning();
  return u!;
}
export async function makeBusiness(opts: { plan?: string; program?: Partial<typeof t.loyaltyPrograms.$inferInsert>; name?: string } = {}) {
  const user = await makeUser("Olivia Owner");
  const [business] = await db().insert(t.businesses).values({ name: opts.name ?? "Test Cafe", slug: uid(), category: "cafe", segmentSettings: DEFAULT_SEGMENT_SETTINGS, dashboardConfig: { defaultRange: "30d" } }).returning();
  const businessId = business!.id;
  await db().insert(t.subscriptions).values({ businessId, planKey: opts.plan ?? "scale", status: "active" });
  await db().insert(t.businessMembers).values({ businessId, userId: user.id, roleKey: "owner" });
  const [branch] = await db().insert(t.branches).values({ businessId, name: "Main", city: "Lahore" }).returning();
  const [program] = await db().insert(t.loyaltyPrograms).values({ businessId, name: "Coffee card", status: "active", stampsRequired: 3, rewardType: "free_item", rewardTitle: "Free coffee", minMinutesBetweenVisits: 0, maxVisitsPerDay: 20, design: DEFAULT_DESIGN, enrollCode: randomCode(8), ...opts.program }).returning();
  const ctx = (await buildTenantCtx(user.id, user.name, businessId))!;
  return { ctx, business: business!, branch: branch!, program: program!, owner: user };
}
export async function addMember(owner: TenantCtx, roleKey: string, branchIds: string[] = []) {
  const user = await makeUser(`${roleKey} person`);
  const [m] = await db().insert(t.businessMembers).values({ businessId: owner.businessId, userId: user.id, roleKey }).returning();
  if (branchIds.length) await db().insert(t.memberBranches).values(branchIds.map((branchId) => ({ memberId: m!.id, branchId })));
  return { ctx: (await buildTenantCtx(user.id, user.name, owner.businessId))!, member: m!, user };
}
export async function addCustomer(ctx: TenantCtx, programId: string, opts: { name?: string; email?: string | null; consents?: string[]; branchId?: string; enrolledDaysAgo?: number; birthday?: string } = {}) {
  const created = new Date(Date.now() - (opts.enrolledDaysAgo ?? 0) * 86_400_000);
  const [c] = await db().insert(t.customers).values({ businessId: ctx.businessId, name: opts.name ?? "Ayesha Khan", phone: `+92${phone++}`, email: opts.email === undefined ? `${uid()}@example.com` : opts.email, homeBranchId: opts.branchId, createdAt: created, birthday: opts.birthday }).returning();
  const [m] = await db().insert(t.loyaltyMemberships).values({ businessId: ctx.businessId, programId, customerId: c!.id, branchId: opts.branchId, cardToken: randomToken(), memberCode: randomCode(10), createdAt: created }).returning();
  for (const channel of opts.consents ?? []) await db().insert(t.customerConsents).values({ businessId: ctx.businessId, customerId: c!.id, channel, granted: true, source: "enrollment" });
  return { customer: c!, membership: m! };
}
export const checkin = async (ctx: TenantCtx, memberCode: string, branchId: string) => (await lookupForCheckin(ctx, memberCode, branchId))[0]!;
export const stamp = async (ctx: TenantCtx, memberCode: string, branchId: string, stamps = 1) => confirmVisit(ctx, { token: (await checkin(ctx, memberCode, branchId)).token, stamps });
/** Moves a customer's visits into the past, keeping derived columns right. */
export async function backdate(customerId: string, days: number) {
  await db().execute(sql`update visits set occurred_at = occurred_at - make_interval(days => ${days}) where customer_id = ${customerId}`);
  await db().execute(sql`update customers set first_visit_at = first_visit_at - make_interval(days => ${days}), last_visit_at = last_visit_at - make_interval(days => ${days}) where id = ${customerId}`);
}
export const membership = async (id: string) => (await db().select().from(t.loyaltyMemberships).where(eq(t.loyaltyMemberships.id, id)))[0]!;
export const ledgerSum = async (id: string) => (await db().select({ n: sql<number>`coalesce(sum(delta), 0)`.mapWith(Number) }).from(t.stampTransactions).where(eq(t.stampTransactions.membershipId, id)))[0]!.n;
