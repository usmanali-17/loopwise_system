/** Applies migrations and reference data (roles, permissions, plans). Safe to run on every deploy. */
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "../src/server/db";
import { seedReference } from "../src/server/db/reference";

await migrate(db(), { migrationsFolder: "./drizzle" });
await seedReference();
console.log("Database is up to date.");
await pool().end();
