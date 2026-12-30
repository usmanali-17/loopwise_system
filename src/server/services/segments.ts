import { and, asc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { SEGMENT_FIELDS, SEGMENT_OPS, SYSTEM_SEGMENTS, describeSegment, systemSegmentRules, type CustomerMetrics, type SegmentField, type SegmentRules, type SystemSegment } from "@/lib/domain";
import { zOptional, zText, zUuid } from "@/lib/validation";
import { assertCan, type TenantCtx } from "../tenant";
import { audit } from "../audit";
import { db, full, t } from "../db";
import { AppError } from "../errors";
import { customerInScope } from "./loyalty";
import { assertCanGrow, assertFeature } from "./plans";

/** One SQL expression per field: the single definition used for filtering, counting, labelling and campaign audiences. */
const c = t.customers;
export const METRIC_SQL: Record<SegmentField, SQL<number | null>> = {
  visits_total: sql`${full(c.visitCount)}`,
  visits_30: sql`(select count(*)::int from visits v where v.business_id = ${full(c.businessId)} and v.customer_id = ${full(c.id)} and v.status = 'verified' and v.occurred_at > now() - interval '30 days')`,
  visits_90: sql`(select count(*)::int from visits v where v.business_id = ${full(c.businessId)} and v.customer_id = ${full(c.id)} and v.status = 'verified' and v.occurred_at > now() - interval '90 days')`,
  days_since_visit: sql`floor(extract(epoch from now() - coalesce(${full(c.lastVisitAt)}, ${full(c.createdAt)})) / 86400)::int`,
  days_since_enrolled: sql`floor(extract(epoch from now() - ${full(c.createdAt)}) / 86400)::int`,
  // Next occurrence of the birthday. 29 February is celebrated on 28 February in ordinary years, because interval arithmetic clamps.
  days_to_birthday: sql`(select min((${full(c.birthday)} + make_interval(years => y))::date - current_date)
    from generate_series(extract(year from current_date)::int - extract(year from ${full(c.birthday)})::int, extract(year from current_date)::int - extract(year from ${full(c.birthday)})::int + 1) y
    where (${full(c.birthday)} + make_interval(years => y))::date >= current_date)`,
  stamps_current: sql`(select coalesce(max(m.current_stamps), 0)::int from loyalty_memberships m where m.customer_id = ${full(c.id)})`,
  rewards_earned: sql`(select count(*)::int from rewards r where r.customer_id = ${full(c.id)} and r.status <> 'cancelled')`,
  rewards_available: sql`(select count(*)::int from rewards r where r.customer_id = ${full(c.id)} and r.status = 'available' and (r.expires_at is null or r.expires_at > now()))`,
  rewards_redeemed: sql`(select count(*)::int from rewards r where r.customer_id = ${full(c.id)} and r.status = 'redeemed')`,
};
const OP_SQL = { gte: sql.raw(">="), lte: sql.raw("<="), eq: sql.raw("=") };

export function compileRules(rules: SegmentRules): SQL {
  if (!rules.conditions.length) return rules.match === "all" ? sql`true` : sql`false`;
  const parts = rules.conditions.map((r) => sql`${METRIC_SQL[r.field]} ${OP_SQL[r.op]} ${r.value}`);
  return sql`(${sql.join(parts, rules.match === "all" ? sql` and ` : sql` or `)})`;
}
export const metricsColumn = sql<CustomerMetrics>`jsonb_build_object(${sql.join((Object.keys(METRIC_SQL) as SegmentField[]).flatMap((k) => [sql.raw(`'${k}'`), METRIC_SQL[k]]), sql`, `)})`;

type Biz = Pick<typeof t.businesses.$inferSelect, "id" | "segmentSettings">;
/** segmentKey is "all", a system segment, or a custom segment's id. */
export async function resolveSegment(business: Biz, key: string): Promise<{ name: string; where: SQL | undefined }> {
  if (key === "all") return { name: "All customers", where: undefined };
  if (key in SYSTEM_SEGMENTS) return { name: SYSTEM_SEGMENTS[key as SystemSegment], where: compileRules(systemSegmentRules(key as SystemSegment, business.segmentSettings)) };
  const [custom] = zUuid.safeParse(key).success ? await db().select().from(t.segments).where(and(eq(t.segments.id, key), eq(t.segments.businessId, business.id))) : [];
  if (!custom) throw new AppError("That segment no longer exists.", "not_found");
  return { name: custom.name, where: compileRules(custom.rules) };
}
export type AudienceFilter = { segmentKey: string; branchId?: string | null; programId?: string | null };
export async function audienceWhere(business: Biz, f: AudienceFilter) {
  const { where } = await resolveSegment(business, f.segmentKey);
  return and(
    eq(c.businessId, business.id), isNull(c.deletedAt), eq(c.status, "active"), where,
    f.branchId ? sql`(${c.homeBranchId} = ${f.branchId} or exists (select 1 from visits v where v.customer_id = ${c.id} and v.branch_id = ${f.branchId} and v.status = 'verified'))` : undefined,
    f.programId ? sql`exists (select 1 from loyalty_memberships m where m.customer_id = ${c.id} and m.program_id = ${f.programId})` : undefined,
  );
}
export async function segmentOverview(ctx: TenantCtx, f: { branchId?: string | null; programId?: string | null } = {}) {
  assertCan(ctx, "customers.view");
  const system = (Object.keys(SYSTEM_SEGMENTS) as SystemSegment[]).map((key) => ({ key: key as string, name: SYSTEM_SEGMENTS[key] as string, description: describeSegment(key, ctx.business.segmentSettings), rules: systemSegmentRules(key, ctx.business.segmentSettings), custom: false }));
  const custom = (await db().select().from(t.segments).where(eq(t.segments.businessId, ctx.businessId)).orderBy(asc(t.segments.name)))
    .map((s) => ({ key: s.id, name: s.name, description: s.description ?? describeRules(s.rules), rules: s.rules, custom: true }));
  const all = [...system, ...custom];
  const base = and(await audienceWhere(ctx.business, { segmentKey: "all", ...f }), customerInScope(ctx));
  // One pass over the customer table counts every segment.
  const [counts] = await db().select({ total: sql<number>`count(*)`.mapWith(Number), ...Object.fromEntries(all.map((s) => [s.key, sql<number>`count(*) filter (where ${compileRules(s.rules)})`.mapWith(Number)])) }).from(c).where(base);
  return { total: counts!.total, segments: all.map((s) => ({ ...s, count: (counts as Record<string, number>)[s.key]! })) };
}
export const describeRules = (r: SegmentRules) => r.conditions.map((x) => `${SEGMENT_FIELDS[x.field]} ${SEGMENT_OPS[x.op]} ${x.value}`).join(r.match === "all" ? " and " : " or ");
export async function segmentOptions(ctx: TenantCtx) {
  const custom = await db().select({ key: t.segments.id, name: t.segments.name }).from(t.segments).where(eq(t.segments.businessId, ctx.businessId)).orderBy(asc(t.segments.name));
  return [{ key: "all", name: "All customers" }, ...Object.entries(SYSTEM_SEGMENTS).map(([key, name]) => ({ key, name: name as string })), ...custom];
}
export const segmentInput = z.object({
  name: zText("a segment name", 60), description: zOptional(200),
  rules: z.object({
    match: z.enum(["all", "any"]),
    conditions: z.array(z.object({ field: z.enum(Object.keys(SEGMENT_FIELDS) as [SegmentField, ...SegmentField[]]), op: z.enum(["gte", "lte", "eq"]), value: z.coerce.number().int().min(0).max(100_000) })).min(1, "Add at least one rule.").max(8),
  }),
});
export async function saveSegment(ctx: TenantCtx, id: string | null, input: z.output<typeof segmentInput>) {
  assertCan(ctx, "campaigns.manage");
  assertFeature(ctx.entitlements, "custom_segments");
  assertCanGrow(ctx.entitlements);
  const [dupe] = await db().select().from(t.segments).where(and(eq(t.segments.businessId, ctx.businessId), eq(t.segments.name, input.name)));
  if (dupe && dupe.id !== id) throw new AppError("You already have a segment with that name.", "conflict");
  return db().transaction(async (tx) => {
    const [row] = id
      ? await tx.update(t.segments).set(input).where(and(eq(t.segments.id, id), eq(t.segments.businessId, ctx.businessId))).returning()
      : await tx.insert(t.segments).values({ ...input, businessId: ctx.businessId }).returning();
    if (!row) throw new AppError("That segment was not found.", "not_found");
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: id ? "segment.updated" : "segment.created", entityType: "segment", entityId: row.id, metadata: { name: row.name } });
    return row.id;
  });
}
export async function deleteSegment(ctx: TenantCtx, id: string) {
  assertCan(ctx, "campaigns.manage");
  const [used] = await db().select({ name: t.campaigns.name }).from(t.campaigns).where(and(eq(t.campaigns.businessId, ctx.businessId), eq(t.campaigns.segmentKey, id), sql`${t.campaigns.status} in ('draft','scheduled')`)).limit(1);
  const [auto] = await db().select({ name: t.automations.name }).from(t.automations).where(and(eq(t.automations.businessId, ctx.businessId), eq(t.automations.segmentKey, id))).limit(1);
  if (used ?? auto) throw new AppError(`"${(used ?? auto)!.name}" uses this segment. Change that first.`, "conflict");
  await db().delete(t.segments).where(and(eq(t.segments.id, id), eq(t.segments.businessId, ctx.businessId)));
}
