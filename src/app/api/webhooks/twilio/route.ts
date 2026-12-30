import { env } from "@/server/env";
import { route } from "@/server/http";
import { applyProviderStatus } from "@/server/services/messages";
import { verifyTwilio } from "@/server/webhooks";

export const POST = route(async (req: Request) => {
  const token = env().TWILIO_AUTH_TOKEN, params = new URLSearchParams(await req.text());
  if (!token || !verifyTwilio(token, req.headers.get("x-twilio-signature"), `${env().APP_URL}/api/webhooks/twilio`, params)) return new Response("Invalid signature", { status: 401 });
  const sid = params.get("MessageSid"), s = params.get("MessageStatus");
  const status = s === "delivered" ? "delivered" : s === "failed" || s === "undelivered" ? "failed" : null;
  if (sid && status) await applyProviderStatus({ provider: "twilio", providerMessageId: sid, status, detail: params.get("ErrorCode") && `Twilio error ${params.get("ErrorCode")}`, eventId: `${sid}:${status}` });
  return new Response(null, { status: 204 });
});
