import { and, inArray, lt, sql } from "drizzle-orm";
import { db, t } from "../db";
import { sendEmail } from "../messaging/providers";
import { advanceCampaigns, executeAutomation, handleAutomationEvent, runCampaign, scanTimedAutomations } from "../services/campaigns";
import { checkIntegrations } from "../services/integrations";
import { expireRewardsAndStamps } from "../services/loyalty";
import { sendMessage } from "../services/messages";
import { sha256 } from "../crypto";
import { syncMembership, syncProgram } from "../wallet/sync";
import { enqueue, type JobPayloads, type JobType } from "./queue";

type Context = { lastAttempt: boolean };
export const handlers: { [K in JobType]: (payload: JobPayloads[K], ctx: Context) => Promise<void> } = {
  "email.transactional": async (p) => { await sendEmail({ ...p, idempotencyKey: sha256(`${p.to}|${p.subject}|${p.text}`).slice(0, 40) }); },
  "wallet.sync": ({ membershipId }) => syncMembership(membershipId),
  "wallet.sync_program": ({ programId }) => syncProgram(programId),
  "campaign.launch": ({ campaignId }) => runCampaign(campaignId),
  "message.send": ({ messageId }, ctx) => sendMessage(messageId, ctx.lastAttempt),
  "automation.event": handleAutomationEvent,
  "automation.execute": ({ executionId }) => executeAutomation(executionId),
  "schedule.minute": advanceCampaigns,
  "schedule.daily": async () => {
    await expireRewardsAndStamps();
    await scanTimedAutomations();
    await purge();
    await enqueue(db(), "integrations.check", {});
  },
  "integrations.check": checkIntegrations,
};

/** Retention. Loyalty, consent and audit records are kept; operational leftovers are not. */
async function purge() {
  await db().delete(t.backgroundJobs).where(and(inArray(t.backgroundJobs.status, ["succeeded"]), lt(t.backgroundJobs.finishedAt, sql`now() - interval '14 days'`)));
  await db().delete(t.backgroundJobs).where(and(inArray(t.backgroundJobs.status, ["dead"]), lt(t.backgroundJobs.finishedAt, sql`now() - interval '90 days'`)));
  await db().delete(t.rateLimits).where(lt(t.rateLimits.resetAt, sql`now() - interval '1 day'`));
  await db().delete(t.notifications).where(lt(t.notifications.createdAt, sql`now() - interval '90 days'`));
  await db().delete(t.sessions).where(lt(t.sessions.expiresAt, sql`now()`));
  await db().delete(t.verifications).where(lt(t.verifications.expiresAt, sql`now() - interval '1 day'`));
}

/** Called by cron every minute. Dedupe keys make overlapping or repeated calls harmless. */
export async function enqueueScheduled(now = new Date()) {
  await enqueue(db(), "schedule.minute", {}, { dedupeKey: "schedule.minute" });
  // 04:00 UTC is 09:00 in Lahore. Any later call the same day also triggers it, so one missed minute loses nothing.
  if (now.getUTCHours() >= 4) {
    const day = now.toISOString().slice(0, 10);
    const { rowCount } = await db().execute(sql`insert into platform_settings (key, value) values ('last_daily_run', to_jsonb(${day}::text)) on conflict (key) do update set value = excluded.value, updated_at = now() where platform_settings.value <> excluded.value`);
    if (rowCount) await enqueue(db(), "schedule.daily", { day }, { dedupeKey: `daily:${day}` });
  }
}
