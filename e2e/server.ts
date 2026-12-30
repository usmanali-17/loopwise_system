/** Creates a fresh database with sample data, then serves the production build. Run `npm run build` first. */
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { Client } from "pg";
import { ADMIN_DB, DB_NAME, PORT, serverEnv } from "./env";

if (!existsSync(".next/BUILD_ID")) throw new Error("Run npm run build first.");
const admin = new Client(ADMIN_DB);
await admin.connect();
await admin.query(`drop database if exists ${DB_NAME} with (force)`);
await admin.query(`create database ${DB_NAME}`);
await admin.end();
const env = { ...process.env, ...serverEnv() };
for (const script of ["scripts/setup.ts", "scripts/seed.ts"]) execFileSync("node_modules/.bin/tsx", ["--conditions=react-server", script], { env: { ...env, NODE_ENV: "test" }, stdio: "inherit" });
const child = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...env, NODE_ENV: "production" }, stdio: "inherit" });
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => child.kill(s));
child.on("exit", (code) => process.exit(code ?? 0));
