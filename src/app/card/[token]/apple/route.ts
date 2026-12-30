import { route } from "@/server/http";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { getCard } from "@/server/services/enrollment";
import { appleConfig } from "@/server/wallet/apple";
import { issueApplePass } from "@/server/wallet/sync";

export const GET = route(async (req: Request, { params }: { params: Promise<{ token: string }> }) => {
  await rateLimit(`pass:${clientIp(req.headers)}`, 60, 300);
  const card = appleConfig() ? await getCard((await params).token) : null;
  const pass = card && (await issueApplePass(card.membership.id));
  if (!pass) return new Response("Apple Wallet is not available for this card.", { status: 404 });
  return new Response(new Uint8Array(pass), { headers: { "content-type": "application/vnd.apple.pkpass", "content-disposition": 'attachment; filename="card.pkpass"', "cache-control": "no-store" } });
});
