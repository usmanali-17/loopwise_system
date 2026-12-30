import "server-only";
import { AppError } from "./errors";
import { reportError } from "./monitoring";

const STATUS = { invalid: 400, forbidden: 403, not_found: 404, conflict: 409, limit: 402, rate_limited: 429, unavailable: 503 } as const;
/** Wraps a route handler: known errors become clean responses, unknown ones are reported and hidden. */
export const route = <C>(fn: (req: Request, ctx: C) => Promise<Response>) => async (req: Request, ctx: C) => {
  try { return await fn(req, ctx); } catch (e) {
    if (e instanceof AppError) return Response.json({ error: e.message }, { status: STATUS[e.code] });
    reportError(e);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
};
export const png = (body: Buffer, cache: string) => new Response(new Uint8Array(body), { headers: { "content-type": "image/png", "cache-control": cache } });
