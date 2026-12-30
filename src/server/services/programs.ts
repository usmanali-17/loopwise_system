import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { REWARD_TYPES, STAMP_ICONS } from "@/lib/domain";
import { zBool, zHex, zInt, zOptional, zOptionalInt, zText, zUuid } from "@/lib/validation";
import { assertCan, assertOwnBranches, type TenantCtx } from "../access";
import { audit } from "../audit";
import { randomCode } from "../crypto";
import { db, full, t, type Tx } from "../db";
import { AppError } from "../errors";
import { enqueue } from "../jobs/queue";
import { assertOwnLogo } from "./businesses";
import { assertWithinLimit } from "./plans";

export const programInput = z.object({
  name: zText("a program name", 60), description: zOptional(300), type: z.enum(["visit", "purchase"]), stampsRequired: zInt(1, 30),
  rewardType: z.enum(REWARD_TYPES.map(([k]) => k) as [string, ...string[]]), rewardTitle: zText("the reward", 60), rewardDescription: zOptional(300), rewardEligibility: zOptional(300),
  rewardExpiryDays: zOptionalInt(1, 730), stampExpiryDays: zOptionalInt(7, 1095),
  minMinutesBetweenVisits: zInt(0, 43_200), maxVisitsPerDay: zInt(1, 20), maxStampsPerVisit: zInt(1, 10), terms: zOptional(2000),
  allBranches: zBool, branchIds: z.array(zUuid).default([]),
  design: z.object({
    title: zText("a card title", 40), description: z.string().trim().max(120), background: zHex, foreground: zHex, accent: zHex, icon: z.enum(STAMP_ICONS), logoKey: z.string().max(200).nullish(),
    fields: z.array(z.object({ label: zText("a label", 24), value: zText("a value", 80) })).max(3, "Wallet cards have room for three extra fields."),
  }),
}).refine((p) => p.allBranches || p.branchIds.length > 0, { path: ["branchIds"], message: "Choose at least one branch." });
export type ProgramInput = z.output<typeof programInput>;

export async function listPrograms(ctx: TenantCtx) {
  assertCan(ctx, "programs.view");
  return db().select({
    program: t.loyaltyPrograms,
    members: sql<number>`(select count(*) from loyalty_memberships m where m.program_id = ${full(t.loyaltyPrograms.id)})`.mapWith(Number),
    visits30: sql<number>`(select count(*) from visits v where v.program_id = ${full(t.loyaltyPrograms.id)} and v.status = 'verified' and v.occurred_at > now() - interval '30 days')`.mapWith(Number),
    rewards: sql<number>`(select count(*) from rewards r where r.program_id = ${full(t.loyaltyPrograms.id)} and r.status <> 'cancelled')`.mapWith(Number),
    redeemed: sql<number>`(select count(*) from rewards r where r.program_id = ${full(t.loyaltyPrograms.id)} and r.status = 'redeemed')`.mapWith(Number),
  }).from(t.loyaltyPrograms).where(eq(t.loyaltyPrograms.businessId, ctx.businessId))
    .orderBy(sql`array_position(array['active','paused','draft','archived'], ${t.loyaltyPrograms.status})`, asc(t.loyaltyPrograms.createdAt));
}
export async function getProgram(ctx: TenantCtx, id: string) {
  assertCan(ctx, "programs.view");
  if (!zUuid.safeParse(id).success) return null;
  const [program] = await db().select().from(t.loyaltyPrograms).where(and(eq(t.loyaltyPrograms.id, id), eq(t.loyaltyPrograms.businessId, ctx.businessId)));
  if (!program) return null;
  const branchIds = (await db().select({ id: t.programBranches.branchId }).from(t.programBranches).where(eq(t.programBranches.programId, id))).map((b) => b.id);
  return { ...program, branchIds };
}
async function setBranches(tx: Tx, programId: string, input: ProgramInput) {
  await tx.delete(t.programBranches).where(eq(t.programBranches.programId, programId));
  if (!input.allBranches) await tx.insert(t.programBranches).values(input.branchIds.map((branchId) => ({ programId, branchId })));
}
export async function createProgram(ctx: TenantCtx, input: ProgramInput) {
  assertCan(ctx, "programs.manage");
  await assertOwnBranches(ctx.businessId, input.branchIds);
  if (input.design.logoKey !== ctx.business.logoKey) assertOwnLogo(input.design.logoKey, ctx.businessId);
  const { branchIds: _ids, ...values } = input;
  return db().transaction(async (tx) => {
    const [p] = await tx.insert(t.loyaltyPrograms).values({ ...values, businessId: ctx.businessId, status: "draft", enrollCode: randomCode(8) }).returning();
    await setBranches(tx, p!.id, input);
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "program.created", entityType: "program", entityId: p!.id, metadata: { name: p!.name } });
    return p!.id;
  });
}
export async function updateProgram(ctx: TenantCtx, id: string, input: ProgramInput) {
  assertCan(ctx, "programs.manage");
  await assertOwnBranches(ctx.businessId, input.branchIds);
  const { branchIds: _ids, ...values } = input;
  await db().transaction(async (tx) => {
    const [before] = await tx.select().from(t.loyaltyPrograms).where(and(eq(t.loyaltyPrograms.id, id), eq(t.loyaltyPrograms.businessId, ctx.businessId))).for("update");
    if (!before) throw new AppError("That program was not found.", "not_found");
    if (before.status === "archived") throw new AppError("Archived programs cannot be edited.");
    if (input.design.logoKey !== before.design.logoKey && input.design.logoKey !== ctx.business.logoKey) assertOwnLogo(input.design.logoKey, ctx.businessId);
    if (input.stampsRequired < before.stampsRequired) {
      // Lowering the target would leave some cards already full, with no visit to turn them into a reward.
      const [full] = await tx.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(t.loyaltyMemberships).where(and(eq(t.loyaltyMemberships.programId, id), sql`${t.loyaltyMemberships.currentStamps} >= ${input.stampsRequired}`));
      if (full!.n) throw new AppError(`${full!.n} card${full!.n === 1 ? " already has" : "s already have"} ${input.stampsRequired} or more stamps. Create a new program with the lower target instead.`, "conflict");
    }
    await tx.update(t.loyaltyPrograms).set(values).where(eq(t.loyaltyPrograms.id, id));
    await setBranches(tx, id, input);
    await tx.update(t.loyaltyMemberships).set({ version: sql`${t.loyaltyMemberships.version} + 1` }).where(eq(t.loyaltyMemberships.programId, id));
    await enqueue(tx, "wallet.sync_program", { programId: id }, { businessId: ctx.businessId, dedupeKey: `wallet-program:${id}` });
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "program.updated", entityType: "program", entityId: id, metadata: { name: input.name } });
  });
}
const TRANSITIONS: Record<string, string[]> = { draft: ["active", "archived"], active: ["paused", "archived"], paused: ["active", "archived"], archived: [] };
export async function setProgramStatus(ctx: TenantCtx, id: string, status: "active" | "paused" | "archived") {
  assertCan(ctx, "programs.manage");
  await db().transaction(async (tx) => {
    // Lock the business so two activations cannot both squeeze under the plan limit.
    await tx.select({ id: t.businesses.id }).from(t.businesses).where(eq(t.businesses.id, ctx.businessId)).for("update");
    const [p] = await tx.select().from(t.loyaltyPrograms).where(and(eq(t.loyaltyPrograms.id, id), eq(t.loyaltyPrograms.businessId, ctx.businessId))).for("update");
    if (!p) throw new AppError("That program was not found.", "not_found");
    if (!TRANSITIONS[p.status]!.includes(status)) throw new AppError(`A program that is ${p.status} cannot become ${status}.`, "conflict");
    if (p.status === "draft" && status === "active") await assertWithinLimit(ctx.businessId, ctx.business.timezone, ctx.entitlements, "programs", tx);
    await tx.update(t.loyaltyPrograms).set({ status }).where(eq(t.loyaltyPrograms.id, id));
    await tx.update(t.loyaltyMemberships).set({ version: sql`${t.loyaltyMemberships.version} + 1` }).where(eq(t.loyaltyMemberships.programId, id));
    await enqueue(tx, "wallet.sync_program", { programId: id }, { businessId: ctx.businessId, dedupeKey: `wallet-program:${id}` });
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: `program.${status}`, entityType: "program", entityId: id, metadata: { name: p.name } });
  });
}
export const programOptions = (ctx: TenantCtx) => db().select({ id: t.loyaltyPrograms.id, name: t.loyaltyPrograms.name }).from(t.loyaltyPrograms)
  .where(and(eq(t.loyaltyPrograms.businessId, ctx.businessId), inArray(t.loyaltyPrograms.status, ["active", "paused"]))).orderBy(asc(t.loyaltyPrograms.name));
