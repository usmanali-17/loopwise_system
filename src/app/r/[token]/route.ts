import { route } from "@/server/http";
import { trackClick } from "@/server/services/messages";

/** The destination comes from the stored message, never from the URL, so this cannot be used as an open redirect. */
export const GET = route(async (_req: Request, { params }: { params: Promise<{ token: string }> }) => {
  const url = await trackClick((await params).token);
  return url ? new Response(null, { status: 302, headers: { location: url, "cache-control": "no-store" } }) : new Response("This link is no longer valid.", { status: 404 });
});
