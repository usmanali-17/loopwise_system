import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { COUNTRIES } from "@/lib/domain";
import { zOptional, zText, zUuid } from "@/lib/validation";
import { assertCan, type TenantCtx } from "../access";
import { audit } from "../audit";
import { db, full, t } from "../db";
import { AppError } from "../errors";
import { assertWithinLimit } from "./plans";

export const branchInput = z.object({ name: zText("a branch name", 80), address: zOptional(200), city: zText("a city", 80), country: z.enum(COUNTRIES.map((c) => c.code) as [string, ...string[]]), phone: zOptional(30) });

/** The branches this person may act at. */
export const myBranches = (ctx: TenantCtx, onlyActive = true) => db().select({ id: t.branches.id, name: t.branches.name }).from(t.branches)
  .where(and(eq(t.branches.businessId, ctx.businessId), onlyActive ? eq(t.branches.status, "active") : undefined, ctx.branchIds ? (ctx.branchIds.length ? inArray(t.branches.id, ctx.branchIds) : sql`false`) : undefined)).orderBy(asc(t.branches.createdAt));

export async function listBranches(ctx: TenantCtx) {
  assertCan(ctx, "branches.view");
  return db().select({
    branch: t.branches,
    customers: sql<number>`(select count(*) from customers c where c.home_branch_id = ${full(t.branches.id)} and c.deleted_at is null)`.mapWith(Number),
    visits30: sql<number>`(select count(*) from visits v where v.branch_id = ${full(t.branches.id)} and v.status = 'verified' and v.occurred_at > now() - interval '30 days')`.mapWith(Number),
    lastVisitAt: sql<Date | null>`(select max(v.occurred_at) from visits v where v.branch_id = ${full(t.branches.id)} and v.status = 'verified')`.mapWith((v) => (v ? new Date(v) : null)),
    team: sql<string[]>`(select coalesce(jsonb_agg(u.name order by u.name), '[]') from member_branches mb join business_members bm on bm.id = mb.member_id and bm.status = 'active' join users u on u.id = bm.user_id where mb.branch_id = ${full(t.branches.id)})`,
    programs: sql<string[]>`(select coalesce(jsonb_agg(p.name order by p.name), '[]') from loyalty_programs p where p.business_id = ${full(t.branches.businessId)} and p.status in ('active','paused') and (p.all_branches or exists (select 1 from program_branches pb where pb.program_id = p.id and pb.branch_id = ${full(t.branches.id)})))`,
  }).from(t.branches).where(and(eq(t.branches.businessId, ctx.businessId), ctx.branchIds ? (ctx.branchIds.length ? inArray(t.branches.id, ctx.branchIds) : sql`false`) : undefined)).orderBy(asc(t.branches.status), asc(t.branches.createdAt));
}
export async function saveBranch(ctx: TenantCtx, id: string | null, input: z.output<typeof branchInput>) {
  assertCan(ctx, "branches.manage");
  return db().transaction(async (tx) => {
    await tx.select({ id: t.businesses.id }).from(t.businesses).where(eq(t.businesses.id, ctx.businessId)).for("update");
    if (!id) await assertWithinLimit(ctx.businessId, ctx.business.timezone, ctx.entitlements, "branches", tx);
    const [row] = id
      ? await tx.update(t.branches).set(input).where(and(eq(t.branches.id, id), eq(t.branches.businessId, ctx.businessId))).returning()
      : await tx.insert(t.branches).values({ ...input, businessId: ctx.businessId }).returning();
    if (!row) throw new AppError("That branch was not found.", "not_found");
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: id ? "branch.updated" : "branch.created", entityType: "branch", entityId: row.id, branchId: row.id, metadata: { name: row.name } });
    return row.id;
  });
}
export async function setBranchActive(ctx: TenantCtx, id: string, active: boolean) {
  assertCan(ctx, "branches.manage");
  zUuid.parse(id);
  await db().transaction(async (tx) => {
    await tx.select({ id: t.businesses.id }).from(t.businesses).where(eq(t.businesses.id, ctx.businessId)).for("update");
    if (active) await assertWithinLimit(ctx.businessId, ctx.business.timezone, ctx.entitlements, "branches", tx);
    else {
      const [n] = await tx.select({ n: count() }).from(t.branches).where(and(eq(t.branches.businessId, ctx.businessId), eq(t.branches.status, "active")));
      if (n!.n <= 1) throw new AppError("Keep at least one branch active.", "conflict");
    }
    const [row] = await tx.update(t.branches).set({ status: active ? "active" : "inactive" }).where(and(eq(t.branches.id, id), eq(t.branches.businessId, ctx.businessId))).returning();
    if (!row) throw new AppError("That branch was not found.", "not_found");
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: active ? "branch.activated" : "branch.deactivated", entityType: "branch", entityId: id, branchId: id, metadata: { name: row.name } });
  });
}
