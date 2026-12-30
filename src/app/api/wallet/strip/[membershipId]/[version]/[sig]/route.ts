import sharp from "sharp";
import { stampStripSvg } from "@/lib/stamps";
import { mac, safeEqual } from "@/server/crypto";
import { png, route } from "@/server/http";
import { loadPassData } from "@/server/wallet/data";

export const GET = route(async (_req: Request, { params }: { params: Promise<{ membershipId: string; version: string; sig: string }> }) => {
  const { membershipId, version, sig } = await params;
  const data = safeEqual(sig, mac("strip", `${membershipId}:${version}`)) ? await loadPassData(membershipId) : null;
  if (!data) return new Response("Not found", { status: 404 });
  return png(await sharp(Buffer.from(stampStripSvg(data.program.design, data.membership.currentStamps, data.program.stampsRequired, 1032, 336))).png().toBuffer(), "public, max-age=300");
});
