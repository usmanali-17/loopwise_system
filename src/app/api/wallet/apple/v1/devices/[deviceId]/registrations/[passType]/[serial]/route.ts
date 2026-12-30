import { and, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, t } from "@/server/db";
import { route } from "@/server/http";
import { validPassAuth } from "@/server/wallet/apple";

type P = { params: Promise<{ deviceId: string; passType: string; serial: string }> };
const body = z.object({ pushToken: z.string().regex(/^[0-9a-fA-F]{32,200}$/) });
async function find(req: Request, serial: string) {
  if (!validPassAuth(req.headers.get("authorization"), serial)) return null;
  const [pass] = await db().select().from(t.walletPasses).where(and(eq(t.walletPasses.serial, serial), eq(t.walletPasses.platform, "apple")));
  return pass ?? null;
}
/** Apple calls this when a pass is added to a device. 201: newly registered, 200: already was. */
export const POST = route(async (req: Request, { params }: P) => {
  const { deviceId, serial } = await params;
  const pass = await find(req, serial);
  if (!pass) return new Response(null, { status: 401 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || deviceId.length > 128) return new Response(null, { status: 400 });
  const { pushToken } = parsed.data;
  const [row] = await db().insert(t.appleDeviceRegistrations).values({ deviceId, passId: pass.id, pushToken })
    .onConflictDoUpdate({ target: [t.appleDeviceRegistrations.deviceId, t.appleDeviceRegistrations.passId], set: { pushToken } }).returning({ isNew: sql<boolean>`xmax = 0` });
  await db().update(t.walletPasses).set({ status: "installed" }).where(eq(t.walletPasses.id, pass.id));
  return new Response(null, { status: row!.isNew ? 201 : 200 });
});
export const DELETE = route(async (req: Request, { params }: P) => {
  const { deviceId, serial } = await params;
  const pass = await find(req, serial);
  if (!pass) return new Response(null, { status: 401 });
  await db().delete(t.appleDeviceRegistrations).where(and(eq(t.appleDeviceRegistrations.deviceId, deviceId), eq(t.appleDeviceRegistrations.passId, pass.id)));
  const [left] = await db().select({ n: count() }).from(t.appleDeviceRegistrations).where(eq(t.appleDeviceRegistrations.passId, pass.id));
  if (!left!.n) await db().update(t.walletPasses).set({ status: "removed" }).where(eq(t.walletPasses.id, pass.id));
  return new Response(null, { status: 200 });
});
