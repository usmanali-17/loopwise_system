import "server-only";
import { z } from "zod";

const opt = z.string().optional();
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  APP_URL: z.url().transform((u) => u.replace(/\/$/, "")),
  BETTER_AUTH_SECRET: z.string().min(32),
  APP_SECRET: z.string().min(32),
  CRON_SECRET: z.string().min(16),
  EMAIL_PROVIDER: z.enum(["resend", "file"]).optional(),
  EMAIL_FROM: opt, RESEND_API_KEY: opt, RESEND_WEBHOOK_SECRET: opt,
  STORAGE_DRIVER: z.enum(["r2", "local"]).optional(),
  R2_ACCOUNT_ID: opt, R2_ACCESS_KEY_ID: opt, R2_SECRET_ACCESS_KEY: opt, R2_BUCKET: opt,
  APPLE_PASS_TYPE_ID: opt, APPLE_TEAM_ID: opt, APPLE_PASS_CERT_BASE64: opt, APPLE_PASS_KEY_BASE64: opt,
  APPLE_PASS_KEY_PASSPHRASE: opt, APPLE_WWDR_CERT_BASE64: opt,
  GOOGLE_WALLET_ISSUER_ID: opt, GOOGLE_WALLET_SERVICE_ACCOUNT_BASE64: opt,
  WHATSAPP_PHONE_NUMBER_ID: opt, WHATSAPP_ACCESS_TOKEN: opt, WHATSAPP_APP_SECRET: opt, WHATSAPP_VERIFY_TOKEN: opt,
  TWILIO_ACCOUNT_SID: opt, TWILIO_AUTH_TOKEN: opt, TWILIO_FROM: opt,
  // Lets a production build run locally (e2e tests) with file email and local storage. Never set on a real deployment.
  ALLOW_LOCAL_DRIVERS: opt,
});
export type Env = z.infer<typeof schema>;

let cached: Env | undefined;
/** Parsed lazily so `next build` works without runtime secrets. */
export function env(): Env {
  if (cached) return cached;
  const present = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
  const parsed = schema.safeParse(present);
  if (!parsed.success) {
    // Names only: values could be secrets.
    throw new Error(`Invalid environment: ${parsed.error.issues.map((i) => `${i.path.join(".")} (${i.message})`).join(", ")}. See ENVIRONMENT.md.`);
  }
  return (cached = parsed.data);
}
export const localDriversAllowed = () => env().NODE_ENV !== "production" || env().ALLOW_LOCAL_DRIVERS === "true";
/** Test hook: re-read process.env on next access. */
export const resetEnv = () => { cached = undefined; };
