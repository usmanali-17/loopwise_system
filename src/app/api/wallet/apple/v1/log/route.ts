import { clientIp, rateLimit } from "@/server/rate-limit";
import { route } from "@/server/http";

/** Devices report pass problems here. Unauthenticated by Apple's design, so it is rate limited and truncated. */
export const POST = route(async (req: Request) => {
  await rateLimit(`apple-log:${clientIp(req.headers)}`, 30, 300);
  console.warn("Apple Wallet device log:", (await req.text()).slice(0, 2000).replace(/[\r\n]+/g, " "));
  return new Response(null, { status: 200 });
});
