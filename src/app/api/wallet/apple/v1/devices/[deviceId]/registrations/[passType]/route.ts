import { and, eq, sql } from "drizzle-orm";
import { db, t } from "@/server/db";
import { env } from "@/server/env";
import { route } from "@/server/http";

/** After a push, the device asks which of its passes changed. Serials are useless without their own auth token. */
export const GET = route(async (req: Request, { params }: { params: Promise<{ deviceId: string; passType: string }> }) => {
  const { deviceId, passType } = await params;
  if (passType !== env().APPLE_PASS_TYPE_ID) return new Response(null, { status: 404 });
  const since = Number(new URL(req.url).searchParams.get("passesUpdatedSince") ?? 0);
  const rows = await db().select({ serial: t.walletPasses.serial, updatedAt: t.loyaltyMemberships.updatedAt }).from(t.appleDeviceRegistrations)
    .innerJoin(t.walletPasses, eq(t.walletPasses.id, t.appleDeviceRegistrations.passId)).innerJoin(t.loyaltyMemberships, eq(t.loyaltyMemberships.id, t.walletPasses.membershipId))
    .where(and(eq(t.appleDeviceRegistrations.deviceId, deviceId), Number.isFinite(since) && since > 0 ? sql`date_trunc('milliseconds', ${t.loyaltyMemberships.updatedAt}) > ${new Date(since).toISOString()}::timestamptz` : undefined));
  if (!rows.length) return new Response(null, { status: 204 });
  return Response.json({ serialNumbers: rows.map((r) => r.serial), lastUpdated: String(Math.max(...rows.map((r) => r.updatedAt.getTime()))) });
});
