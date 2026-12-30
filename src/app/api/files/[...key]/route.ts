import { png, route } from "@/server/http";
import { readFileByKey } from "@/server/storage";

/** Logos only. Keys are random and content never changes under a key, so they can be cached for good. */
export const GET = route(async (_req: Request, { params }: { params: Promise<{ key: string[] }> }) => {
  const file = await readFileByKey((await params).key.join("/"));
  return file ? png(file, "public, max-age=31536000, immutable") : new Response("Not found", { status: 404 });
});
