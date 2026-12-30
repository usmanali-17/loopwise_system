import { eq } from "drizzle-orm";
import sharp from "sharp";
import { z } from "zod";
import { markSvg } from "@/lib/stamps";
import { db, t } from "@/server/db";
import { png, route } from "@/server/http";

export const GET = route(async (_req: Request, { params }: { params: Promise<{ programId: string }> }) => {
  const id = z.uuid().safeParse((await params).programId);
  const [p] = id.success ? await db().select({ d: t.loyaltyPrograms.design }).from(t.loyaltyPrograms).where(eq(t.loyaltyPrograms.id, id.data)) : [];
  return p ? png(await sharp(Buffer.from(markSvg(660, p.d.background, p.d.accent))).png().toBuffer(), "public, max-age=3600") : new Response("Not found", { status: 404 });
});
