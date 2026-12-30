import { sql } from "drizzle-orm";
import { db } from "./db";
import { AppError } from "./errors";

/** Fixed window in Postgres: correct across serverless instances, with no extra infrastructure. */
export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const { rows } = await db().execute<{ count: number }>(sql`
    insert into rate_limits (key, count, reset_at) values (${key}, 1, now() + make_interval(secs => ${windowSeconds}))
    on conflict (key) do update set
      count = case when rate_limits.reset_at < now() then 1 else rate_limits.count + 1 end,
      reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
    returning count`);
  if (rows[0]!.count > limit) throw new AppError("Too many attempts. Please wait a few minutes and try again.", "rate_limited");
}
/** Vercel overwrites x-forwarded-for, so the first hop is trustworthy there. Self-hosting needs a proxy that does the same. */
export const clientIp = (h: Headers) => h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
