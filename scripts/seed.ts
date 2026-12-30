/**
 * Realistic sample data for local development, screenshots and browser tests. Never for production.
 * It writes history directly, but keeps the same invariants as the application: ledger sums, derived visit counts, one redemption per reward.
 */
import { hashPassword } from "better-auth/crypto";
import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { DEFAULT_SEGMENT_SETTINGS, type CardDesign } from "../src/lib/domain";
import { randomCode, randomToken } from "../src/server/crypto";
import { db, pool, t } from "../src/server/db";
import { MARKETING_WORDING, PRIVACY_WORDING } from "../src/server/services/enrollment";

const host = new URL(process.env.DATABASE_URL!).hostname;
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "::1"].includes(host)) {
  console.error("Sample data is only for a database on this computer.");
  process.exit(1);
}
export const SEED_PASSWORD = "loopwise-demo-2026";
const [exists] = await db().select().from(t.users).where(eq(t.users.email, "owner@demo.loopwise.test"));
if (exists) { console.log("Sample data is already there."); await pool().end(); process.exit(0); }

// A fixed seed gives the same business every time.
let s = 20261230;
const rnd = () => { s = (s + 0x6d2b79f5) | 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
const DAY = 86_400_000, now = Date.now(), ago = (days: number) => new Date(now - days * DAY);
/** A time of day when a cafe is open in Lahore. Never in the future. */
const open = (daysAgo: number) => { const d = new Date(now - daysAgo * DAY); d.setUTCHours(3 + Math.floor(rnd() * 14), Math.floor(rnd() * 60), Math.floor(rnd() * 60)); return d.getTime() > now ? new Date(now - rnd() * 3 * 3_600_000) : d; };
const password = await hashPassword(SEED_PASSWORD);
async function user(email: string, name: string, extra: Partial<typeof t.users.$inferInsert> = {}) {
  const id = randomToken(16);
  await db().insert(t.users).values({ id, email, name, emailVerified: true, createdAt: ago(150), ...extra });
  await db().insert(t.accounts).values({ id: randomToken(16), accountId: id, providerId: "credential", userId: id, password });
  return id;
}
const design = (title: string, background: string, foreground: string, accent: string, icon: CardDesign["icon"], fields: CardDesign["fields"] = []): CardDesign => ({ title, description: "", background, foreground, accent, icon, fields });

await user("admin@demo.loopwise.test", "Platform Admin", { platformRole: "super_admin" });
const owner = await user("owner@demo.loopwise.test", "Sana Malik", { phone: "+923004445566" }), manager = await user("manager@demo.loopwise.test", "Bilal Ahmed");
const staff = [await user("staff@demo.loopwise.test", "Hamza Tariq"), await user("staff2@demo.loopwise.test", "Zara Iqbal"), await user("staff3@demo.loopwise.test", "Usman Butt")];

const [biz] = await db().insert(t.businesses).values({ name: "Chai & Crumb", slug: "chai-and-crumb-demo", category: "cafe", description: "Neighbourhood cafe and bakery", contactEmail: "owner@demo.loopwise.test", contactPhone: "+923004445566", segmentSettings: DEFAULT_SEGMENT_SETTINGS, dashboardConfig: { defaultRange: "30d", checklistDismissed: true, qrViewedAt: ago(119).toISOString() }, createdAt: ago(120) }).returning();
const businessId = biz!.id;
await db().insert(t.subscriptions).values({ businessId, planKey: "scale", status: "active", createdAt: ago(120) });
const branches = await db().insert(t.branches).values([["Gulberg", "12 MM Alam Road", "+924235700001"], ["DHA Phase 5", "Commercial Area, Block CCA", "+924235700002"], ["Johar Town", "44 Block G, Main Boulevard", "+924235700003"]].map(([name, address, phone], i) => ({ businessId, name: name!, address, phone, city: "Lahore", createdAt: ago(120 - i * 12) }))).returning();
const members = await db().insert(t.businessMembers).values([{ businessId, userId: owner, roleKey: "owner" }, { businessId, userId: manager, roleKey: "branch_manager" }, ...staff.map((userId) => ({ businessId, userId, roleKey: "staff" }))]).returning();
await db().insert(t.memberBranches).values([{ memberId: members[1]!.id, branchId: branches[0]!.id }, ...staff.map((_, i) => ({ memberId: members[i + 2]!.id, branchId: branches[i]!.id }))]);
const programs = await db().insert(t.loyaltyPrograms).values([
  { businessId, name: "Coffee card", description: "One stamp for every visit with a hot drink.", status: "active", stampsRequired: 8, rewardType: "free_item", rewardTitle: "Free coffee or karak chai", rewardExpiryDays: 45, terms: "One stamp per visit. Not exchangeable for cash.", enrollCode: "DEMCAFE2", design: design("Coffee card", "#FFB51F", "#0C1613", "#0E3B2E", "coffee"), createdAt: ago(118) },
  { businessId, name: "Cake club", description: "For celebration cakes and large boxes.", type: "purchase", status: "active", stampsRequired: 5, rewardType: "free_item", rewardTitle: "A one-pound cake", minMinutesBetweenVisits: 60, enrollCode: "DEMCAKE3", design: design("Cake club", "#7E2A1E", "#FFFFFF", "#FFD9A0", "slice"), createdAt: ago(80) },
]).returning();

const FIRST = "Ayesha Fatima Hina Mariam Zainab Noor Iqra Sadia Mehwish Kiran Rabia Amna Laiba Areeba Nida Ali Ahmed Hassan Usman Bilal Omar Faisal Kamran Saad Hamza Danish Imran Adeel Zain Asad Talha Fahad Shahzaib Rehan Waqas Junaid".split(" "), LAST = "Khan Malik Ahmed Butt Sheikh Raza Qureshi Hussain Chaudhry Mirza Siddiqui Javed Aslam Iqbal Farooq Nawaz Rashid Yousaf Bhatti Shah".split(" ");
const c: (typeof t.customers.$inferInsert)[] = [], m: (typeof t.loyaltyMemberships.$inferInsert)[] = [], v: (typeof t.visits.$inferInsert)[] = [], st: (typeof t.stampTransactions.$inferInsert)[] = [], rw: (typeof t.rewards.$inferInsert)[] = [], rd: (typeof t.rewardRedemptions.$inferInsert)[] = [], cs: (typeof t.customerConsents.$inferInsert)[] = [], logs: (typeof t.auditLogs.$inferInsert)[] = [];
type Ev = { at: Date; run: () => void };
const events: Ev[] = [], seen = new Set<string>();
for (let i = 0; i < 260; i++) {
  let name = "";
  do name = `${pick(FIRST)} ${pick(LAST)}`; while (seen.has(name));
  seen.add(name);
  // Sign-ups grow over time. Habits: a few daily regulars, many occasional visitors, some who drift away.
  const joined = 115 * (1 - Math.sqrt(rnd())), kind = rnd(), gap = kind < 0.1 ? 2.2 : kind < 0.38 ? 6 : kind < 0.7 ? 14 : 45, leaves = rnd() < 0.24 ? joined * rnd() * 0.7 : -1;
  const program = i % 9 === 0 && joined < 78 ? programs[1]! : programs[0]!, home = Math.floor(rnd() ** 1.35 * 3), created = open(joined), email = rnd() < 0.82 ? `${name.toLowerCase().replace(" ", ".")}@example.com` : null;
  const customer = { id: randomUUID(), businessId, name, email, phone: `+92300${String(1000000 + i * 7919).slice(0, 7)}`, birthday: rnd() < 0.4 ? `${1970 + Math.floor(rnd() * 35)}-${String(1 + Math.floor(rnd() * 12)).padStart(2, "0")}-${String(1 + Math.floor(rnd() * 28)).padStart(2, "0")}` : null, homeBranchId: branches[home]!.id, createdAt: created, visitCount: 0 as number, firstVisitAt: null as Date | null, lastVisitAt: null as Date | null };
  const card = { id: randomUUID(), businessId, programId: program.id, customerId: customer.id, branchId: customer.homeBranchId, cardToken: randomToken(24), memberCode: randomCode(10), currentStamps: 0, lifetimeStamps: 0, lastStampAt: null as Date | null, version: 1, createdAt: created };
  c.push(customer); m.push(card);
  for (const [channel, granted] of [["privacy", true], ["email", !!email && rnd() < 0.72], ["whatsapp", rnd() < 0.5], ["sms", rnd() < 0.3], ["wallet", rnd() < 0.6]] as const) cs.push({ businessId, customerId: customer.id, channel, granted, source: "enrollment", wording: channel === "privacy" ? PRIVACY_WORDING : MARKETING_WORDING, createdAt: created });
  events.push({ at: created, run: () => logs.push({ businessId, actorType: "customer", action: "customer.enrolled", entityType: "customer", entityId: customer.id, branchId: customer.homeBranchId, metadata: { program: program.name }, createdAt: created }) });
  if (rnd() < 0.04) continue; // signed up and never came
  for (let at = joined, first = true; at > Math.max(0, leaves); at -= gap * (0.45 + rnd() * 1.1), first = false) {
    const when = first ? new Date(Math.min(created.getTime() + 120_000, now)) : open(at), branch = rnd() < 0.86 ? home : Math.floor(rnd() * 3), who = staff[branch]!, branchId = branches[branch]!.id;
    events.push({ at: when, run: () => {
      if (customer.lastVisitAt && when.getTime() - customer.lastVisitAt.getTime() < 4 * 3_600_000) return;
      const id = randomUUID();
      v.push({ id, businessId, branchId, programId: program.id, membershipId: card.id, customerId: customer.id, staffUserId: who, idempotencyKey: id, occurredAt: when });
      customer.visitCount++; customer.firstVisitAt ??= when; customer.lastVisitAt = when;
      card.currentStamps++; card.lifetimeStamps++; card.lastStampAt = when; card.version++;
      st.push({ businessId, membershipId: card.id, visitId: id, type: "earn", delta: 1, balanceAfter: card.currentStamps, actorUserId: who, createdAt: when });
      logs.push({ businessId, actorUserId: who, action: "visit.verified", entityType: "customer", entityId: customer.id, branchId, metadata: { visitId: id, stamps: 1, program: program.name, rewards: card.currentStamps === program.stampsRequired ? 1 : 0 }, createdAt: when });
      const waiting = rw.find((r) => r.membershipId === card.id && r.status === "available");
      if (waiting && rnd() < 0.8) {
        waiting.status = "redeemed"; waiting.closedAt = when;
        rd.push({ businessId, rewardId: waiting.id!, branchId, staffUserId: who, idempotencyKey: `seed:${waiting.id}`, redeemedAt: when });
        logs.push({ businessId, actorUserId: who, action: "reward.redeemed", entityType: "customer", entityId: customer.id, branchId, metadata: { title: waiting.title }, createdAt: new Date(when.getTime() + 1000) });
      }
      if (card.currentStamps >= program.stampsRequired) {
        const rid = randomUUID(), expiresAt = program.rewardExpiryDays ? new Date(when.getTime() + program.rewardExpiryDays * DAY) : null;
        card.currentStamps -= program.stampsRequired;
        rw.push({ id: rid, businessId, programId: program.id, membershipId: card.id, customerId: customer.id, visitId: id, title: program.rewardTitle, status: "available", earnedAt: when, expiresAt });
        st.push({ businessId, membershipId: card.id, visitId: id, rewardId: rid, type: "reward", delta: -program.stampsRequired, balanceAfter: card.currentStamps, actorUserId: who, createdAt: when });
      }
    } });
  }
}
for (const e of events.sort((a, b) => a.at.getTime() - b.at.getTime())) e.run();
for (const r of rw) if (r.status === "available" && r.expiresAt && r.expiresAt.getTime() < now) { r.status = "expired"; r.closedAt = r.expiresAt; }
await db().transaction(async (tx) => {
  const all = async (table: Parameters<typeof tx.insert>[0], rows: unknown[]) => { for (let i = 0; i < rows.length; i += 400) await tx.insert(table).values(rows.slice(i, i + 400) as never); };
  await all(t.customers, c); await all(t.loyaltyMemberships, m); await all(t.visits, v); await all(t.rewards, rw); await all(t.stampTransactions, st); await all(t.rewardRedemptions, rd); await all(t.customerConsents, cs); await all(t.auditLogs, logs);
  await tx.insert(t.segments).values({ businessId, name: "Regulars without a reward", description: "Five or more visits, no reward redeemed", rules: { match: "all", conditions: [{ field: "visits_total", op: "gte", value: 5 }, { field: "rewards_redeemed", op: "eq", value: 0 }] } });
  const content = { segmentKey: "at_risk", channel: "email", subject: "We have kept your stamps, {{customer_name}}", body: "Hi {{customer_name}}, it has been a while. Your card still has {{stamps}} stamps on it, and {{stamps_left}} more earn you: {{reward}}. Come and see us soon.", ctaLabel: "Open my card" };
  await tx.insert(t.campaigns).values({ businessId, name: "Weekend brunch launch", type: "promotion", status: "draft", createdBy: owner, ...content, segmentKey: "loyal", subject: "Brunch starts this Saturday", body: "Hi {{customer_name}}, we now serve brunch on Saturdays and Sundays from 10 to 2. Show your card for a stamp." });
  const [done] = await tx.insert(t.campaigns).values({ businessId, name: "Come back in November", type: "win_back", status: "sent", createdBy: owner, startedAt: ago(33), completedAt: ago(33), createdAt: ago(34), ...content }).returning();
  const away = c.filter((x) => x.email && x.visitCount! >= 2 && x.firstVisitAt! < ago(45)).slice(0, 46);
  await tx.insert(t.campaignAudiences).values(away.map((x) => ({ campaignId: done!.id, customerId: x.id!, businessId })));
  // provider "file": the campaign page says plainly that these were never delivered to anyone.
  await tx.insert(t.campaignMessages).values(away.map((x, i) => ({ businessId, campaignId: done!.id, customerId: x.id!, channel: "email", recipient: x.email!, subject: "We have kept your stamps", body: "Sample message", ctaLabel: "Open my card", trackToken: randomToken(16), status: "sent", provider: "file", sentAt: ago(33), createdAt: ago(33), clickedAt: i % 4 === 0 ? ago(32.6) : null })));
  await tx.insert(t.automations).values([{ businessId, name: "Welcome after the first visit", trigger: "first_visit", channel: "email", delayMinutes: 180, subject: "Welcome to {{business_name}}", body: "Hi {{customer_name}}, thank you for visiting. {{stamps_left}} more stamps earn you: {{reward}}.", ctaLabel: "Open my card" }, { businessId, name: "Quiet for 30 days", trigger: "inactive", config: { days: 30 }, ...content, segmentKey: "all" }]);
  await tx.insert(t.customerNotes).values({ businessId, customerId: c.reduce((a, b) => (a.visitCount! > b.visitCount! ? a : b)).id!, authorId: manager, body: "Prefers oat milk. Usually comes before work." });
});
// A second, smaller business, so that isolation between tenants can be checked by hand and in tests.
const other = await user("other@demo.loopwise.test", "Nadia Aslam");
const [salon] = await db().insert(t.businesses).values({ name: "Mirror Salon", slug: "mirror-salon-demo", category: "salon", contactEmail: "other@demo.loopwise.test", segmentSettings: DEFAULT_SEGMENT_SETTINGS, dashboardConfig: { defaultRange: "30d" }, createdAt: ago(20) }).returning();
await db().insert(t.subscriptions).values({ businessId: salon!.id, planKey: "launch", status: "trialing", trialEndsAt: ago(-10) });
await db().insert(t.businessMembers).values({ businessId: salon!.id, userId: other, roleKey: "owner" });
await db().insert(t.branches).values({ businessId: salon!.id, name: "Model Town", city: "Lahore" });
await db().insert(t.loyaltyPrograms).values({ businessId: salon!.id, name: "Salon card", status: "active", stampsRequired: 6, rewardType: "service", rewardTitle: "Free wash and blow-dry", enrollCode: "DEMSALN4", design: design("Salon card", "#14171C", "#FFFFFF", "#8FD6C1", "scissors") });

const { rows: bad } = await db().execute(sql`select m.id from loyalty_memberships m left join stamp_transactions s on s.membership_id = m.id group by m.id having m.current_stamps <> coalesce(sum(s.delta), 0)`);
if (bad.length) throw new Error(`${bad.length} cards do not match their ledger`);
console.log(`Added ${c.length} customers and ${v.length} visits.\nSign in at ${process.env.APP_URL}/login with password ${SEED_PASSWORD}:\n  owner@demo.loopwise.test, manager@demo.loopwise.test, staff@demo.loopwise.test, admin@demo.loopwise.test`);
await pool().end();
