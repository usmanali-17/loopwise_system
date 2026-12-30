import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Channel } from "@/lib/domain";
import { env, localDriversAllowed } from "../env";
import { PermanentJobError } from "../jobs/errors";

export type SendResult = { provider: string; providerMessageId: string | null };
export type EmailMessage = { to: string; subject: string; html: string; text: string; idempotencyKey: string; headers?: Record<string, string>; fromName?: string };

/** 4xx means our request is wrong and will stay wrong. 408, 429 and 5xx are worth another try. */
async function ensureOk(res: Response, provider: string) {
  if (res.ok) return;
  const detail = (await res.text()).slice(0, 300);
  const message = `${provider} returned ${res.status}: ${detail}`;
  if (res.status >= 400 && res.status < 500 && ![408, 429].includes(res.status)) throw new PermanentJobError(message);
  throw new Error(message);
}
const timeout = () => AbortSignal.timeout(15_000);

export function emailDriver(): "resend" | "file" | null {
  const e = env();
  if (e.EMAIL_PROVIDER === "file") return localDriversAllowed() ? "file" : null;
  return e.RESEND_API_KEY && e.EMAIL_FROM ? "resend" : null;
}
/** Which customer channels can really send right now. The UI offers nothing else. */
export function channelReady(channel: Channel): boolean {
  const e = env();
  switch (channel) {
    case "email": return emailDriver() !== null;
    case "whatsapp": return !!(e.WHATSAPP_ACCESS_TOKEN && e.WHATSAPP_PHONE_NUMBER_ID);
    case "sms": return !!(e.TWILIO_ACCOUNT_SID && e.TWILIO_AUTH_TOKEN && e.TWILIO_FROM);
    case "wallet": return !!(e.APPLE_PASS_CERT_BASE64 || e.GOOGLE_WALLET_SERVICE_ACCOUNT_BASE64);
  }
}

export async function sendEmail(m: EmailMessage): Promise<SendResult> {
  const driver = emailDriver();
  if (!driver) throw new PermanentJobError("Email is not configured (see ENVIRONMENT.md).");
  if (driver === "file") {
    const dir = path.join(process.cwd(), ".data", "mail");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${Date.now()}-${m.idempotencyKey.replace(/[^\w-]/g, "")}.json`), JSON.stringify(m, null, 2));
    return { provider: "file", providerMessageId: m.idempotencyKey };
  }
  const address = /<([^>]+)>/.exec(env().EMAIL_FROM!)?.[1] ?? env().EMAIL_FROM!;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: timeout(),
    headers: { authorization: `Bearer ${env().RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": m.idempotencyKey },
    body: JSON.stringify({ from: m.fromName ? `${m.fromName.replace(/["<>\r\n,]/g, "")} via Loopwise <${address}>` : env().EMAIL_FROM, to: [m.to], subject: m.subject, html: m.html, text: m.text, headers: m.headers }),
  });
  await ensureOk(res, "Resend");
  return { provider: "resend", providerMessageId: ((await res.json()) as { id: string }).id };
}

/**
 * Business-initiated WhatsApp messages must use a template that Meta has approved.
 * Convention: {{1}} is the customer's first name and {{2}} is the message text. See ENVIRONMENT.md.
 */
export async function sendWhatsApp(m: { to: string; template: string; params: string[]; locale: string }): Promise<SendResult> {
  if (!channelReady("whatsapp")) throw new PermanentJobError("WhatsApp is not configured (see ENVIRONMENT.md).");
  const res = await fetch(`https://graph.facebook.com/v23.0/${env().WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST", signal: timeout(), headers: { authorization: `Bearer ${env().WHATSAPP_ACCESS_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to: m.to.replace("+", ""), type: "template",
      // Template parameters may not contain line breaks or runs of spaces.
      template: { name: m.template, language: { code: m.locale }, components: [{ type: "body", parameters: m.params.map((text) => ({ type: "text", text: text.replace(/\s+/g, " ").trim() })) }] },
    }),
  });
  await ensureOk(res, "WhatsApp");
  return { provider: "whatsapp", providerMessageId: ((await res.json()) as { messages: { id: string }[] }).messages[0]?.id ?? null };
}
export async function sendSms(m: { to: string; body: string; statusCallback: string }): Promise<SendResult> {
  if (!channelReady("sms")) throw new PermanentJobError("SMS is not configured (see ENVIRONMENT.md).");
  const e = env();
  const from: Record<string, string> = e.TWILIO_FROM!.startsWith("MG") ? { MessagingServiceSid: e.TWILIO_FROM! } : { From: e.TWILIO_FROM! };
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${e.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: "POST", signal: timeout(), headers: { authorization: `Basic ${Buffer.from(`${e.TWILIO_ACCOUNT_SID}:${e.TWILIO_AUTH_TOKEN}`).toString("base64")}` },
    body: new URLSearchParams({ To: m.to, Body: m.body, ...from, ...(m.statusCallback.startsWith("https://") && { StatusCallback: m.statusCallback }) }),
  });
  await ensureOk(res, "Twilio");
  return { provider: "twilio", providerMessageId: ((await res.json()) as { sid: string }).sid };
}
