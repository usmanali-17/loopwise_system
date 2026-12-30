import { randomBytes } from "node:crypto";
/** The browser tests run the production build against their own throwaway database, with email written to files. */
export const PORT = 3100;
export const BASE_URL = `http://localhost:${PORT}`;
const server = process.env.E2E_DATABASE_SERVER ?? "postgres://loopwise:loopwise@127.0.0.1:5433";
export const ADMIN_DB = `${server}/postgres`;
export const DB_NAME = "loopwise_e2e";
const secret = () => randomBytes(32).toString("hex");
export const serverEnv = () => ({
  DATABASE_URL: `${server}/${DB_NAME}`, APP_URL: BASE_URL, BETTER_AUTH_SECRET: secret(), APP_SECRET: secret(), CRON_SECRET: secret(), EMAIL_PROVIDER: "file", EMAIL_FROM: "Loopwise <test@example.com>", STORAGE_DRIVER: "local", ALLOW_LOCAL_DRIVERS: "true",
  // Blank values win over .env.local, so a developer's real credentials are never used by a test.
  ...Object.fromEntries("RESEND_API_KEY RESEND_WEBHOOK_SECRET R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET APPLE_PASS_TYPE_ID APPLE_TEAM_ID APPLE_PASS_CERT_BASE64 APPLE_PASS_KEY_BASE64 APPLE_PASS_KEY_PASSPHRASE APPLE_WWDR_CERT_BASE64 GOOGLE_WALLET_ISSUER_ID GOOGLE_WALLET_SERVICE_ACCOUNT_BASE64 WHATSAPP_PHONE_NUMBER_ID WHATSAPP_ACCESS_TOKEN WHATSAPP_APP_SECRET WHATSAPP_VERIFY_TOKEN TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN TWILIO_FROM SENTRY_DSN".split(" ").map((k) => [k, ""])),
});
