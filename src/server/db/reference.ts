import { and, notInArray, sql } from "drizzle-orm";
import { PERMISSIONS, ROLES, type PlanFeature, type PlanLimits } from "@/lib/domain";
import { db, t } from ".";

const ALL: PlanFeature[] = ["wallet_cards", "analytics", "campaigns", "automations", "custom_segments", "exports", "branch_analytics"];
/** Starting allowances only. Prices are deliberately unset: an administrator publishes them from the admin panel. */
const PLANS: { key: string; name: string; tagline: string; limits: PlanLimits; features: PlanFeature[]; sortOrder: number }[] = [
  { key: "launch", name: "Launch", tagline: "For small businesses starting their digital loyalty journey.", sortOrder: 1, limits: { branches: 1, programs: 1, team: 5, members: 1000, messagesPerMonth: 1000 }, features: ["wallet_cards", "analytics", "campaigns"] },
  { key: "growth", name: "Growth", tagline: "For established businesses improving retention and engagement.", sortOrder: 2, limits: { branches: 3, programs: 5, team: 25, members: 10_000, messagesPerMonth: 10_000 }, features: ["wallet_cards", "analytics", "campaigns", "automations", "custom_segments", "exports"] },
  { key: "scale", name: "Scale", tagline: "For multi-location businesses that need control across every branch.", sortOrder: 3, limits: { branches: null, programs: null, team: null, members: null, messagesPerMonth: 50_000 }, features: ALL },
];

/** Idempotent. Roles and permissions follow the code; plans are only created, never overwritten, because admins edit them. */
export async function seedReference() {
  await db().transaction(async (tx) => {
    const perms = Object.entries(PERMISSIONS).map(([key, description]) => ({ key, description }));
    await tx.insert(t.permissions).values(perms).onConflictDoUpdate({ target: t.permissions.key, set: { description: sql`excluded.description` } });
    await tx.delete(t.permissions).where(notInArray(t.permissions.key, perms.map((p) => p.key)));
    for (const [key, r] of Object.entries(ROLES)) {
      const { permissions, ...role } = r;
      await tx.insert(t.roles).values({ key, ...role }).onConflictDoUpdate({ target: t.roles.key, set: role });
      await tx.insert(t.rolePermissions).values(permissions.map((permissionKey) => ({ roleKey: key, permissionKey }))).onConflictDoNothing();
      await tx.delete(t.rolePermissions).where(and(sql`${t.rolePermissions.roleKey} = ${key}`, notInArray(t.rolePermissions.permissionKey, permissions)));
    }
    await tx.insert(t.subscriptionPlans).values(PLANS).onConflictDoNothing();
  });
}
