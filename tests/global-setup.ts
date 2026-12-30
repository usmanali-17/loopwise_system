import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

export const ADMIN_URL = process.env.TEST_ADMIN_URL ?? "postgres://loopwise:loopwise@127.0.0.1:5433/postgres";
export const TEMPLATE = "loopwise_test_template";
/** Builds one migrated template database. Each test file then runs on its own copy, so files can run in parallel. */
export default async function setup() {
  const admin = new Client(ADMIN_URL);
  await admin.connect();
  const { rows } = await admin.query("select datname from pg_database where datname like 'lwt\\_%' or datname = $1", [TEMPLATE]);
  for (const r of rows) await admin.query(`drop database "${r.datname}" with (force)`);
  await admin.query(`create database ${TEMPLATE}`);
  const client = new Client(ADMIN_URL.replace(/\/postgres$/, `/${TEMPLATE}`));
  await client.connect();
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  await client.end();
  await admin.end();
}
