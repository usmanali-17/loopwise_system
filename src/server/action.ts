import "server-only";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { Permission } from "@/lib/domain";
import type { ActionResult } from "@/lib/action-result";
import { getSession, requireAdminApi, requireApi, type TenantCtx } from "./access";
import { AppError } from "./errors";
import { kickJobs } from "./jobs/kick";
import { reportError } from "./monitoring";
import { clientIp } from "./rate-limit";
import type { t } from "./db";

type User = typeof t.users.$inferSelect;

function fromZod(error: z.ZodError): ActionResult<never> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[issue.path.join(".")] ??= issue.message;
  return { ok: false, error: Object.keys(fields).some(Boolean) ? "Check the highlighted fields." : error.issues[0]!.message, fields };
}
async function guard<R>(fn: () => Promise<R>): Promise<ActionResult<R>> {
  try {
    const data = await fn();
    kickJobs();
    return { ok: true, data };
  } catch (error) {
    unstable_rethrow(error); // redirect() and notFound() are control flow, not failures
    if (error instanceof AppError) return { ok: false, error: error.message };
    if (error instanceof z.ZodError) return fromZod(error);
    reportError(error);
    return { ok: false, error: "Something went wrong on our side. Nothing was changed. Please try again." };
  }
}

/** Every merchant mutation goes through here: session, tenant, permission and input are all checked on the server. */
export const tenantAction = <S extends z.ZodType, R>(permission: Permission, schema: S, fn: (ctx: TenantCtx, input: z.output<S>) => Promise<R>) =>
  async (input: z.input<S>): Promise<ActionResult<R>> => guard(async () => {
    const ctx = await requireApi(permission);
    if (ctx.support) throw new AppError("Support sessions are read-only.", "forbidden");
    return fn(ctx, schema.parse(input));
  });
export const adminAction = <S extends z.ZodType, R>(schema: S, fn: (admin: User, input: z.output<S>) => Promise<R>) =>
  async (input: z.input<S>): Promise<ActionResult<R>> => guard(async () => fn(await requireAdminApi(), schema.parse(input)));
export const userAction = <S extends z.ZodType, R>(schema: S, fn: (user: User, input: z.output<S>) => Promise<R>) =>
  async (input: z.input<S>): Promise<ActionResult<R>> => guard(async () => {
    const session = await getSession();
    if (!session) throw new AppError("Please sign in again.", "forbidden");
    return fn(session.user, schema.parse(input));
  });
export const publicAction = <S extends z.ZodType, R>(schema: S, fn: (input: z.output<S>, ip: string) => Promise<R>) =>
  async (input: z.input<S>): Promise<ActionResult<R>> => guard(async () => fn(schema.parse(input), clientIp(await headers())));
