import { eq } from "drizzle-orm";
import { db, t } from "@/server/db";
import { route } from "@/server/http";
import { buildPkpass, validPassAuth } from "@/server/wallet/apple";
import { loadPassData } from "@/server/wallet/data";

export const GET = route(async (req: Request, { params }: { params: Promise<{ passType: string; serial: string }> }) => {
  const { serial } = await params;
  if (!validPassAuth(req.headers.get("authorization"), serial)) return new Response(null, { status: 401 });
  const [pass] = await db().select().from(t.walletPasses).where(eq(t.walletPasses.serial, serial));
  const data = pass && (await loadPassData(pass.membershipId));
  if (!data) return new Response(null, { status: 404 });
  const modified = data.membership.updatedAt, since = Date.parse(req.headers.get("if-modified-since") ?? "");
  if (since && Math.floor(modified.getTime() / 1000) * 1000 <= since) return new Response(null, { status: 304 });
  return new Response(new Uint8Array(await buildPkpass(data, serial)), { headers: { "content-type": "application/vnd.apple.pkpass", "last-modified": modified.toUTCString(), "cache-control": "no-store" } });
});
