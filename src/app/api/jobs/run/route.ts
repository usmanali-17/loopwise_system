import { safeEqual } from "@/server/crypto";
import { env } from "@/server/env";
import { route } from "@/server/http";
import { enqueueScheduled } from "@/server/jobs/handlers";
import { processJobs } from "@/server/jobs/runner";

export const maxDuration = 60;
/** Called every minute by Vercel Cron, which sends CRON_SECRET as a bearer token. */
export const GET = route(async (req: Request) => {
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${env().CRON_SECRET}`)) return new Response("Unauthorized", { status: 401 });
  await enqueueScheduled();
  return Response.json(await processJobs({ budgetMs: 45_000 }));
});
