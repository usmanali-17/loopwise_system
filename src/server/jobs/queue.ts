import { sql } from "drizzle-orm";
import { t, type Executor } from "../db";

export type JobPayloads = {
  "email.transactional": { to: string; subject: string; html: string; text: string };
  "wallet.sync": { membershipId: string };
  "wallet.sync_program": { programId: string };
  "campaign.launch": { campaignId: string };
  "message.send": { messageId: string };
  "automation.event": { trigger: string; membershipId: string; occurrence: string; stamps?: number };
  "automation.execute": { executionId: string };
  "schedule.minute": Record<string, never>;
  "schedule.daily": { day: string };
  "integrations.check": Record<string, never>;
};
export type JobType = keyof JobPayloads;

/**
 * Pass the surrounding transaction: the job then exists if and only if the change that needs it was committed.
 * With a dedupeKey, a second request for the same waiting work is dropped (the waiting job reads current state anyway).
 */
export async function enqueue<T extends JobType>(
  ex: Executor, type: T, payload: JobPayloads[T],
  opts: { businessId?: string | null; runAt?: Date; dedupeKey?: string; maxAttempts?: number } = {},
) {
  await ex.insert(t.backgroundJobs)
    .values({ type, payload, businessId: opts.businessId ?? null, runAt: opts.runAt ?? sql`now()`, dedupeKey: opts.dedupeKey, maxAttempts: opts.maxAttempts ?? 6 })
    .onConflictDoNothing({ target: t.backgroundJobs.dedupeKey, where: sql`${t.backgroundJobs.dedupeKey} is not null and ${t.backgroundJobs.status} = 'queued'` });
}
