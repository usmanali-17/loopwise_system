import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll } from "vitest";
import { ADMIN_URL, TEMPLATE } from "./global-setup";

const name = `lwt_${randomBytes(6).toString("hex")}`;
async function admin(sql: string) {
  const c = new Client(ADMIN_URL);
  await c.connect();
  try { await c.query(sql); } finally { await c.end(); }
}
process.env.DATABASE_URL = ADMIN_URL.replace(/\/postgres$/, `/${name}`);
beforeAll(async () => {
  await admin(`create database ${name} template ${TEMPLATE}`);
  const { seedReference } = await import("@/server/db/reference");
  await seedReference();
});
afterAll(async () => {
  const { pool } = await import("@/server/db");
  await pool().end();
  await admin(`drop database ${name} with (force)`);
});
