import "server-only";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { Permission } from "@/lib/domain";
import { auth } from "./auth";
import { db, t } from "./db";
import { AppError } from "./errors";
import { getEntitlements, type Entitlements } from "./services/plans";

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
export const BUSINESS_COOKIE = "lw_business";
const SUPPORT_PERMISSIONS: Permission[] = ["overview.view", "programs.view", "customers.view", "rewards.view", "campaigns.view", "analytics.view", "branches.view", "team.view"];

export const getSession = cache(async () => {
  const session = await auth().api.getSession({ headers: await headers() });
  if (!session) return null;
  // Read role and status from the database, not the session, so revocation is immediate.
  const [user] = await db().select().from(t.users).where(eq(t.users.id, session.user.id));
  return user && !user.disabledAt ? { user, sessionId: session.session.id } : null;
});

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

const resolveCtx = cache(async (): Promise<TenantCtx | "anonymous" | "no_business"> => {
  const session = await getSession();
  if (!session) return "anonymous";
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const { user } = session;

  if (user.platformRole === "super_admin") {
    const [support] = await db().select({ s: t.supportSessions, b: t.businesses }).from(t.supportSessions)
      .innerJoin(t.businesses, eq(t.businesses.id, t.supportSessions.businessId))
      .where(and(eq(t.supportSessions.adminUserId, user.id), isNull(t.supportSessions.endedAt), gt(t.supportSessions.expiresAt, new Date())));
    if (!support) return "no_business";
    return {
      userId: user.id, userName: user.name, businessId: support.b.id, business: support.b, memberId: null, roleKey: "support",
      permissions: new Set(SUPPORT_PERMISSIONS), branchIds: null, entitlements: await getEntitlements(support.b.id), support: true, ip,
    };
  }
  const memberships = await db().select({ businessId: t.businessMembers.businessId }).from(t.businessMembers)
    .innerJoin(t.businesses, and(eq(t.businesses.id, t.businessMembers.businessId), isNull(t.businesses.deletedAt)))
    .where(and(eq(t.businessMembers.userId, user.id), eq(t.businessMembers.status, "active"))).orderBy(t.businessMembers.createdAt);
  if (!memberships.length) return "no_business";
  const preferred = (await cookies()).get(BUSINESS_COOKIE)?.value;
  const chosen = memberships.find((m) => m.businessId === preferred) ?? memberships[0]!;
  return (await buildTenantCtx(user.id, user.name, chosen.businessId, ip)) ?? "no_business";
});

/** For pages: sends people where they need to go, and hides sections they may not see. */
export async function requirePage(permission?: Permission): Promise<TenantCtx> {
  const ctx = await resolveCtx();
  if (ctx === "anonymous") redirect("/login");
  if (ctx === "no_business") {
    const session = await getSession();
    redirect(session?.user.platformRole === "super_admin" ? "/admin" : "/onboarding");
  }
  if (ctx.business.status === "suspended" && !ctx.support) redirect("/suspended");
  if (permission && !ctx.permissions.has(permission)) notFound();
  return ctx;
}
/** For actions and route handlers: throws instead of redirecting. */
export async function requireApi(permission: Permission): Promise<TenantCtx> {
  const ctx = await resolveCtx();
  if (typeof ctx === "string") throw new AppError("Please sign in again.", "forbidden");
  if (ctx.business.status === "suspended" && !ctx.support) throw new AppError("This business is suspended. Contact Loopwise support.", "forbidden");
  assertCan(ctx, permission);
  return ctx;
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

export async function requireAdminPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.platformRole !== "super_admin") notFound(); // do not reveal that the panel exists
  return session.user;
}
export async function requireAdminApi() {
  const session = await getSession();
  if (session?.user.platformRole !== "super_admin") throw new AppError("Not found.", "not_found");
  return session.user;
}
