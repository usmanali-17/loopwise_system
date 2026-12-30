import { and, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import { randomToken } from "../crypto";
import { db, t } from "../db";
import { enqueue } from "../jobs/queue";
import { appleConfig, buildPkpass, pushPassUpdates } from "./apple";
import { loadPassData } from "./data";
import { googleConfig, notifyGoogleObject, objectId, saveLink, upsertGoogleClass, upsertGoogleObject } from "./google";

/** Creates the pass record on first request; afterwards returns the same serial, so a card never exists twice in a wallet. */
async function ensurePass(businessId: string, membershipId: string, platform: "apple" | "google", serial: string) {
  await db().insert(t.walletPasses).values({ businessId, membershipId, platform, serial }).onConflictDoNothing({ target: [t.walletPasses.membershipId, t.walletPasses.platform] });
  const [pass] = await db().select().from(t.walletPasses).where(and(eq(t.walletPasses.membershipId, membershipId), eq(t.walletPasses.platform, platform)));
  return pass!;
}
export async function issueApplePass(membershipId: string) {
  const data = await loadPassData(membershipId);
  if (!data || data.voided) return null;
  const pass = await ensurePass(data.business.id, membershipId, "apple", randomToken(18));
  return buildPkpass(data, pass.serial);
}
export async function issueGoogleLink(membershipId: string) {
  const cfg = googleConfig(), data = await loadPassData(membershipId);
  if (!cfg || !data || data.voided) return null;
  await upsertGoogleClass(data);
  await upsertGoogleObject(data);
  await ensurePass(data.business.id, membershipId, "google", objectId(cfg, membershipId));
  // Google does not call back when the card is saved, so look shortly afterwards.
  await enqueue(db(), "wallet.sync", { membershipId }, { businessId: data.business.id, runAt: new Date(Date.now() + 5 * 60_000), dedupeKey: `wallet-check:${membershipId}` });
  return saveLink(data);
}

/** Job handler: brings every issued pass for one card up to date. Safe to repeat. */
export async function syncMembership(membershipId: string) {
  const passes = await db().select().from(t.walletPasses).where(and(eq(t.walletPasses.membershipId, membershipId), ne(t.walletPasses.status, "removed")));
  if (!passes.length) return;
  const data = await loadPassData(membershipId);
  if (!data) return;
  let failure: unknown;
  for (const pass of passes) {
    try {
      const patch: Partial<typeof t.walletPasses.$inferInsert> = { syncedVersion: data.membership.version, lastSyncedAt: new Date(), lastError: null };
      if (pass.platform === "apple") {
        if (!appleConfig()) continue;
        const regs = await db().select().from(t.appleDeviceRegistrations).where(eq(t.appleDeviceRegistrations.passId, pass.id));
        const { gone } = await pushPassUpdates(regs.map((r) => r.pushToken));
        if (gone.length) await db().delete(t.appleDeviceRegistrations).where(and(eq(t.appleDeviceRegistrations.passId, pass.id), inArray(t.appleDeviceRegistrations.pushToken, gone)));
      } else {
        if (!googleConfig()) continue;
        const { saved } = await upsertGoogleObject(data);
        if (saved) patch.status = "installed";
        const [note] = await db().select({ id: t.campaignMessages.id }).from(t.campaignMessages)
          .where(and(eq(t.campaignMessages.recipient, membershipId), eq(t.campaignMessages.channel, "wallet"), eq(t.campaignMessages.status, "sent"), gt(t.campaignMessages.sentAt, pass.lastSyncedAt ?? new Date(0)))).orderBy(sql`${t.campaignMessages.sentAt} desc`).limit(1);
        if (note && data.membership.walletMessage) await notifyGoogleObject(data, note.id);
      }
      await db().update(t.walletPasses).set(patch).where(eq(t.walletPasses.id, pass.id));
    } catch (error) {
      failure = error; // one platform being down must not stop the other
      await db().update(t.walletPasses).set({ lastError: (error instanceof Error ? error.message : String(error)).slice(0, 500) }).where(eq(t.walletPasses.id, pass.id));
    }
  }
  if (failure) throw failure;
}
/** A design or status change touches every card, so the class is updated once and cards are fanned out as separate jobs. */
export async function syncProgram(programId: string) {
  const [row] = await db().select({ program: t.loyaltyPrograms, business: t.businesses }).from(t.loyaltyPrograms).innerJoin(t.businesses, eq(t.businesses.id, t.loyaltyPrograms.businessId)).where(eq(t.loyaltyPrograms.id, programId));
  if (!row) return;
  const stale = await db().selectDistinct({ id: t.loyaltyMemberships.id }).from(t.loyaltyMemberships).innerJoin(t.walletPasses, eq(t.walletPasses.membershipId, t.loyaltyMemberships.id))
    .where(and(eq(t.loyaltyMemberships.programId, programId), ne(t.walletPasses.status, "removed"), lt(t.walletPasses.syncedVersion, t.loyaltyMemberships.version)));
  if (stale.length && googleConfig()) await upsertGoogleClass(row);
  for (const m of stale) await enqueue(db(), "wallet.sync", { membershipId: m.id }, { businessId: row.business.id, dedupeKey: `wallet:${m.id}` });
}
