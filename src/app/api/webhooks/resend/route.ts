import { env } from "@/server/env";
import { route } from "@/server/http";
import { applyProviderStatus } from "@/server/services/messages";
import { verifySvix } from "@/server/webhooks";

export const POST = route(async (req: Request) => {
  const secret = env().RESEND_WEBHOOK_SECRET, body = await req.text();
  if (!secret || !verifySvix(secret, req.headers, body)) return new Response("Invalid signature", { status: 401 });
  const e = JSON.parse(body) as { type: string; data: { email_id?: string; bounce?: { message?: string } } };
  const status = e.type === "email.delivered" ? "delivered" : ["email.bounced", "email.failed", "email.complained"].includes(e.type) ? "failed" : null;
  if (status && e.data.email_id) await applyProviderStatus({ provider: "resend", providerMessageId: e.data.email_id, status, detail: e.data.bounce?.message ?? (status === "failed" ? e.type : null), eventId: req.headers.get("svix-id")! });
  return new Response(null, { status: 204 });
});
