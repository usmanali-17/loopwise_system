import { route } from "@/server/http";
import { unsubscribe } from "@/server/services/messages";

/** RFC 8058 one-click unsubscribe, called by the mail provider. */
export const POST = route(async (_req: Request, { params }: { params: Promise<{ token: string }> }) =>
  new Response(null, { status: (await unsubscribe((await params).token)) ? 200 : 404 }));
export const GET = async (req: Request) => Response.redirect(new URL(req.url.replace(/\/post$/, "")), 302);
