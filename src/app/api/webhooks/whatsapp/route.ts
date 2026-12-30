import { env } from "@/server/env";
import { route } from "@/server/http";
import { applyProviderStatus } from "@/server/services/messages";
import { safeEqual } from "@/server/crypto";
import { verifyMeta } from "@/server/webhooks";

export const GET = route(async (req: Request) => {
  const q = new URL(req.url).searchParams, token = env().WHATSAPP_VERIFY_TOKEN;
  return token && q.get("hub.mode") === "subscribe" && safeEqual(q.get("hub.verify_token") ?? "", token) ? new Response(q.get("hub.challenge")) : new Response("Forbidden", { status: 403 });
});
type Status = { id: string; status: string; timestamp: string; errors?: { title: string }[] };
export const POST = route(async (req: Request) => {
  const secret = env().WHATSAPP_APP_SECRET, body = await req.text();
  if (!secret || !verifyMeta(secret, req.headers.get("x-hub-signature-256"), body)) return new Response("Invalid signature", { status: 401 });
  const payload = JSON.parse(body) as { entry?: { changes?: { value?: { statuses?: Status[] } }[] }[] };
  for (const s of payload.entry?.flatMap((e) => e.changes?.flatMap((c) => c.value?.statuses ?? []) ?? []) ?? []) {
    if (s.status === "delivered" || s.status === "failed") await applyProviderStatus({ provider: "whatsapp", providerMessageId: s.id, status: s.status, detail: s.errors?.[0]?.title, eventId: `${s.id}:${s.status}` });
  }
  return new Response(null, { status: 200 });
});
