import "server-only";
import { getTableName, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../env";
import * as schema from "./schema";

const holder = globalThis as unknown as { lwPool?: Pool; lwDb?: NodePgDatabase<typeof schema> };

/** One small pool per process. On Vercel, point DATABASE_URL at Neon's pooled (-pooler) host. */
export function pool() {
  if (!holder.lwPool) {
    holder.lwPool = new Pool({ connectionString: env().DATABASE_URL, max: 10, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
    holder.lwPool.on("error", (e) => console.error("Idle database connection failed:", e.message));
  }
  return holder.lwPool;
}
export function db() { return (holder.lwDb ??= drizzle(pool(), { schema })); }

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Executor = Db | Tx;
/**
 * "table"."column", always. Drizzle drops the table name from columns inside sql`` in single-table selects,
 * which makes a correlated subquery silently compare against its own table. Use this in every subquery.
 */
export const full = (c: PgColumn) => sql`${sql.identifier(getTableName(c.table))}.${sql.identifier(c.name)}`;
export * as t from "./schema";
