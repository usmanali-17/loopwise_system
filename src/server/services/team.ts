import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { PERMISSIONS, ROLES, type Permission } from "@/lib/domain";
import { zEmail, zUuid } from "@/lib/validation";
import { assertCan, assertOwnBranches, type TenantCtx } from "../access";
import { audit } from "../audit";
import { randomToken, sha256 } from "../crypto";
import { db, t, type Tx } from "../db";
import { env } from "../env";
import { AppError } from "../errors";
import { enqueue } from "../jobs/queue";
import { actionEmail } from "../messaging/templates";
import { assertWithinLimit } from "./plans";

const INVITE_DAYS = 7;
const invitable = ["administrator", "branch_manager", "staff"] as const;
const scoped = (role: string) => role === "branch_manager" || role === "staff";
export const inviteInput = z.object({ email: zEmail, roleKey: z.enum(invitable, "Choose a role."), branchIds: z.array(zUuid).default([]) })
  .refine((v) => !scoped(v.roleKey) || v.branchIds.length > 0, { path: ["branchIds"], message: "Choose at least one branch." });
export const memberInput = z.object({
  roleKey: z.enum(invitable, "Choose a role."), branchIds: z.array(zUuid).default([]),
  overrides: z.partialRecord(z.enum(Object.keys(PERMISSIONS) as [Permission, ...Permission[]]), z.boolean()).default({}),
}).refine((v) => !scoped(v.roleKey) || v.branchIds.length > 0, { path: ["branchIds"], message: "Choose at least one branch." });

/** You can only grant roles below your own, and only manage people below you. This is what stops self-promotion. */
function assertOutranks(ctx: TenantCtx, roleKey: string) {
  if ((ROLES[roleKey]?.rank ?? Infinity) >= (ROLES[ctx.roleKey]?.rank ?? 0)) throw new AppError("You can only manage people with a role below your own.", "forbidden");
}
async function assertVerified(userId: string) {
  const [u] = await db().select({ v: t.users.emailVerified }).from(t.users).where(eq(t.users.id, userId));
  if (!u?.v) throw new AppError("Confirm your email address first. You can resend the link from Settings.", "forbidden");
}
export { assertVerified };

export async function listTeam(ctx: TenantCtx) {
  assertCan(ctx, "team.view");
  const inScope = ctx.branchIds ? sql`exists (select 1 from member_branches mb where mb.member_id = ${t.businessMembers.id} and ${ctx.branchIds.length ? sql`mb.branch_id in ${ctx.branchIds}` : sql`false`})` : undefined;
  const [members, invites] = await Promise.all([
    db().select({
      id: t.businessMembers.id, userId: t.users.id, name: t.users.name, email: t.users.email, roleKey: t.businessMembers.roleKey, status: t.businessMembers.status,
      branches: sql<{ id: string; name: string }[]>`(select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name), '[]') from member_branches mb join branches b on b.id = mb.branch_id where mb.member_id = ${t.businessMembers.id})`,
      overrides: sql<Partial<Record<Permission, boolean>>>`(select coalesce(jsonb_object_agg(o.permission_key, o.allowed), '{}') from member_permission_overrides o where o.member_id = ${t.businessMembers.id})`,
      visits30: sql<number>`(select count(*) from visits v where v.business_id = ${ctx.businessId} and v.staff_user_id = ${t.users.id} and v.status = 'verified' and v.occurred_at > now() - interval '30 days')`.mapWith(Number),
      redemptions30: sql<number>`(select count(*) from reward_redemptions r where r.business_id = ${ctx.businessId} and r.staff_user_id = ${t.users.id} and r.redeemed_at > now() - interval '30 days')`.mapWith(Number),
    }).from(t.businessMembers).innerJoin(t.users, eq(t.users.id, t.businessMembers.userId)).innerJoin(t.roles, eq(t.roles.key, t.businessMembers.roleKey))
      .where(and(eq(t.businessMembers.businessId, ctx.businessId), inScope)).orderBy(desc(t.roles.rank), t.users.name),
    ctx.branchIds ? [] : db().select().from(t.invitations).where(and(eq(t.invitations.businessId, ctx.businessId), isNull(t.invitations.acceptedAt), isNull(t.invitations.revokedAt), gt(t.invitations.expiresAt, new Date()))).orderBy(desc(t.invitations.createdAt)),
  ]);
  return { members, invites };
}
export async function staffActivity(ctx: TenantCtx, limit = 50) {
  assertCan(ctx, "team.view");
  return db().select({ id: t.auditLogs.id, action: t.auditLogs.action, actorType: t.auditLogs.actorType, createdAt: t.auditLogs.createdAt, metadata: t.auditLogs.metadata, actor: t.users.name, branch: t.branches.name }).from(t.auditLogs)
    .leftJoin(t.users, eq(t.users.id, t.auditLogs.actorUserId)).leftJoin(t.branches, eq(t.branches.id, t.auditLogs.branchId))
    .where(and(eq(t.auditLogs.businessId, ctx.businessId), ctx.branchIds ? (ctx.branchIds.length ? inArray(t.auditLogs.branchId, ctx.branchIds) : sql`false`) : undefined)).orderBy(desc(t.auditLogs.createdAt)).limit(limit);
}

export async function inviteMember(ctx: TenantCtx, input: z.output<typeof inviteInput>) {
  assertCan(ctx, "team.manage");
  assertOutranks(ctx, input.roleKey);
  await assertVerified(ctx.userId);
  await assertOwnBranches(ctx.businessId, input.branchIds);
  const [already] = await db().select({ id: t.businessMembers.id }).from(t.businessMembers).innerJoin(t.users, eq(t.users.id, t.businessMembers.userId)).where(and(eq(t.businessMembers.businessId, ctx.businessId), eq(t.users.email, input.email)));
  if (already) throw new AppError("That person is already on your team.", "conflict");
  const token = randomToken(32);
  await db().transaction(async (tx) => {
    await tx.select({ id: t.businesses.id }).from(t.businesses).where(eq(t.businesses.id, ctx.businessId)).for("update");
    await tx.update(t.invitations).set({ revokedAt: new Date() }).where(and(eq(t.invitations.businessId, ctx.businessId), eq(t.invitations.email, input.email), isNull(t.invitations.acceptedAt), isNull(t.invitations.revokedAt)));
    await assertWithinLimit(ctx.businessId, ctx.business.timezone, ctx.entitlements, "team", tx);
    await tx.insert(t.invitations).values({ businessId: ctx.businessId, email: input.email, roleKey: input.roleKey, branchIds: scoped(input.roleKey) ? input.branchIds : [], tokenHash: sha256(token), invitedBy: ctx.userId, expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) });
    await enqueue(tx, "email.transactional", {
      to: input.email, ...actionEmail({ subject: `Join ${ctx.business.name} on Loopwise`, intro: `${ctx.userName} invited you to join ${ctx.business.name} as ${ROLES[input.roleKey]!.name.toLowerCase()}. The invitation is valid for ${INVITE_DAYS} days.`, label: "Accept invitation", url: `${env().APP_URL}/invite/${token}` }),
    }, { businessId: ctx.businessId });
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "team.invited", metadata: { email: input.email, role: input.roleKey }, ipAddress: ctx.ip });
  });
}
export async function revokeInvite(ctx: TenantCtx, id: string) {
  assertCan(ctx, "team.manage");
  const [row] = await db().update(t.invitations).set({ revokedAt: new Date() }).where(and(eq(t.invitations.id, id), eq(t.invitations.businessId, ctx.businessId), isNull(t.invitations.acceptedAt))).returning();
  if (!row) throw new AppError("That invitation was not found.", "not_found");
  await audit(db(), { businessId: ctx.businessId, actorUserId: ctx.userId, action: "team.invite_revoked", metadata: { email: row.email } });
}
export async function getInvite(token: string) {
  const [row] = await db().select({ invite: t.invitations, business: { id: t.businesses.id, name: t.businesses.name } }).from(t.invitations).innerJoin(t.businesses, eq(t.businesses.id, t.invitations.businessId))
    .where(and(eq(t.invitations.tokenHash, sha256(token)), isNull(t.invitations.acceptedAt), isNull(t.invitations.revokedAt), gt(t.invitations.expiresAt, new Date())));
  return row ?? null;
}
/** The invitation link was delivered to this address, so accepting it also confirms the email. */
export async function acceptInvite(user: { id: string; email: string; platformRole: string }, token: string) {
  const found = await getInvite(token);
  if (!found) throw new AppError("This invitation has expired or was withdrawn. Ask for a new one.", "not_found");
  if (found.invite.email !== user.email.toLowerCase()) throw new AppError(`This invitation is for ${found.invite.email}. Sign in with that address.`, "forbidden");
  if (user.platformRole === "super_admin") throw new AppError("Platform administrators cannot join a business.", "forbidden");
  await db().transaction(async (tx) => {
    const [claimed] = await tx.update(t.invitations).set({ acceptedAt: new Date() }).where(and(eq(t.invitations.id, found.invite.id), isNull(t.invitations.acceptedAt), isNull(t.invitations.revokedAt))).returning();
    if (!claimed) throw new AppError("This invitation was already used.", "conflict");
    const [member] = await tx.insert(t.businessMembers).values({ businessId: claimed.businessId, userId: user.id, roleKey: claimed.roleKey })
      .onConflictDoUpdate({ target: [t.businessMembers.businessId, t.businessMembers.userId], set: { roleKey: claimed.roleKey, status: "active" } }).returning();
    await setMemberBranches(tx, member!.id, claimed.businessId, claimed.branchIds);
    await tx.update(t.users).set({ emailVerified: true }).where(eq(t.users.id, user.id));
    await audit(tx, { businessId: claimed.businessId, actorUserId: user.id, action: "team.joined", metadata: { role: claimed.roleKey } });
  });
  return found.business.id;
}
async function setMemberBranches(tx: Tx, memberId: string, businessId: string, ids: string[]) {
  await tx.delete(t.memberBranches).where(eq(t.memberBranches.memberId, memberId));
  if (!ids.length) return;
  const valid = await tx.select({ id: t.branches.id }).from(t.branches).where(and(eq(t.branches.businessId, businessId), inArray(t.branches.id, ids)));
  if (valid.length) await tx.insert(t.memberBranches).values(valid.map((b) => ({ memberId, branchId: b.id })));
}
async function ownMember(ctx: TenantCtx, id: string) {
  const [m] = await db().select().from(t.businessMembers).where(and(eq(t.businessMembers.id, id), eq(t.businessMembers.businessId, ctx.businessId)));
  if (!m) throw new AppError("That person was not found.", "not_found");
  if (m.userId === ctx.userId) throw new AppError("You cannot change your own access.", "forbidden");
  assertOutranks(ctx, m.roleKey);
  return m;
}
export async function updateMember(ctx: TenantCtx, id: string, input: z.output<typeof memberInput>) {
  assertCan(ctx, "team.manage");
  const m = await ownMember(ctx, id);
  assertOutranks(ctx, input.roleKey);
  await assertOwnBranches(ctx.businessId, input.branchIds);
  const base = new Set(ROLES[input.roleKey]!.permissions);
  const changes = (Object.entries(input.overrides) as [Permission, boolean][]).filter(([k, allowed]) => base.has(k) !== allowed);
  for (const [k, allowed] of changes) if (allowed && !ctx.permissions.has(k)) throw new AppError("You cannot grant a permission you do not have.", "forbidden");
  await db().transaction(async (tx) => {
    await tx.update(t.businessMembers).set({ roleKey: input.roleKey }).where(eq(t.businessMembers.id, m.id));
    await setMemberBranches(tx, m.id, ctx.businessId, scoped(input.roleKey) ? input.branchIds : []);
    await tx.delete(t.memberPermissionOverrides).where(eq(t.memberPermissionOverrides.memberId, m.id));
    if (changes.length) await tx.insert(t.memberPermissionOverrides).values(changes.map(([permissionKey, allowed]) => ({ memberId: m.id, permissionKey, allowed })));
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: "team.member_updated", entityType: "member", entityId: m.id, metadata: { role: input.roleKey, overrides: Object.fromEntries(changes) }, ipAddress: ctx.ip });
  });
}
export async function setMemberActive(ctx: TenantCtx, id: string, active: boolean) {
  assertCan(ctx, "team.manage");
  const m = await ownMember(ctx, id);
  await db().transaction(async (tx) => {
    await tx.select({ id: t.businesses.id }).from(t.businesses).where(eq(t.businesses.id, ctx.businessId)).for("update");
    if (active && m.status !== "active") await assertWithinLimit(ctx.businessId, ctx.business.timezone, ctx.entitlements, "team", tx);
    await tx.update(t.businessMembers).set({ status: active ? "active" : "deactivated" }).where(eq(t.businessMembers.id, m.id));
    await audit(tx, { businessId: ctx.businessId, actorUserId: ctx.userId, action: active ? "team.member_reactivated" : "team.member_deactivated", entityType: "member", entityId: m.id, ipAddress: ctx.ip });
  });
}
