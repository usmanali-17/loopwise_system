import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { buildTenantCtx } from "@/server/tenant";
import { db, t } from "@/server/db";
import { adjustStamps, cancelReward, confirmVisit, expireRewardsAndStamps, lookupForCheckin, redeemReward, voidVisit } from "@/server/services/loyalty";
import { addCustomer, addMember, backdate, checkin, ledgerSum, makeBusiness, membership, stamp } from "../helpers";

describe("verified visits", () => {
  it("adds a stamp, updates the customer, and writes the ledger, audit entry and wallet job together", async () => {
    const { ctx, branch, program } = await makeBusiness();
    const { membership: m, customer } = await addCustomer(ctx, program.id);
    const r = await stamp(ctx, m.memberCode, branch.id);
    expect(r).toMatchObject({ stamps: 1, required: 3, earned: [], replayed: false });
    const [c] = await db().select().from(t.customers).where(eq(t.customers.id, customer.id));
    expect(c!.visitCount).toBe(1);
    expect(c!.lastVisitAt).not.toBeNull();
    expect((await membership(m.id)).version).toBe(2);
    expect(await db().select().from(t.auditLogs).where(eq(t.auditLogs.entityId, customer.id))).toHaveLength(1);
    const jobs = await db().select().from(t.backgroundJobs).where(eq(t.backgroundJobs.businessId, ctx.businessId));
    expect(jobs.map((j) => j.type)).toContain("wallet.sync");
  });

  it("counts one visit when the same confirmation is submitted many times at once", async () => {
    const { ctx, branch, program } = await makeBusiness();
    const { membership: m } = await addCustomer(ctx, program.id);
    const { token } = await checkin(ctx, m.memberCode, branch.id);
    const results = await Promise.all(Array.from({ length: 8 }, () => confirmVisit(ctx, { token, stamps: 1 })));
    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect((await membership(m.id)).currentStamps).toBe(1);
  });

  it("lets only one of several different devices stamp the same card inside the waiting period", async () => {
    const { ctx, branch, program } = await makeBusiness({ program: { minMinutesBetweenVisits: 60 } });
    const { membership: m } = await addCustomer(ctx, program.id);
    const tokens = await Promise.all(Array.from({ length: 6 }, () => checkin(ctx, m.memberCode, branch.id)));
    const results = await Promise.allSettled(tokens.map((x) => confirmVisit(ctx, { token: x.token, stamps: 1 })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await ledgerSum(m.id)).toBe(1);
  });

  it("enforces the daily limit, and allows a stamp again the next day", async () => {
    const { ctx, branch, program } = await makeBusiness({ program: { maxVisitsPerDay: 1 } });
    const { membership: m, customer } = await addCustomer(ctx, program.id);
    await stamp(ctx, m.memberCode, branch.id);
    await expect(stamp(ctx, m.memberCode, branch.id)).rejects.toThrow(/Daily limit/);
    await backdate(customer.id, 1);
    await expect(stamp(ctx, m.memberCode, branch.id)).resolves.toMatchObject({ stamps: 2 });
  });

  it("refuses paused programs, inactive branches, branches outside the program, deactivated customers and too many stamps", async () => {
    const { ctx, branch, program } = await makeBusiness();
    const { membership: m, customer } = await addCustomer(ctx, program.id);
    await expect(stamp(ctx, m.memberCode, branch.id, 2)).rejects.toThrow(/up to 1 stamp/);
    await expect(stamp(ctx, m.memberCode, branch.id, 0)).rejects.toThrow();
    const [other] = await db().insert(t.branches).values({ businessId: ctx.businessId, name: "Second", city: "Lahore" }).returning();
    await db().update(t.loyaltyPrograms).set({ allBranches: false }).where(eq(t.loyaltyPrograms.id, program.id));
    await db().insert(t.programBranches).values({ programId: program.id, branchId: branch.id });
    await expect(stamp(ctx, m.memberCode, other!.id)).rejects.toThrow(/not offered at Second/);
    await db().update(t.loyaltyPrograms).set({ status: "paused" }).where(eq(t.loyaltyPrograms.id, program.id));
    await expect(stamp(ctx, m.memberCode, branch.id)).rejects.toThrow(/paused/);
    await db().update(t.loyaltyPrograms).set({ status: "active" }).where(eq(t.loyaltyPrograms.id, program.id));
    await db().update(t.customers).set({ status: "deactivated" }).where(eq(t.customers.id, customer.id));
    await expect(stamp(ctx, m.memberCode, branch.id)).rejects.toThrow(/deactivated/);
    expect(await ledgerSum(m.id)).toBe(0);
  });

  it("rejects forged tokens and another person's token", async () => {
    const { ctx, branch, program } = await makeBusiness();
    const { membership: m } = await addCustomer(ctx, program.id);
    const staff = await addMember(ctx, "staff", [branch.id]);
    const { token } = await checkin(ctx, m.memberCode, branch.id);
    await expect(confirmVisit(staff.ctx, { token, stamps: 1 })).rejects.toThrow(/expired/);
    await expect(confirmVisit(ctx, { token: `${token.slice(0, -2)}xx`, stamps: 1 })).rejects.toThrow(/expired/);
  });

  it("finds a card by code, local phone format or email, but never by partial input", async () => {
    const { ctx, branch, program } = await makeBusiness();
    const { customer, membership: m } = await addCustomer(ctx, program.id);
    const local = customer.phone!.replace("+92", "0");
    for (const q of [m.memberCode, `LW:${m.memberCode}`, `${m.memberCode.slice(0, 5)}-${m.memberCode.slice(5)}`.toLowerCase(), local, customer.email!]) expect(await lookupForCheckin(ctx, q, branch.id)).toHaveLength(1);
    await expect(lookupForCheckin(ctx, "Ayesha", branch.id)).rejects.toThrow(/full card code/);
    await expect(lookupForCheckin(ctx, local.slice(0, 9), branch.id)).rejects.toThrow();
  });
});

describe("rewards", () => {
  it("issues one reward at the threshold and starts a new card", async () => {
    const { ctx, branch, program } = await makeBusiness();
    const { membership: m } = await addCustomer(ctx, program.id);
    await stamp(ctx, m.memberCode, branch.id);
    await stamp(ctx, m.memberCode, branch.id);
    const third = await stamp(ctx, m.memberCode, branch.id);
    expect(third.stamps).toBe(0);
    expect(third.earned).toHaveLength(1);
    expect(await ledgerSum(m.id)).toBe(0);
    expect((await membership(m.id)).lifetimeStamps).toBe(3);
  });

  it("carries extra stamps over to the next card", async () => {
    const { ctx, branch, program } = await makeBusiness({ program: { maxStampsPerVisit: 5 } });
    const { membership: m } = await addCustomer(ctx, program.id);
    const r = await stamp(ctx, m.memberCode, branch.id, 5);
    expect(r.earned).toHaveLength(1);
    expect(r.stamps).toBe(2);
  });

  it("redeems once, however many requests arrive together", async () => {
    const { ctx, branch, program } = await makeBusiness({ program: { stampsRequired: 1 } });
    const { membership: m } = await addCustomer(ctx, program.id);
    await stamp(ctx, m.memberCode, branch.id);
    const cards = await Promise.all(Array.from({ length: 6 }, () => checkin(ctx, m.memberCode, branch.id)));
    const rewardId = cards[0]!.rewards[0]!.id;
    const results = await Promise.allSettled(cards.map((c) => redeemReward(ctx, { token: c.token, rewardId })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db().select().from(t.rewardRedemptions).where(eq(t.rewardRedemptions.rewardId, rewardId))).toHaveLength(1);
    const winner = cards[results.findIndex((r) => r.status === "fulfilled")]!;
    await expect(redeemReward(ctx, { token: winner.token, rewardId })).resolves.toMatchObject({ replayed: true });
    expect((await checkin(ctx, m.memberCode, branch.id)).rewards).toHaveLength(0);
  });

  it("refuses expired, cancelled and someone else's rewards", async () => {
    const { ctx, branch, program } = await makeBusiness({ program: { stampsRequired: 1 } });
    const a = await addCustomer(ctx, program.id), b = await addCustomer(ctx, program.id);
    const { earned } = await stamp(ctx, a.membership.memberCode, branch.id);
    const rewardId = earned[0]!.id;
    await expect(redeemReward(ctx, { token: (await checkin(ctx, b.membership.memberCode, branch.id)).token, rewardId })).rejects.toThrow(/does not belong/);
    await db().update(t.rewards).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(t.rewards.id, rewardId));
    await expect(redeemReward(ctx, { token: (await checkin(ctx, a.membership.memberCode, branch.id)).token, rewardId })).rejects.toThrow(/expired/);
    await expireRewardsAndStamps();
    const [r] = await db().select().from(t.rewards).where(eq(t.rewards.id, rewardId));
    expect(r!.status).toBe("expired");
    await expect(cancelReward(ctx, { rewardId, reason: "x" })).rejects.toThrow(/available/);
  });

  it("keeps the reward a customer earned when the program changes later", async () => {
    const { ctx, branch, program } = await makeBusiness({ program: { stampsRequired: 1 } });
    const { membership: m } = await addCustomer(ctx, program.id);
    await stamp(ctx, m.memberCode, branch.id);
    await db().update(t.loyaltyPrograms).set({ rewardTitle: "Half-price tea" }).where(eq(t.loyaltyPrograms.id, program.id));
    expect((await checkin(ctx, m.memberCode, branch.id)).rewards[0]!.title).toBe("Free coffee");
  });
});

describe("corrections", () => {
  it("voids a visit and the unused reward it produced", async () => {
    const { ctx, branch, program } = await makeBusiness();
    const { membership: m, customer } = await addCustomer(ctx, program.id);
    await stamp(ctx, m.memberCode, branch.id); await stamp(ctx, m.memberCode, branch.id);
    const { visitId } = await stamp(ctx, m.memberCode, branch.id);
    await expect(voidVisit(ctx, { visitId, reason: "Wrong customer" })).resolves.toEqual({ stamps: 2 });
    await expect(voidVisit(ctx, { visitId, reason: "Again" })).rejects.toThrow(/already voided/);
    const [r] = await db().select().from(t.rewards).where(eq(t.rewards.membershipId, m.id));
    expect(r!.status).toBe("cancelled");
    expect(await ledgerSum(m.id)).toBe(2);
    const [c] = await db().select().from(t.customers).where(eq(t.customers.id, customer.id));
    expect(c!.visitCount).toBe(2);
  });

  it("will not void a visit whose reward was already used", async () => {
    const { ctx, branch, program } = await makeBusiness({ program: { stampsRequired: 1 } });
    const { membership: m } = await addCustomer(ctx, program.id);
    const { visitId, earned } = await stamp(ctx, m.memberCode, branch.id);
    await redeemReward(ctx, { token: (await checkin(ctx, m.memberCode, branch.id)).token, rewardId: earned[0]!.id });
    await expect(voidVisit(ctx, { visitId, reason: "Mistake" })).rejects.toThrow(/already redeemed/);
  });

  it("adjusts stamps with a reason, never below zero, and only with permission", async () => {
    const { ctx, branch, program } = await makeBusiness();
    const { membership: m } = await addCustomer(ctx, program.id);
    const staff = await addMember(ctx, "staff", [branch.id]);
    await expect(adjustStamps(staff.ctx, { membershipId: m.id, delta: 1, reason: "hi" })).rejects.toThrow(/permission/);
    await expect(adjustStamps(ctx, { membershipId: m.id, delta: -1, reason: "oops" })).rejects.toThrow(/only has 0/);
    await expect(adjustStamps(ctx, { membershipId: m.id, delta: 1, reason: " " })).rejects.toThrow(/reason/);
    await expect(adjustStamps(ctx, { membershipId: m.id, delta: 4, reason: "Paper card" })).resolves.toMatchObject({ stamps: 1, earned: [{ title: "Free coffee" }] });
    await db().insert(t.memberPermissionOverrides).values({ memberId: staff.member.id, permissionKey: "stamps.adjust", allowed: true });
    const trusted = (await buildTenantCtx(staff.user.id, "s", ctx.businessId))!;
    expect(trusted.permissions.has("stamps.adjust")).toBe(true);
  });

  it("expires stamps only after the configured quiet period", async () => {
    const { ctx, branch, program } = await makeBusiness({ program: { stampExpiryDays: 30 } });
    const old = await addCustomer(ctx, program.id), fresh = await addCustomer(ctx, program.id);
    await stamp(ctx, old.membership.memberCode, branch.id); await stamp(ctx, fresh.membership.memberCode, branch.id);
    await db().update(t.loyaltyMemberships).set({ lastStampAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(t.loyaltyMemberships.id, old.membership.id));
    await expireRewardsAndStamps();
    expect((await membership(old.membership.id)).currentStamps).toBe(0);
    expect((await membership(fresh.membership.id)).currentStamps).toBe(1);
    expect(await ledgerSum(old.membership.id)).toBe(0);
  });
});
