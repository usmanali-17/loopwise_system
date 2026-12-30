import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Permission } from "@/lib/domain";
import { db, t } from "./db";
import { AppError } from "./errors";
import { getEntitlements, type Entitlements } from "./services/plans";

/* Tenancy without any Next.js request APIs, so the worker, scripts and tests can use it too. Request handling is in access.ts. */

export type TenantCtx = {
  userId: string;
  userName: string;
  businessId: string;
  business: typeof t.businesses.$inferSelect;
  memberId: string | null;
  roleKey: string;
  permissions: ReadonlySet<Permission>;
  /** null: every branch. Otherwise only these; an empty list means no branch at all. */
  branchIds: string[] | null;
  entitlements: Entitlements;
  support: boolean; // a Loopwise admin in a time-limited, read-only support session
  ip: string | null;
};

/** Everything a request may do inside one tenant. Exported for tests and jobs, which have no request scope. */
export async function buildTenantCtx(userId: string, userName: string, businessId: string, ip: string | null = null): Promise<TenantCtx | null> {
  const [row] = await db().select({ member: t.businessMembers, business: t.businesses }).from(t.businessMembers)
    .innerJoin(t.businesses, eq(t.businesses.id, t.businessMembers.businessId))
    .where(and(eq(t.businessMembers.userId, userId), eq(t.businessMembers.businessId, businessId), eq(t.businessMembers.status, "active"), isNull(t.businesses.deletedAt)));
  if (!row) return null;
  const [rolePerms, overrides, assigned, entitlements] = await Promise.all([
    db().select({ key: t.rolePermissions.permissionKey }).from(t.rolePermissions).where(eq(t.rolePermissions.roleKey, row.member.roleKey)),
    db().select().from(t.memberPermissionOverrides).where(eq(t.memberPermissionOverrides.memberId, row.member.id)),
    db().select({ id: t.memberBranches.branchId }).from(t.memberBranches).where(eq(t.memberBranches.memberId, row.member.id)),
    getEntitlements(businessId),
  ]);
  const permissions = new Set(rolePerms.map((p) => p.key as Permission));
  for (const o of overrides) if (o.allowed) permissions.add(o.permissionKey as Permission); else permissions.delete(o.permissionKey as Permission);
  const wholeBusiness = row.member.roleKey === "owner" || row.member.roleKey === "administrator";
  return {
    userId, userName, businessId, business: row.business, memberId: row.member.id, roleKey: row.member.roleKey, permissions,
    branchIds: wholeBusiness ? null : assigned.map((b) => b.id), entitlements, support: false, ip,
  };
}

export function assertCan(ctx: TenantCtx, permission: Permission) {
  if (!ctx.permissions.has(permission)) throw new AppError("You do not have permission to do that.", "forbidden");
}
export function assertBranch(ctx: TenantCtx, branchId: string) {
  if (ctx.branchIds && !ctx.branchIds.includes(branchId)) throw new AppError("You are not assigned to that branch.", "forbidden");
}
/** Throws unless every id is one of this tenant's branches. Ids from a request are never trusted on their own. */
export async function assertOwnBranches(businessId: string, ids: string[]) {
  if (!ids.length) return;
  const found = await db().select({ id: t.branches.id }).from(t.branches).where(and(eq(t.branches.businessId, businessId), inArray(t.branches.id, ids)));
  if (found.length !== new Set(ids).size) throw new AppError("That branch was not found.", "not_found");
}
