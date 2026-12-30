import { and, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { assertBranch, assertCan, type TenantCtx } from "../tenant";
import { db, t } from "../db";
import { customerInScope } from "./loyalty";
import { compileRules } from "./segments";
import { systemSegmentRules } from "@/lib/domain";

export type Range = { key: string; from: string; to: string; days: number }; // inclusive local dates
const DAY = 86_400_000;
export const RANGE_LABELS = { today: "Today", "7d": "Last 7 days", "30d": "Last 30 days", "90d": "Last 90 days", custom: "Custom" } as const;
export const localToday = (tz: string, now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export function parseRange(q: { range?: string; from?: string; to?: string }, tz: string, fallback = "30d"): Range {
  const today = localToday(tz);
  if (q.range === "custom" && isDate(q.from) && isDate(q.to)) {
    let [from, to] = q.from <= q.to ? [q.from, q.to] : [q.to, q.from];
    if (to > today) to = today;
    if (from > to) from = to;
    if (from < addDays(to, -730)) from = addDays(to, -730);
    return { key: "custom", from, to, days: Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1 };
  }
  const key = q.range && q.range in RANGE_LABELS && q.range !== "custom" ? q.range : fallback;
  const days = { today: 1, "7d": 7, "30d": 30, "90d": 90 }[key] ?? 30;
  return { key, from: addDays(today, 1 - days), to: today, days };
}

export type Scope = { branchId?: string | null; programId?: string | null };
/** Turns a range and scope into SQL. Days begin and end at midnight in the business's own time zone. */
function frame(ctx: TenantCtx, r: Range, s: Scope) {
  if (s.branchId) assertBranch(ctx, s.branchId);
  const tz = ctx.business.timezone;
  const at = (d: string) => sql`(${d}::date::timestamp at time zone ${tz})`;
  const start = at(r.from), end = at(addDays(r.to, 1)), prevStart = at(addDays(r.from, -r.days));
  const branches = s.branchId ? [s.branchId] : ctx.branchIds;
  const branch = (col: SQL) => (branches ? (branches.length ? sql`and ${col} in ${branches}` : sql`and false`) : sql``);
  const program = (col: SQL) => (s.programId ? sql`and ${col} = ${s.programId}` : sql``);
  const v = sql`v.business_id = ${ctx.businessId} and v.status = 'verified' ${branch(sql`v.branch_id`)} ${program(sql`v.program_id`)}`;
  const m = sql`m.business_id = ${ctx.businessId} ${branches ? (branches.length ? sql`and (m.branch_id in ${branches} or exists (select 1 from visits mv where mv.membership_id = m.id and mv.branch_id in ${branches}))` : sql`and false`) : sql``} ${program(sql`m.program_id`)}`;
  return { tz, start, end, prevStart, v, m };
}
const one = async <T extends Record<string, unknown>>(q: SQL) => (await db().execute<T>(q)).rows[0]!;
const many = async <T extends Record<string, unknown>>(q: SQL) => (await db().execute<T>(q)).rows;
const ratio = (a: number, b: number) => (b ? a / b : null);

export async function headline(ctx: TenantCtx, r: Range, s: Scope = {}) {
  const f = frame(ctx, r, s);
  const { activeDays, inactiveDays } = ctx.business.segmentSettings;
  const [visits, people, loyalty] = await Promise.all([
    one<{ visits: number; visitors: number; returning: number; prev_visitors: number; retained: number; prev_visits: number }>(sql`
      with cur as (select v.customer_id, count(*) n from visits v where ${f.v} and v.occurred_at >= ${f.start} and v.occurred_at < ${f.end} group by 1),
      prev as (select v.customer_id, count(*) n from visits v where ${f.v} and v.occurred_at >= ${f.prevStart} and v.occurred_at < ${f.start} group by 1)
      select coalesce((select sum(n) from cur), 0)::int visits, (select count(*) from cur)::int visitors,
        (select count(*) from cur where cur.n > 1 or exists (select 1 from visits v where v.business_id = ${ctx.businessId} and v.customer_id = cur.customer_id and v.status = 'verified' and v.occurred_at < ${f.start}))::int "returning",
        (select count(*) from prev)::int prev_visitors, (select count(*) from prev join cur using (customer_id))::int retained, coalesce((select sum(n) from prev), 0)::int prev_visits`),
    one<{ total: number; new: number; prev_new: number; active: number; inactive: number }>(sql`
      select count(*)::int total, count(*) filter (where c.created_at >= ${f.start} and c.created_at < ${f.end})::int new, count(*) filter (where c.created_at >= ${f.prevStart} and c.created_at < ${f.start})::int prev_new,
        count(*) filter (where c.last_visit_at > now() - make_interval(days => ${activeDays}))::int active, count(*) filter (where coalesce(c.last_visit_at, c.created_at) < now() - make_interval(days => ${inactiveDays}))::int inactive
      from customers c where c.business_id = ${ctx.businessId} and c.deleted_at is null and exists (select 1 from loyalty_memberships m where m.customer_id = c.id and ${f.m})`),
    one<{ stamps: number; earned: number; redeemed: number; earned_all: number; redeemed_all: number }>(sql`
      select (select coalesce(sum(s.delta), 0) from stamp_transactions s join visits v on v.id = s.visit_id where s.type = 'earn' and ${f.v} and v.occurred_at >= ${f.start} and v.occurred_at < ${f.end})::int stamps,
        (select count(*) from rewards r join loyalty_memberships m on m.id = r.membership_id where ${f.m} and r.status <> 'cancelled' and r.earned_at >= ${f.start} and r.earned_at < ${f.end})::int earned,
        (select count(*) from reward_redemptions x join rewards r on r.id = x.reward_id join loyalty_memberships m on m.id = r.membership_id where ${f.m} and x.redeemed_at >= ${f.start} and x.redeemed_at < ${f.end})::int redeemed,
        (select count(*) from rewards r join loyalty_memberships m on m.id = r.membership_id where ${f.m} and r.status <> 'cancelled' and r.earned_at < ${f.end})::int earned_all,
        (select count(*) from rewards r join loyalty_memberships m on m.id = r.membership_id where ${f.m} and r.status = 'redeemed' and r.earned_at < ${f.end})::int redeemed_all`),
  ]);
  return {
    totalCustomers: people.total, newCustomers: people.new, prevNewCustomers: people.prev_new, activeMembers: people.active, inactiveCustomers: people.inactive,
    visits: visits.visits, prevVisits: visits.prev_visits, visitors: visits.visitors, returning: visits.returning, firstTimers: visits.visitors - visits.returning,
    repeatRate: ratio(visits.returning, visits.visitors), retention: ratio(visits.retained, visits.prev_visitors), averageVisits: ratio(visits.visits, visits.visitors),
    stamps: loyalty.stamps, rewardsEarned: loyalty.earned, rewardsRedeemed: loyalty.redeemed, redemptionRate: ratio(loyalty.redeemed_all, loyalty.earned_all),
  };
}

export type Point = { bucket: string; customers: number; total: number; visits: number; first: number; returning: number; earned: number; redeemed: number };
/** Every day (or week, past 92 days) appears, including those with nothing in them. */
export async function series(ctx: TenantCtx, r: Range, s: Scope = {}): Promise<{ unit: "day" | "week"; points: Point[] }> {
  const f = frame(ctx, r, s);
  const unit = r.days > 92 ? "week" : "day";
  const u = sql.raw(`'${unit}'`);
  const b = (col: SQL) => sql`date_trunc(${u}, ${col} at time zone ${f.tz})::date`;
  const points = await many<Point>(sql`
    with buckets as (select generate_series(date_trunc(${u}, ${r.from}::date), ${r.to}::date, ${sql.raw(`interval '1 ${unit}'`)})::date d),
    vis as (select ${b(sql`v.occurred_at`)} d, count(*) n, count(*) filter (where v.occurred_at = c.first_visit_at) first from visits v join customers c on c.id = v.customer_id where ${f.v} and v.occurred_at >= ${f.start} and v.occurred_at < ${f.end} group by 1),
    members as (select distinct c.id, c.created_at from customers c join loyalty_memberships m on m.customer_id = c.id where c.deleted_at is null and ${f.m}),
    cus as (select ${b(sql`created_at`)} d, count(*) n from members where created_at >= ${f.start} and created_at < ${f.end} group by 1),
    ear as (select ${b(sql`r.earned_at`)} d, count(*) n from rewards r join loyalty_memberships m on m.id = r.membership_id where ${f.m} and r.status <> 'cancelled' and r.earned_at >= ${f.start} and r.earned_at < ${f.end} group by 1),
    red as (select ${b(sql`x.redeemed_at`)} d, count(*) n from reward_redemptions x join rewards r on r.id = x.reward_id join loyalty_memberships m on m.id = r.membership_id where ${f.m} and x.redeemed_at >= ${f.start} and x.redeemed_at < ${f.end} group by 1)
    select to_char(k.d, 'YYYY-MM-DD') bucket, coalesce(cus.n, 0)::int customers, ((select count(*) from members where created_at < ${f.start}) + sum(coalesce(cus.n, 0)) over (order by k.d))::int total,
      coalesce(vis.n, 0)::int visits, coalesce(vis.first, 0)::int "first", (coalesce(vis.n, 0) - coalesce(vis.first, 0))::int "returning", coalesce(ear.n, 0)::int earned, coalesce(red.n, 0)::int redeemed
    from buckets k left join vis on vis.d = k.d left join cus on cus.d = k.d left join ear on ear.d = k.d left join red on red.d = k.d order by k.d`);
  return { unit, points };
}
export async function programPerformance(ctx: TenantCtx, r: Range, s: Scope = {}) {
  const f = frame(ctx, r, s);
  return many<{ id: string; name: string; status: string; members: number; visits: number; earned: number; redeemed: number; stamped: number }>(sql`
    select p.id, p.name, p.status, (select count(*) from loyalty_memberships m where m.program_id = p.id and ${f.m})::int members,
      (select count(distinct m.id) from loyalty_memberships m where m.program_id = p.id and ${f.m} and m.lifetime_stamps > 0)::int stamped,
      (select count(*) from visits v where v.program_id = p.id and ${f.v} and v.occurred_at >= ${f.start} and v.occurred_at < ${f.end})::int visits,
      (select count(*) from rewards r join loyalty_memberships m on m.id = r.membership_id where r.program_id = p.id and ${f.m} and r.status <> 'cancelled' and r.earned_at >= ${f.start} and r.earned_at < ${f.end})::int earned,
      (select count(*) from reward_redemptions x join rewards r on r.id = x.reward_id join loyalty_memberships m on m.id = r.membership_id where r.program_id = p.id and ${f.m} and x.redeemed_at >= ${f.start} and x.redeemed_at < ${f.end})::int redeemed
    from loyalty_programs p where p.business_id = ${ctx.businessId} and p.status <> 'draft' ${s.programId ? sql`and p.id = ${s.programId}` : sql``} order by visits desc, p.created_at`);
}
export async function branchPerformance(ctx: TenantCtx, r: Range, s: Scope = {}) {
  const f = frame(ctx, r, s);
  const ids = s.branchId ? [s.branchId] : ctx.branchIds;
  return many<{ id: string; name: string; visits: number; visitors: number; customers: number; redeemed: number }>(sql`
    select b.id, b.name, (select count(*) from visits v where v.branch_id = b.id and ${f.v} and v.occurred_at >= ${f.start} and v.occurred_at < ${f.end})::int visits,
      (select count(distinct v.customer_id) from visits v where v.branch_id = b.id and ${f.v} and v.occurred_at >= ${f.start} and v.occurred_at < ${f.end})::int visitors,
      (select count(*) from customers c where c.home_branch_id = b.id and c.deleted_at is null)::int customers,
      (select count(*) from reward_redemptions x where x.branch_id = b.id and x.redeemed_at >= ${f.start} and x.redeemed_at < ${f.end})::int redeemed
    from branches b where b.business_id = ${ctx.businessId} ${ids ? (ids.length ? sql`and b.id in ${ids}` : sql`and false`) : sql``} order by visits desc, b.created_at`);
}
export async function staffPerformance(ctx: TenantCtx, r: Range, s: Scope = {}) {
  const f = frame(ctx, r, s);
  return many<{ id: string; name: string; visits: number; redeemed: number; voided: number }>(sql`
    select u.id, u.name, (select count(*) from visits v where v.staff_user_id = u.id and ${f.v} and v.occurred_at >= ${f.start} and v.occurred_at < ${f.end})::int visits,
      (select count(*) from reward_redemptions x where x.staff_user_id = u.id and x.business_id = ${ctx.businessId} and x.redeemed_at >= ${f.start} and x.redeemed_at < ${f.end})::int redeemed,
      (select count(*) from visits v where v.staff_user_id = u.id and v.business_id = ${ctx.businessId} and v.status = 'voided' and v.occurred_at >= ${f.start} and v.occurred_at < ${f.end})::int voided
    from business_members bm join users u on u.id = bm.user_id where bm.business_id = ${ctx.businessId}
      ${ctx.branchIds ? (ctx.branchIds.length ? sql`and exists (select 1 from member_branches mb where mb.member_id = bm.id and mb.branch_id in ${ctx.branchIds})` : sql`and false`) : sql``} order by visits desc, u.name`);
}
export async function visitFrequency(ctx: TenantCtx, r: Range, s: Scope = {}) {
  const f = frame(ctx, r, s);
  return many<{ label: string; customers: number }>(sql`
    with n as (select count(*) n from visits v where ${f.v} and v.occurred_at >= ${f.start} and v.occurred_at < ${f.end} group by v.customer_id)
    select k.label, (select count(*) from n where n.n between k.lo and k.hi)::int customers from (values ('1 visit', 1, 1), ('2 visits', 2, 2), ('3 to 4', 3, 4), ('5 to 9', 5, 9), ('10 or more', 10, 1000000)) k(label, lo, hi) order by k.lo`);
}
export async function channelPerformance(ctx: TenantCtx, r: Range) {
  const f = frame(ctx, r, {});
  return many<{ channel: string; messages: number; sent: number; delivered: number; failed: number; clicked: number; returned: number }>(sql`
    select m.channel, count(*)::int messages, count(m.sent_at)::int sent, count(m.delivered_at)::int delivered, count(*) filter (where m.status = 'failed')::int failed, count(m.clicked_at)::int clicked,
      count(*) filter (where m.sent_at is not null and exists (select 1 from visits v where v.business_id = m.business_id and v.customer_id = m.customer_id and v.status = 'verified' and v.occurred_at > m.sent_at and v.occurred_at < m.sent_at + interval '7 days'))::int returned
    from campaign_messages m where m.business_id = ${ctx.businessId} and m.status <> 'suppressed' and m.created_at >= ${f.start} and m.created_at < ${f.end} group by 1 order by 2 desc`);
}
export async function overviewLists(ctx: TenantCtx) {
  assertCan(ctx, "overview.view");
  const live = and(eq(t.customers.businessId, ctx.businessId), isNull(t.customers.deletedAt), eq(t.customers.status, "active"), customerInScope(ctx));
  const cols = { id: t.customers.id, name: t.customers.name, visitCount: t.customers.visitCount, lastVisitAt: t.customers.lastVisitAt };
  const set = ctx.business.segmentSettings;
  const [top, quiet, activity] = await Promise.all([
    db().select(cols).from(t.customers).where(and(live, sql`${t.customers.visitCount} > 0`)).orderBy(desc(t.customers.visitCount), desc(t.customers.lastVisitAt)).limit(5),
    db().select(cols).from(t.customers).where(and(live, sql`${t.customers.visitCount} > 0`, or(compileRules(systemSegmentRules("at_risk", set)), compileRules(systemSegmentRules("inactive", set))))).orderBy(desc(t.customers.visitCount)).limit(5),
    db().select({ id: t.auditLogs.id, action: t.auditLogs.action, createdAt: t.auditLogs.createdAt, metadata: t.auditLogs.metadata, actor: t.users.name, branch: t.branches.name, customerId: t.customers.id, customer: t.customers.name }).from(t.auditLogs)
      .leftJoin(t.users, eq(t.users.id, t.auditLogs.actorUserId)).leftJoin(t.branches, eq(t.branches.id, t.auditLogs.branchId)).leftJoin(t.customers, and(eq(t.auditLogs.entityType, "customer"), sql`${t.customers.id}::text = ${t.auditLogs.entityId}`))
      .where(and(eq(t.auditLogs.businessId, ctx.businessId), inArray(t.auditLogs.action, ["visit.verified", "reward.redeemed", "customer.enrolled"]), ctx.branchIds ? (ctx.branchIds.length ? inArray(t.auditLogs.branchId, ctx.branchIds) : sql`false`) : undefined)).orderBy(desc(t.auditLogs.createdAt)).limit(8),
  ]);
  return { top, quiet, activity };
}
