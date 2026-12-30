/** Runs background jobs continuously. For local development and self-hosting; Vercel uses cron instead. */
import { enqueueScheduled } from "../src/server/jobs/handlers";
import { processJobs } from "../src/server/jobs/runner";
import { pool } from "../src/server/db";

let running = true;
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { running = false; });
console.log("Worker started.");
while (running) {
  try { await enqueueScheduled(); await processJobs({ budgetMs: 30_000 }); } catch (e) { console.error("Worker loop failed:", e); }
  await new Promise((r) => setTimeout(r, 5_000));
}
await pool().end();
