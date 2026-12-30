import { after } from "next/server";
import { reportError } from "../monitoring";
import { processJobs } from "./runner";

/** Runs due jobs right after the response is sent. The cron endpoint is the safety net if this is cut short. */
export function kickJobs() {
  after(() => processJobs({ budgetMs: 8_000 }).catch(reportError));
}
