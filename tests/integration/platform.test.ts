import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SEGMENT_SETTINGS, SYSTEM_SEGMENTS, matchesRules, systemSegmentRules, type SegmentRules, type SystemSegment } from "@/lib/domain";
import { auth } from "@/server/auth";
import { db, t } from "@/server/db";
import { enqueueScheduled } from "@/server/jobs/handlers";
import { enqueue } from "@/server/jobs/queue";
import { processJobs } from "@/server/jobs/runner";
import { rateLimit } from "@/server/rate-limit";
import { addDays, headline, localToday, parseRange, programPerformance, branchPerformance, series, staffPerformance, visitFrequency, channelPerformance, overviewLists } from "@/server/services/analytics";
import { completeOnboarding, getChecklist, saveDraftStep } from "@/server/services/businesses";
import { eraseCustomer, listCustomers } from "@/server/services/customers";
import { enroll, getCard } from "@/server/services/enrollment";
import { getEntitlements } from "@/server/services/plans";
import { audienceWhere, compileRules, metricsColumn, segmentOverview } from "@/server/services/segments";
import { setUserDisabled } from "@/server/services/admin";
import * as admin from "@/server/services/admin";
import { addCustomer, backdate, makeBusiness, makeUser, stamp } from "../helpers";

beforeEach(async () => { await db().delete(t.backgroundJobs); });

describe("job queue", () => {
  const job = async (type: string) => (await db().select().from(t.backgroundJobs).where(eq(t.backgroundJobs.type, type)))[0]!;
  it("retries with a delay, then keeps the failed job visible instead of dropping it", async () => {
    await db().insert(t.backgroundJobs).values({ type: "wallet.sync", payload: { membershipId: "not-a-uuid" }, maxAttempts: 2 });
    await processJobs();
    let j = await job("wallet.sync");
    expect(j).toMatchObject({ status: "queued", attempts: 1 });
    expect(j.runAt.getTime()).toBeGreaterThan(Date.now());
    await db().update(t.backgroundJobs).set({ runAt: new Date() });
    await processJobs();
    j = await job("wallet.sync");
    expect(j).toMatchObject({ status: "dead", attempts: 2 });
    expect(j.lastError).toBeTruthy();
    await admin.retryJob(await makeUser(), j.id);
    expect(await job("wallet.sync")).toMatchObject({ status: "queued", attempts: 0 });
  });
  it("hands each job to exactly one worker", async () => {
    for (let i = 0; i < 30; i++) await enqueue(db(), "email.transactional", { to: `p${i}@example.com`, subject: "s", html: "h", text: "t" });
    const r = await Promise.all([processJobs(), processJobs(), processJobs()]);
    expect(r.reduce((n, x) => n + x.succeeded, 0)).toBe(30);
    const rows = await db().select().from(t.backgroundJobs);
    expect(rows.every((j) => j.attempts === 1 && j.status === "succeeded" && Object.keys(j.payload).length === 0)).toBe(true);
  });
  it("recovers work left behind by a worker that died", async () => {
    await db().insert(t.backgroundJobs).values({ type: "schedule.minute", payload: {}, status: "running", attempts: 1, lockedAt: new Date(Date.now() - 6 * 60_000) });
    expect((await processJobs()).succeeded).toBe(1);
  });
  it("vanishes with a rolled-back transaction, and collapses duplicates", async () => {
    await db().transaction(async (tx) => { await enqueue(tx, "schedule.minute", {}); throw new Error("rollback"); }).catch(() => {});
    expect(await db().select().from(t.backgroundJobs)).toHaveLength(0);
    for (let i = 0; i < 3; i++) await enqueue(db(), "schedule.minute", {}, { dedupeKey: "k" });
    expect(await db().select().from(t.backgroundJobs)).toHaveLength(1);
  });
  it("starts the daily run once per day", async () => {
    const at = new Date("2027-01-05T06:00:00Z");
    await enqueueScheduled(at); await enqueueScheduled(at); await enqueueScheduled(new Date("2027-01-05T09:00:00Z")); await enqueueScheduled(new Date("2027-01-06T01:00:00Z"));
    expect(await db().select().from(t.backgroundJobs).where(eq(t.backgroundJobs.type, "schedule.daily"))).toHaveLength(1);
    expect((await processJobs()).failed).toBe(0);
  });
});

describe("authentication", () => {
  const signUp = (email: string) => auth().api.signUpEmail({ body: { name: "Sara", email, password: "correct-horse-9", phone: "03001234567" } });
  const lastMail = async () => (await db().select().from(t.backgroundJobs).orderBy(sql`created_at desc`).limit(1))[0]!.payload as { to: string; text: string };
  const headers = (r: Response) => new Headers({ cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "), origin: "http://localhost:3000" });
  const signIn = (email: string, password: string) => auth().api.signInEmail({ body: { email, password }, asResponse: true });

  it("registers, verifies email, signs in and out", async () => {
    await signUp("a@example.com");
    const mail = await lastMail();
    expect(mail.to).toBe("a@example.com");
    await auth().api.verifyEmail({ query: { token: new URL(/https?:\S+/.exec(mail.text)![0]).searchParams.get("token")! } });
    const [u] = await db().select().from(t.users).where(eq(t.users.email, "a@example.com"));
    expect(u).toMatchObject({ emailVerified: true, phone: "03001234567", platformRole: "user" });
    expect((await signIn("a@example.com", "wrong-password")).status).toBe(401);
    const h = headers(await signIn("a@example.com", "correct-horse-9"));
    expect((await auth().api.getSession({ headers: h }))?.user.email).toBe("a@example.com");
    await auth().api.signOut({ headers: h });
    expect(await auth().api.getSession({ headers: h })).toBeNull();
  });
  it("cannot be used to become a platform administrator", async () => {
    await auth().api.signUpEmail({ body: { name: "Eve", email: "eve@example.com", password: "correct-horse-9", platformRole: "super_admin" } as never }).catch(() => {});
    const rows = await db().select().from(t.users).where(eq(t.users.platformRole, "super_admin"));
    expect(rows).toHaveLength(0);
  });
  it("resets a password once, and ends existing sessions", async () => {
    await signUp("b@example.com");
    const h = headers(await signIn("b@example.com", "correct-horse-9"));
    await auth().api.requestPasswordReset({ body: { email: "b@example.com", redirectTo: "/reset-password" } });
    const token = /reset-password\/([\w-]+)/.exec((await lastMail()).text)![1]!;
    await auth().api.resetPassword({ body: { newPassword: "another-horse-8", token } });
    await expect(auth().api.resetPassword({ body: { newPassword: "third-horse-77", token } })).rejects.toThrow();
    expect(await auth().api.getSession({ headers: h })).toBeNull();
    expect((await signIn("b@example.com", "correct-horse-9")).status).toBe(401);
    expect((await signIn("b@example.com", "another-horse-8")).status).toBe(200);
  });
  it("rejects expired sessions, short passwords and disabled accounts", async () => {
    await signUp("c@example.com");
    await expect(auth().api.signUpEmail({ body: { name: "x", email: "d@example.com", password: "short" } })).rejects.toThrow();
    const h = headers(await signIn("c@example.com", "correct-horse-9"));
    await db().update(t.sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await auth().api.getSession({ headers: h })).toBeNull();
    const [u] = await db().select().from(t.users).where(eq(t.users.email, "c@example.com"));
    await setUserDisabled(await makeUser(), u!.id, true);
    expect((await signIn("c@example.com", "correct-horse-9")).status).toBe(403);
  });
});

describe("onboarding", () => {
  it("creates the tenant, branch, owner, trial and live program in one step, once", async () => {
    const user = await makeUser();
    await expect(saveDraftStep(user.id, 1, { businessName: "" })).rejects.toThrow();
    await saveDraftStep(user.id, 1, { businessName: "Chai Corner", category: "cafe", phone: "0300 1234567", description: "", website: "chai.example" });
    await saveDraftStep(user.id, 2, { country: "PK", city: "Lahore", address: "MM Alam Road", branchName: "Gulberg" });
    await saveDraftStep(user.id, 3, { programName: "Chai card", rewardType: "free_item", stampsRequired: "6", rewardTitle: "Free chai", rewardDescription: "", terms: "" });
    await expect(completeOnboarding(user)).rejects.toThrow();
    await expect(saveDraftStep(user.id, 4, { cardTitle: "Chai", cardDescription: "", background: "#112233", foreground: "#ffffff", accent: "#ffcc00", icon: "coffee", logoKey: "logos/someone-else/x.png" })).rejects.toThrow(/logo/);
    await saveDraftStep(user.id, 4, { cardTitle: "Chai", cardDescription: "", background: "#112233", foreground: "#ffffff", accent: "#ffcc00", icon: "coffee", logoKey: "" });
    const ids = await Promise.all([completeOnboarding(user), completeOnboarding(user)]);
    expect(ids[0]).toBe(ids[1]);
    const [b] = await db().select().from(t.businesses).where(eq(t.businesses.id, ids[0]!));
    expect(b).toMatchObject({ name: "Chai Corner", contactPhone: "+923001234567", website: "https://chai.example", currency: "PKR", timezone: "Asia/Karachi" });
    expect(await db().select().from(t.branches).where(eq(t.branches.businessId, b!.id))).toHaveLength(1);
    expect(await db().select().from(t.loyaltyPrograms).where(eq(t.loyaltyPrograms.businessId, b!.id))).toMatchObject([{ status: "active", stampsRequired: 6 }]);
    expect((await getEntitlements(b!.id)).status).toBe("trialing");
    await db().update(t.subscriptions).set({ trialEndsAt: new Date(Date.now() - 1000) }).where(eq(t.subscriptions.businessId, b!.id));
    expect(await getEntitlements(b!.id)).toMatchObject({ status: "trial_ended", canGrow: false });
  });
});

describe("enrollment", () => {
  const consents = { email: true, sms: false, whatsapp: false, wallet: true };
  it("creates one profile, stores each consent choice, and gives access to the card", async () => {
    const { program, branch } = await makeBusiness();
    const r = await enroll({ code: program.enrollCode.toLowerCase(), branchId: branch.id, name: "Hina", phone: "0301 5556666", email: "hina@example.com", birthday: null, consents });
    if (r.kind !== "created") throw new Error("expected a new card");
    const card = (await getCard(r.cardToken))!;
    expect(card.customer).toMatchObject({ phone: "+923015556666", homeBranchId: branch.id });
    const rows = await db().select().from(t.customerConsents).where(eq(t.customerConsents.customerId, card.customer.id));
    expect(Object.fromEntries(rows.map((c) => [c.channel, c.granted]))).toEqual({ privacy: true, email: true, sms: false, whatsapp: false, wallet: true });
    expect(await getCard("x".repeat(32))).toBeNull();
  });
  it("never shows an existing card to someone who merely types the phone number", async () => {
    const { program, ctx } = await makeBusiness();
    const input = { code: program.enrollCode, branchId: null, name: "Hina", phone: "03015556667", email: "hina2@example.com", birthday: null, consents };
    await enroll(input);
    const again = await enroll({ ...input, name: "Somebody Else", email: "attacker@example.com" });
    expect(again).toEqual({ kind: "existing", sentTo: "h••••@example.com" });
    const jobs = await db().select().from(t.backgroundJobs).where(eq(t.backgroundJobs.type, "email.transactional"));
    expect(jobs.map((j) => (j.payload as { to: string }).to)).toEqual(["hina2@example.com", "hina2@example.com"]);
    expect((await listCustomers(ctx, {})).total).toBe(1);
  });
  it("makes one customer from a double-tapped form", async () => {
    const { program, ctx } = await makeBusiness();
    const input = { code: program.enrollCode, branchId: null, name: "Dbl", phone: "03017778888", email: null, birthday: null, consents };
    const r = await Promise.all(Array.from({ length: 5 }, () => enroll(input)));
    expect(r.filter((x) => x.kind === "created")).toHaveLength(1);
    expect((await listCustomers(ctx, {})).total).toBe(1);
  });
  it("ignores a branch from another business and closes with the program", async () => {
    const { program } = await makeBusiness(), other = await makeBusiness();
    const r = await enroll({ code: program.enrollCode, branchId: other.branch.id, name: "X", phone: "03019990000", email: null, birthday: null, consents });
    expect((await getCard((r as { cardToken: string }).cardToken))!.customer.homeBranchId).toBeNull();
    await db().update(t.loyaltyPrograms).set({ status: "paused" }).where(eq(t.loyaltyPrograms.id, program.id));
    await expect(enroll({ code: program.enrollCode, branchId: null, name: "X", phone: "03019990001", email: null, birthday: null, consents })).rejects.toThrow(/not accepting/);
  });
  it("erases personal details but keeps anonymous totals", async () => {
    const { program, ctx, branch } = await makeBusiness();
    const { customer, membership } = await addCustomer(ctx, program.id, { name: "Erase Me" });
    await stamp(ctx, membership.memberCode, branch.id);
    await eraseCustomer(ctx, customer.id);
    const [c] = await db().select().from(t.customers).where(eq(t.customers.id, customer.id));
    expect(c).toMatchObject({ name: "Deleted customer", phone: null, email: null });
    expect(await getCard(membership.cardToken)).toBeNull();
    expect((await headline(ctx, parseRange({}, "Asia/Karachi"))).visits).toBe(1);
  });
});

describe("segments", () => {
  it("gives the same answer in SQL as the shared rule evaluator, for every segment and operator", async () => {
    const { ctx, program, branch } = await makeBusiness();
    const plan: [number, number, number][] = [[1, 0, 0], [30, 1, 25], [50, 4, 40], [200, 9, 10], [300, 21, 5], [100, 3, 90], [70, 0, 0], [20, 2, 1]]; // enrolled days ago, visits, last visit days ago
    for (const [enrolledDaysAgo, visits, last] of plan) {
      const c = await addCustomer(ctx, program.id, { enrolledDaysAgo, birthday: "1996-02-29" });
      for (let i = 0; i < visits; i++) await db().insert(t.visits).values({ businessId: ctx.businessId, branchId: branch.id, programId: program.id, membershipId: c.membership.id, customerId: c.customer.id, idempotencyKey: `${c.customer.id}${i}` });
      if (visits) { await db().execute(sql`update customers set visit_count = ${visits}, first_visit_at = now(), last_visit_at = now() where id = ${c.customer.id}`); await backdate(c.customer.id, last); }
    }
    const rows = await db().select({ id: t.customers.id, m: metricsColumn }).from(t.customers).where(eq(t.customers.businessId, ctx.businessId));
    const all: SegmentRules[] = [...(Object.keys(SYSTEM_SEGMENTS) as SystemSegment[]).map((k) => systemSegmentRules(k, DEFAULT_SEGMENT_SETTINGS)),
      { match: "any", conditions: [{ field: "visits_30", op: "eq", value: 2 }, { field: "days_to_birthday", op: "lte", value: 400 }] }, { match: "all", conditions: [{ field: "visits_90", op: "gte", value: 3 }, { field: "rewards_available", op: "eq", value: 0 }] }];
    for (const rules of all) {
      const viaSql = await db().select({ id: t.customers.id }).from(t.customers).where(sql`${t.customers.businessId} = ${ctx.businessId} and ${compileRules(rules)}`);
      expect(viaSql.map((r) => r.id).sort()).toEqual(rows.filter((r) => matchesRules(rules, r.m)).map((r) => r.id).sort());
    }
    const o = await segmentOverview(ctx);
    const n = Object.fromEntries(o.segments.map((s) => [s.key, s.count]));
    expect(o.total).toBe(8);
    expect(n).toEqual({ new: 1, active: 3, loyal: 2, vip: 1, at_risk: 1, inactive: 2, one_time: 2 });
    const viaAudience = await db().select({ id: t.customers.id }).from(t.customers).where(await audienceWhere(ctx.business, { segmentKey: "loyal", branchId: branch.id, programId: program.id }));
    expect(viaAudience).toHaveLength(2);
  });
});

describe("analytics", () => {
  it("adds up from real visits, in the business's own time zone", async () => {
    const { ctx, program, branch } = await makeBusiness({ program: { stampsRequired: 2 } });
    const a = await addCustomer(ctx, program.id, { enrolledDaysAgo: 40, branchId: branch.id }), b = await addCustomer(ctx, program.id, { branchId: branch.id });
    await stamp(ctx, a.membership.memberCode, branch.id); await backdate(a.customer.id, 35);
    await stamp(ctx, a.membership.memberCode, branch.id); await stamp(ctx, b.membership.memberCode, branch.id);
    const r = parseRange({ range: "30d" }, "Asia/Karachi");
    const h = await headline(ctx, r);
    expect(h).toMatchObject({ totalCustomers: 2, newCustomers: 1, visits: 2, visitors: 2, returning: 1, firstTimers: 1, prevVisits: 1, repeatRate: 0.5, retention: 1, averageVisits: 1, stamps: 2, rewardsEarned: 1, rewardsRedeemed: 0, redemptionRate: 0 });
    const s = await series(ctx, r);
    expect(s.points).toHaveLength(30);
    expect(s.points.at(-1)).toMatchObject({ bucket: localToday("Asia/Karachi"), visits: 2, first: 1, returning: 1, total: 2, earned: 1 });
    expect(await programPerformance(ctx, r)).toMatchObject([{ members: 2, visits: 2, earned: 1 }]);
    expect(await branchPerformance(ctx, r)).toMatchObject([{ visits: 2, visitors: 2, customers: 2 }]);
    expect(await staffPerformance(ctx, r)).toMatchObject([{ visits: 2, voided: 0 }]);
    expect((await visitFrequency(ctx, r))[0]).toEqual({ label: "1 visit", customers: 2 });
    expect(await channelPerformance(ctx, r)).toEqual([]);
    expect((await overviewLists(ctx)).top).toHaveLength(2);
    expect((await series(ctx, parseRange({ range: "custom", from: addDays(r.to, -200), to: r.to }, "Asia/Karachi"))).unit).toBe("week");
  });
  it("reports nothing, rather than zero percent, when there is nothing to measure", async () => {
    const { ctx } = await makeBusiness();
    expect(await headline(ctx, parseRange({}, "Asia/Karachi"))).toMatchObject({ visits: 0, repeatRate: null, retention: null, averageVisits: null, redemptionRate: null });
    expect((await getChecklist(ctx)).find((c) => c.label.includes("Enroll"))!.done).toBe(false);
  });
});

describe("administration and limits", () => {
  it("answers every platform query, and records changes", async () => {
    const { business } = await makeBusiness(), who = await makeUser();
    await admin.setBusinessStatus(who, business.id, "suspended", "Unpaid");
    await admin.updateSubscription(who, business.id, admin.subscriptionInput.parse({ planKey: "launch", status: "active", branches: "4" }));
    expect((await getEntitlements(business.id)).limits.branches).toBe(4);
    const d = (await admin.getBusiness(business.id))!;
    expect(d.business.status).toBe("suspended");
    expect(d.logs.map((l) => l.action)).toEqual(expect.arrayContaining(["business.suspended", "subscription.updated"]));
    await admin.platformOverview(); await admin.listBusinesses({ q: "caf", plan: "launch" }); await admin.listUsers({ q: "olivia" }); await admin.listJobs({}); await admin.listAudit({ q: "business" }); await admin.failedCampaigns(); await admin.walletHealth();
    await admin.startSupport(who, business.id, "Ticket 1"); await admin.endSupport(who);
  });
  it("blocks after too many attempts", async () => {
    for (let i = 0; i < 3; i++) await rateLimit("k", 3, 60);
    await expect(rateLimit("k", 3, 60)).rejects.toThrow(/Too many/);
  });
});
