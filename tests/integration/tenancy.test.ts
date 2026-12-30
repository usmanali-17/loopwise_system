import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DEFAULT_DESIGN, ROLES } from "@/lib/domain";
import { buildTenantCtx } from "@/server/tenant";
import { db, t } from "@/server/db";
import { headline } from "@/server/services/analytics";
import { parseRange } from "@/server/services/analytics";
import { saveBranch, setBranchActive } from "@/server/services/branches";
import { getCampaign, saveCampaign } from "@/server/services/campaigns";
import { addNote, eraseCustomer, exportCustomers, getCustomer, listCustomers, setCustomerActive, updateCustomer, withdrawConsent } from "@/server/services/customers";
import { adjustStamps, cancelReward, lookupForCheckin, voidVisit } from "@/server/services/loyalty";
import { getProgram, setProgramStatus, updateProgram, programInput } from "@/server/services/programs";
import { saveSegment } from "@/server/services/segments";
import { acceptInvite, getInvite, inviteMember, listTeam, setMemberActive, updateMember } from "@/server/services/team";
import { addCustomer, addMember, makeBusiness, makeUser, stamp } from "../helpers";

const program = programInput.parse({ name: "X", type: "visit", stampsRequired: 5, rewardType: "gift", rewardTitle: "Gift", minMinutesBetweenVisits: 0, maxVisitsPerDay: 1, maxStampsPerVisit: 1, allBranches: true, branchIds: [], design: DEFAULT_DESIGN });
const campaign = { name: "C", description: null, type: "custom", offerExpiresOn: null, segmentKey: "all", branchId: null, programId: null, channel: "email", subject: "S", body: "B", ctaLabel: null, ctaUrl: null, whatsappTemplate: null };

describe("one business can never reach another's data", () => {
  it("through any customer, loyalty, program, branch, team, campaign or segment operation", async () => {
    const a = await makeBusiness({ name: "A", program: { stampsRequired: 1 } }), b = await makeBusiness({ name: "B" });
    const victim = await addCustomer(a.ctx, a.program.id, { name: "Private Person" });
    const { visitId, earned } = await stamp(a.ctx, victim.membership.memberCode, a.branch.id);
    const staff = await addMember(a.ctx, "staff", [a.branch.id]);
    const campaignId = await saveCampaign(a.ctx, null, campaign);
    const segmentId = await saveSegment(a.ctx, null, { name: "Mine", description: null, rules: { match: "all", conditions: [{ field: "visits_total", op: "gte", value: 1 }] } });
    const id = victim.customer.id, x = b.ctx;

    expect(await getCustomer(x, id)).toBeNull();
    expect((await listCustomers(x, { q: "Private" })).rows).toHaveLength(0);
    expect(await exportCustomers(x, {})).not.toContain("Private Person");
    expect(await getProgram(x, a.program.id)).toBeNull();
    expect(await getCampaign(x, campaignId)).toBeNull();
    expect((await listTeam(x)).members.map((m) => m.userId)).not.toContain(staff.user.id);
    expect((await headline(x, parseRange({}, "Asia/Karachi"))).visits).toBe(0);

    const attempts: [string, () => Promise<unknown>][] = [
      ["lookup in own branch", () => lookupForCheckin(x, victim.membership.memberCode, b.branch.id)],
      ["update customer", () => updateCustomer(x, id, { name: "Hacked", phone: "03001234567", email: null, birthday: null })],
      ["note", () => addNote(x, id, "hi")], ["consent", () => withdrawConsent(x, id, "email")], ["deactivate", () => setCustomerActive(x, id, false)], ["erase", () => eraseCustomer(x, id)],
      ["adjust", () => adjustStamps(x, { membershipId: victim.membership.id, delta: 1, reason: "r" })], ["void", () => voidVisit(x, { visitId, reason: "r" })], ["cancel reward", () => cancelReward(x, { rewardId: earned[0]!.id, reason: "r" })],
      ["update program", () => updateProgram(x, a.program.id, program)], ["archive program", () => setProgramStatus(x, a.program.id, "archived")],
      ["use a foreign branch in a program", () => updateProgram(x, b.program.id, { ...program, allBranches: false, branchIds: [a.branch.id] })],
      ["edit branch", () => saveBranch(x, a.branch.id, { name: "H", address: null, city: "L", country: "PK", phone: null })], ["close branch", () => setBranchActive(x, a.branch.id, true)],
      ["manage member", () => setMemberActive(x, staff.member.id, false)], ["edit campaign", () => saveCampaign(x, campaignId, campaign)], ["target a foreign segment", () => saveCampaign(x, null, { ...campaign, segmentKey: segmentId })],
      ["target a foreign program", () => saveCampaign(x, null, { ...campaign, programId: a.program.id })], ["edit segment", () => saveSegment(x, segmentId, { name: "H", description: null, rules: { match: "all", conditions: [{ field: "visits_total", op: "gte", value: 0 }] } })],
    ];
    for (const [name, attempt] of attempts) await expect(attempt(), name).rejects.toThrow();
    const [after] = await db().select().from(t.customers).where(eq(t.customers.id, id));
    expect(after).toMatchObject({ name: "Private Person", status: "active", visitCount: 1 });
  });

  it("gives no access at all to a non-member or a deactivated member", async () => {
    const { ctx, branch } = await makeBusiness();
    const stranger = await makeUser(), staff = await addMember(ctx, "staff", [branch.id]);
    expect(await buildTenantCtx(stranger.id, "x", ctx.businessId)).toBeNull();
    await setMemberActive(ctx, staff.member.id, false);
    expect(await buildTenantCtx(staff.user.id, "x", ctx.businessId)).toBeNull();
  });
});

describe("roles and branches", () => {
  it("stores the same role permissions in the database as in code", async () => {
    const { ctx, branch } = await makeBusiness();
    for (const role of ["administrator", "branch_manager", "staff"]) {
      const m = await addMember(ctx, role, [branch.id]);
      expect([...m.ctx.permissions].sort()).toEqual([...ROLES[role]!.permissions].sort());
    }
  });
  it("limits a branch manager to customers and visits of assigned branches", async () => {
    const { ctx, branch, program } = await makeBusiness();
    const [second] = await db().insert(t.branches).values({ businessId: ctx.businessId, name: "Second", city: "Lahore" }).returning();
    const mine = await addCustomer(ctx, program.id, { name: "Mine", branchId: branch.id }), theirs = await addCustomer(ctx, program.id, { name: "Theirs", branchId: second!.id });
    await stamp(ctx, theirs.membership.memberCode, second!.id);
    const mgr = (await addMember(ctx, "branch_manager", [branch.id])).ctx;
    expect((await listCustomers(mgr, {})).rows.map((r) => r.name)).toEqual(["Mine"]);
    expect(await getCustomer(mgr, theirs.customer.id)).toBeNull();
    expect((await headline(mgr, parseRange({}, "Asia/Karachi"))).visits).toBe(0);
    await expect(headline(mgr, parseRange({}, "Asia/Karachi"), { branchId: second!.id })).rejects.toThrow(/not assigned/);
    await expect(adjustStamps(mgr, { membershipId: theirs.membership.id, delta: 1, reason: "r" })).rejects.toThrow(/not found/);
    await expect(lookupForCheckin(mgr, mine.membership.memberCode, second!.id)).rejects.toThrow(/not assigned/);
    await stamp(ctx, theirs.membership.memberCode, branch.id); // a visit brings the customer into scope
    expect((await listCustomers(mgr, {})).total).toBe(2);
  });
  it("keeps staff out of the customer list", async () => {
    const { ctx, branch } = await makeBusiness();
    await expect(listCustomers((await addMember(ctx, "staff", [branch.id])).ctx, {})).rejects.toThrow(/permission/);
  });
  it("stops people promoting themselves or managing their equals", async () => {
    const { ctx, branch } = await makeBusiness();
    const admin = await addMember(ctx, "administrator"), admin2 = await addMember(ctx, "administrator"), mgr = await addMember(ctx, "branch_manager", [branch.id]);
    const [owner] = await db().select().from(t.businessMembers).where(eq(t.businessMembers.userId, ctx.userId));
    await expect(updateMember(admin.ctx, admin.member.id, { roleKey: "administrator", branchIds: [], overrides: {} })).rejects.toThrow(/own access/);
    await expect(setMemberActive(admin.ctx, owner!.id, false)).rejects.toThrow(/below your own/);
    await expect(setMemberActive(admin.ctx, admin2.member.id, false)).rejects.toThrow(/below your own/);
    await expect(updateMember(admin.ctx, mgr.member.id, { roleKey: "administrator", branchIds: [], overrides: {} })).rejects.toThrow(/below your own/);
    await expect(inviteMember(mgr.ctx, { email: "x@example.com", roleKey: "staff", branchIds: [branch.id] })).rejects.toThrow(/permission/);
  });
  it("accepts an invitation once, only for the invited address, and only when issued by a verified person", async () => {
    const { ctx, branch, owner } = await makeBusiness();
    const invitee = await makeUser("Iqra", false), other = await makeUser();
    await db().update(t.users).set({ emailVerified: false }).where(eq(t.users.id, owner.id));
    await expect(inviteMember(ctx, { email: invitee.email, roleKey: "staff", branchIds: [branch.id] })).rejects.toThrow(/Confirm your email/);
    await db().update(t.users).set({ emailVerified: true }).where(eq(t.users.id, owner.id));
    await inviteMember(ctx, { email: invitee.email, roleKey: "staff", branchIds: [branch.id] });
    const jobs = await db().select().from(t.backgroundJobs).where(eq(t.backgroundJobs.businessId, ctx.businessId));
    const token = /invite\/([\w-]+)/.exec((jobs.at(-1)!.payload as { text: string }).text)![1]!;
    await expect(acceptInvite(other, token)).rejects.toThrow(/is for/);
    await acceptInvite(invitee, token);
    expect((await buildTenantCtx(invitee.id, "Iqra", ctx.businessId))!.branchIds).toEqual([branch.id]);
    expect(await getInvite(token)).toBeNull();
    await expect(acceptInvite(invitee, token)).rejects.toThrow(/expired/);
  });
  it("applies plan limits to branches, team and live programs", async () => {
    const { ctx, branch } = await makeBusiness({ plan: "launch" });
    await expect(saveBranch(ctx, null, { name: "Two", address: null, city: "Lahore", country: "PK", phone: null })).rejects.toThrow(/includes 1 business locations/);
    const [draft] = await db().insert(t.loyaltyPrograms).values({ ...program, businessId: ctx.businessId, enrollCode: "ZZZZZZZZ" }).returning();
    await expect(setProgramStatus(ctx, draft!.id, "active")).rejects.toThrow(/includes 1/);
    for (let i = 0; i < 4; i++) await addMember(ctx, "staff", [branch.id]);
    await expect(inviteMember(ctx, { email: "sixth@example.com", roleKey: "staff", branchIds: [branch.id] })).rejects.toThrow(/includes 5 team/);
  });
});
