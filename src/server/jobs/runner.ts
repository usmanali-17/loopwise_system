import { and, eq, sql } from "drizzle-orm";
import { db, t } from "../db";
import { reportError } from "../monitoring";
import { PermanentJobError } from "./errors";
import { handlers } from "./handlers";
import type { JobType } from "./queue";

const LOCK_MINUTES = 5;

const backoffSeconds = (attempt: number) => Math.min(3600, 15 * 4 ** (attempt - 1)) * (0.8 + Math.random() * 0.4);

type Job = { id: string; type: string; payload: Record<string, unknown>; attempts: number; max_attempts: number; business_id: string | null };

async function claim(limit: number): Promise<Job[]> {
  // A job still "running" past its lock belonged to a process that died: hand it out again, or bury it if spent.
  await db().execute(sql`
    update background_jobs set status = 'dead', finished_at = now(), last_error = coalesce(last_error, 'Worker stopped before finishing')
    where status = 'running' and locked_at < now() - make_interval(mins => ${LOCK_MINUTES}) and attempts >= max_attempts`);
  const { rows } = await db().execute<Job>(sql`
    update background_jobs set status = 'running', locked_at = now(), attempts = attempts + 1
    where id in (
      select id from background_jobs
      where (status = 'queued' and run_at <= now())
         or (status = 'running' and locked_at < now() - make_interval(mins => ${LOCK_MINUTES}) and attempts < max_attempts)
      order by run_at limit ${limit} for update skip locked)
    returning id, type, payload, attempts, max_attempts, business_id`);
  return rows;
}

async function run(job: Job) {
  try {
    const handler = handlers[job.type as JobType] as ((p: unknown, c: { lastAttempt: boolean }) => Promise<void>) | undefined;
    if (!handler) throw new PermanentJobError(`No handler for job type ${job.type}`);
    await handler(job.payload, { lastAttempt: job.attempts >= job.max_attempts });
    // Transactional email payloads contain one-time links, so they are not kept once sent.
    await db().update(t.backgroundJobs)
      .set({ status: "succeeded", finishedAt: new Date(), lockedAt: null, lastError: null, ...(job.type === "email.transactional" && { payload: {} }) })
      .where(eq(t.backgroundJobs.id, job.id));
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const dead = error instanceof PermanentJobError || job.attempts >= job.max_attempts;
    await db().transaction(async (tx) => {
      await tx.update(t.backgroundJobs).set(dead
        ? { status: "dead", finishedAt: new Date(), lockedAt: null, lastError: message.slice(0, 2000) }
        : { status: "queued", lockedAt: null, lastError: message.slice(0, 2000), dedupeKey: null, runAt: new Date(Date.now() + backoffSeconds(job.attempts) * 1000) },
      ).where(and(eq(t.backgroundJobs.id, job.id), eq(t.backgroundJobs.status, "running")));
      if (dead && job.business_id) {
        await tx.insert(t.notifications).values({
          businessId: job.business_id, type: "job.failed", title: "A background task could not be completed",
          body: `${job.type === "wallet.sync" ? "A wallet card could not be updated" : "A scheduled task failed"} after ${job.attempts} attempt${job.attempts === 1 ? "" : "s"}. The Loopwise team can see the details.`,
        });
      }
    });
    console.error(`Job ${job.type} ${job.id} failed (attempt ${job.attempts}/${job.max_attempts}${dead ? ", giving up" : ""}): ${message}`);
    if (dead) reportError(error, { jobId: job.id, jobType: job.type });
    return false;
  }
}

/** Safe to call from any number of processes at once: SKIP LOCKED gives each job to exactly one of them. */
export async function processJobs({ budgetMs = 20_000, batch = 10 } = {}) {
  const deadline = Date.now() + budgetMs;
  let succeeded = 0, failed = 0;
  while (Date.now() < deadline) {
    const jobs = await claim(batch);
    if (!jobs.length) break;
    for (const ok of await Promise.all(jobs.map(run))) if (ok) succeeded++; else failed++;
  }
  return { succeeded, failed };
}
