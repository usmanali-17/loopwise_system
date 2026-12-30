import { AwsClient } from "aws4fetch";
import { sql } from "drizzle-orm";
import { db, t } from "../db";
import { env } from "../env";
import { channelReady, emailDriver } from "../messaging/providers";
import { storageDriver } from "../storage";
import { checkAppleConfig } from "../wallet/apple";
import { checkGoogleConfig } from "../wallet/google";

export const INTEGRATIONS = { apple_wallet: "Apple Wallet", google_wallet: "Google Wallet", email: "Email", whatsapp: "WhatsApp", sms: "SMS", storage: "File storage" } as const;
type Check = { ok: boolean; detail: string };
const none: Check = { ok: false, detail: "Not configured" };

async function http(url: string, headers: Record<string, string>, good: string): Promise<Check> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  return res.ok ? { ok: true, detail: good } : { ok: false, detail: `Returned ${res.status}` };
}
const checks: Record<keyof typeof INTEGRATIONS, () => Promise<Check>> = {
  apple_wallet: async () => checkAppleConfig(),
  google_wallet: checkGoogleConfig,
  email: async () => {
    const d = emailDriver();
    if (d === "file") return { ok: true, detail: "Development only: messages are written to .data/mail, not delivered" };
    if (!d) return none;
    // A send-only key answers 401 restricted_api_key here, which still proves the key is recognised.
    const res = await fetch("https://api.resend.com/domains", { headers: { authorization: `Bearer ${env().RESEND_API_KEY}` }, signal: AbortSignal.timeout(10_000) });
    return res.ok || (await res.text()).includes("restricted_api_key") ? { ok: true, detail: "Resend accepted the API key" } : { ok: false, detail: `Resend returned ${res.status}` };
  },
  whatsapp: async () => (channelReady("whatsapp") ? http(`https://graph.facebook.com/v23.0/${env().WHATSAPP_PHONE_NUMBER_ID}?fields=id`, { authorization: `Bearer ${env().WHATSAPP_ACCESS_TOKEN}` }, "Phone number is reachable") : none),
  sms: async () => (channelReady("sms") ? http(`https://api.twilio.com/2010-04-01/Accounts/${env().TWILIO_ACCOUNT_SID}.json`, { authorization: `Basic ${Buffer.from(`${env().TWILIO_ACCOUNT_SID}:${env().TWILIO_AUTH_TOKEN}`).toString("base64")}` }, "Account is reachable") : none),
  storage: async () => {
    const d = storageDriver();
    if (d === "local") return { ok: true, detail: "Development only: files are kept in .data/uploads" };
    if (!d) return none;
    const e = env();
    const res = await new AwsClient({ accessKeyId: e.R2_ACCESS_KEY_ID!, secretAccessKey: e.R2_SECRET_ACCESS_KEY!, service: "s3", region: "auto" }).fetch(`https://${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${e.R2_BUCKET}?list-type=2&max-keys=1`);
    return res.ok ? { ok: true, detail: "Bucket is reachable" } : { ok: false, detail: `R2 returned ${res.status}` };
  },
};
export async function checkIntegrations() {
  await Promise.all((Object.keys(checks) as (keyof typeof checks)[]).map(async (key) => {
    const r = await checks[key]().catch((e: unknown): Check => ({ ok: false, detail: e instanceof Error ? e.message : String(e) }));
    const values = { lastCheckAt: new Date(), lastCheckOk: r.ok, lastCheckDetail: r.detail.slice(0, 500) };
    await db().insert(t.integrationSettings).values({ key, ...values }).onConflictDoUpdate({ target: t.integrationSettings.key, set: { ...values, updatedAt: sql`now()` } });
  }));
}
