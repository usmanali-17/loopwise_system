import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/server/db";
import { jobHealth } from "@/server/services/admin";

export async function GET() {
  await connection();
  try {
    await db().execute(sql`select 1`);
    const jobs = await jobHealth();
    const ok = jobs.overdue === 0;
    return Response.json({ ok, database: "up", jobs: ok ? "on time" : "behind" }, { status: ok ? 200 : 503 });
  } catch { return Response.json({ ok: false, database: "down" }, { status: 503 }); }
}
