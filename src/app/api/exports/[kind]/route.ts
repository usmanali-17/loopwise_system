import { requireApi } from "@/server/access";
import { AppError } from "@/server/errors";
import { route } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { branchPerformance, channelPerformance, localToday, parseRange, programPerformance, series, staffPerformance } from "@/server/services/analytics";
import { csv, exportCustomers } from "@/server/services/customers";
import { assertFeature } from "@/server/services/plans";

const table = (rows: Record<string, unknown>[], cols: [string, string][]) => csv([cols.map(([, label]) => label), ...rows.map((r) => cols.map(([k]) => r[k]))]);

export const GET = route(async (req: Request, { params }: { params: Promise<{ kind: string }> }) => {
  const { kind } = await params;
  const q = Object.fromEntries(new URL(req.url).searchParams) as Record<string, string | undefined>;
  const ctx = await requireApi(kind === "customers" ? "customers.export" : "analytics.export");
  await rateLimit(`export:${ctx.userId}`, 30, 3600);
  assertFeature(ctx.entitlements, "exports");
  const r = parseRange(q, ctx.business.timezone), s = { branchId: q.branch || null, programId: q.program || null };
  let body: string;
  switch (kind) {
    case "customers": body = await exportCustomers(ctx, { q: q.q, segment: q.segment, branchId: q.branch, programId: q.program, status: q.status, sort: q.sort }); break;
    case "daily": body = table((await series(ctx, r, s)).points, [["bucket", "Date"], ["customers", "New customers"], ["visits", "Visits"], ["first", "First visits"], ["returning", "Return visits"], ["earned", "Rewards earned"], ["redeemed", "Rewards redeemed"]]); break;
    case "programs": body = table(await programPerformance(ctx, r, s), [["name", "Program"], ["status", "Status"], ["members", "Members"], ["visits", "Visits"], ["earned", "Rewards earned"], ["redeemed", "Rewards redeemed"]]); break;
    case "branches": body = table(await branchPerformance(ctx, r, s), [["name", "Branch"], ["visits", "Visits"], ["visitors", "Customers who visited"], ["customers", "Customers enrolled here"], ["redeemed", "Rewards redeemed"]]); break;
    case "staff": body = table(await staffPerformance(ctx, r, s), [["name", "Team member"], ["visits", "Visits verified"], ["redeemed", "Rewards redeemed"], ["voided", "Visits voided"]]); break;
    case "campaigns": body = table(await channelPerformance(ctx, r), [["channel", "Channel"], ["messages", "Messages"], ["sent", "Sent"], ["delivered", "Confirmed delivered"], ["failed", "Failed"], ["clicked", "Clicked"], ["returned", "Visited within 7 days"]]); break;
    default: throw new AppError("Unknown export.", "not_found");
  }
  return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="loopwise-${kind}-${localToday(ctx.business.timezone)}.csv"`, "cache-control": "no-store" } });
});
