import { route } from "@/server/http";
import { clientIp, rateLimit } from "@/server/rate-limit";
import { getCard } from "@/server/services/enrollment";
import { googleConfig } from "@/server/wallet/google";
import { issueGoogleLink } from "@/server/wallet/sync";

export const GET = route(async (req: Request, { params }: { params: Promise<{ token: string }> }) => {
  await rateLimit(`pass:${clientIp(req.headers)}`, 60, 300);
  const card = googleConfig() ? await getCard((await params).token) : null;
  const link = card && (await issueGoogleLink(card.membership.id));
  return link ? Response.redirect(link, 302) : new Response("Google Wallet is not available for this card.", { status: 404 });
});
