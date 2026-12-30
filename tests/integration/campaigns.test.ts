import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db, t } from "@/server/db";
import { resetEnv } from "@/server/env";
import { processJobs } from "@/server/jobs/runner";
import { advanceCampaigns, automationInput, campaignInput, cancelCampaign, getCampaign, launchCampaign, previewAudience, saveAutomation, saveCampaign, scanTimedAutomations, setAutomationActive } from "@/server/services/campaigns";
import { currentConsents } from "@/server/services/customers";
import { applyProviderStatus, trackClick, unsubscribe, unsubscribeUrl } from "@/server/services/messages";
import { addCustomer, backdate, makeBusiness, stamp } from "../helpers";

const input = (over: Record<string, unknown> = {}) => campaignInput.parse({ name: "Hello", type: "custom", segmentKey: "all", channel: "email", subject: "Hi {{customer_name}}", body: "Your card at {{business_name}} has {{stamps}} stamps. {{stamps_left}} to go for {{reward}}.", ctaLabel: "Visit", ctaUrl: "https://example.com/menu", ...over });
const messages = (campaignId: string) => db().select().from(t.campaignMessages).where(eq(t.campaignMessages.campaignId, campaignId));
const drain = async () => { await processJobs({ budgetMs: 10_000 }); await advanceCampaigns(); await processJobs({ budgetMs: 10_000 }); };
/** Makes retries due now instead of waiting out the backoff. */
const skipBackoff = () => db().update(t.backgroundJobs).set({ runAt: sql`now()` }).where(eq(t.backgroundJobs.status, "queued"));
function useSms(responder: () => Response | Promise<Response>) {
  Object.assign(process.env, { TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "tok", TWILIO_FROM: "+15550001111" }); resetEnv();
  const mock = vi.fn(async (_url: string, _init?: RequestInit) => responder());
  vi.stubGlobal("fetch", mock);
  return mock;
}
afterEach(() => { vi.unstubAllGlobals(); for (const k of ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM"]) delete process.env[k]; resetEnv(); });

describe("campaigns", () => {
  it("messages only people who agreed, fills in fields, and records why others were left out", async () => {
    const { ctx, program, branch } = await makeBusiness();
    const yes = await addCustomer(ctx, program.id, { name: "Sana Malik", consents: ["email"] });
    await addCustomer(ctx, program.id, { name: "No Consent" });
    await addCustomer(ctx, program.id, { name: "No Address", email: null, consents: ["email"] });
    await stamp(ctx, yes.membership.memberCode, branch.id);
    const id = await saveCampaign(ctx, null, input());
    expect(await previewAudience(ctx, { segmentKey: "all", branchId: null, programId: null, channel: "email" })).toMatchObject({ audience: 3, noConsent: 1, noAddress: 1, reachable: 1 });
    await launchCampaign(ctx, id, null);
    await drain();
    const sent = await messages(id);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ status: "sent", subject: "Hi Sana", body: "Your card at Test Cafe has 1 stamps. 2 to go for Free coffee." });
    const c = (await getCampaign(ctx, id))!;
    expect(c.campaign.status).toBe("sent");
    expect(c).toMatchObject({ audience: 3, attempted: 1, sent: 1, delivered: 0 }); // "sent" is never presented as "delivered"
    expect(Object.fromEntries(c.exclusions.map((e) => [e.reason, e.n]))).toEqual({ no_consent: 1, no_address: 1 });
  });

  it("cannot be launched twice, and re-running the job sends nothing new", async () => {
    const { ctx, program } = await makeBusiness();
    await addCustomer(ctx, program.id, { consents: ["email"] });
    const id = await saveCampaign(ctx, null, input());
    const r = await Promise.allSettled([launchCampaign(ctx, id, null), launchCampaign(ctx, id, null)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    await drain();
    await db().insert(t.backgroundJobs).values({ type: "campaign.launch", payload: { campaignId: id } });
    await drain();
    expect(await messages(id)).toHaveLength(1);
  });

  it("waits for its scheduled time and can be pulled back before then", async () => {
    const { ctx, program } = await makeBusiness();
    await addCustomer(ctx, program.id, { consents: ["email"] });
    const id = await saveCampaign(ctx, null, input());
    await expect(launchCampaign(ctx, id, new Date(Date.now() - 3_600_000))).rejects.toThrow(/future/);
    await launchCampaign(ctx, id, new Date(Date.now() + 3_600_000));
    await drain();
    expect(await messages(id)).toHaveLength(0);
    await cancelCampaign(ctx, id);
    await launchCampaign(ctx, id, new Date(Date.now() + 3_600_000));
    await db().update(t.campaigns).set({ scheduledAt: new Date(Date.now() - 1000) }).where(eq(t.campaigns.id, id));
    await advanceCampaigns(); await drain();
    expect(await messages(id)).toHaveLength(1);
  });

  it("respects a withdrawal that happens after queueing, and the unsubscribe link itself", async () => {
    const { ctx, program } = await makeBusiness();
    const { customer } = await addCustomer(ctx, program.id, { consents: ["email", "sms"] });
    const token = unsubscribeUrl(customer.id, "email").split("/u/")[1]!;
    const id = await saveCampaign(ctx, null, input());
    await launchCampaign(ctx, id, null);
    const { runCampaign } = await import("@/server/services/campaigns");
    await runCampaign(id); // queued, not sent
    expect(await unsubscribe(token)).toBe("email");
    expect(await unsubscribe(`${token}x`)).toBeNull();
    await drain();
    expect((await messages(id))[0]!.status).toBe("suppressed");
    expect((await currentConsents(db(), [customer.id])).get(customer.id)).toMatchObject({ email: false, sms: true });
  });

  it("stops at the monthly allowance", async () => {
    const { ctx, program } = await makeBusiness();
    await db().update(t.subscriptions).set({ limitOverrides: { messagesPerMonth: 2 } }).where(eq(t.subscriptions.businessId, ctx.businessId));
    for (let i = 0; i < 4; i++) await addCustomer(ctx, program.id, { consents: ["email"] });
    const id = await saveCampaign(ctx, null, input());
    await launchCampaign(ctx, id, null); await drain();
    expect(await messages(id)).toHaveLength(2);
    expect((await getCampaign(ctx, id))!.exclusions).toEqual([{ reason: "allowance", n: 2 }]);
  });

  it("refuses to launch on a channel that is not connected", async () => {
    const { ctx } = await makeBusiness();
    const id = await saveCampaign(ctx, null, input({ channel: "sms" }));
    await expect(launchCampaign(ctx, id, null)).rejects.toThrow(/not connected/);
    expect((await getCampaign(ctx, id))!.campaign.status).toBe("draft");
  });

  it("retries a temporary provider failure, then succeeds", async () => {
    const { ctx, program } = await makeBusiness();
    let calls = 0;
    const mock = useSms(() => (++calls === 1 ? new Response("busy", { status: 503 }) : Response.json({ sid: "SM1" })));
    await addCustomer(ctx, program.id, { consents: ["sms"] });
    const id = await saveCampaign(ctx, null, input({ channel: "sms" }));
    await launchCampaign(ctx, id, null); await processJobs();
    expect((await messages(id))[0]).toMatchObject({ status: "queued", error: expect.stringContaining("503") });
    await skipBackoff(); await drain();
    expect((await messages(id))[0]).toMatchObject({ status: "sent", providerMessageId: "SM1" });
    expect(mock).toHaveBeenCalledTimes(2);
    expect(String(mock.mock.calls[0]![1]!.body)).toContain("Stop");
  });

  it("marks a rejected message failed at once, and never resends when the outcome is unknown", async () => {
    const { ctx, program } = await makeBusiness();
    await addCustomer(ctx, program.id, { consents: ["sms"] });
    const rejected = useSms(() => new Response("bad number", { status: 400 }));
    const a = await saveCampaign(ctx, null, input({ channel: "sms" }));
    await launchCampaign(ctx, a, null); await drain(); await skipBackoff(); await drain();
    expect(rejected).toHaveBeenCalledTimes(1);
    expect((await getCampaign(ctx, a))!.campaign.status).toBe("failed");
    const silent = useSms(() => { throw new TypeError("fetch failed"); });
    const b = await saveCampaign(ctx, null, input({ channel: "sms" }));
    await launchCampaign(ctx, b, null); await drain(); await skipBackoff(); await drain();
    expect(silent).toHaveBeenCalledTimes(1);
    expect((await messages(b))[0]!.error).toMatch(/Not retried/);
  });

  it("counts delivery only from the provider, ignores replays, and tracks clicks", async () => {
    const { ctx, program } = await makeBusiness();
    useSms(() => Response.json({ sid: "SM-deliver" }));
    await addCustomer(ctx, program.id, { consents: ["sms"] });
    const id = await saveCampaign(ctx, null, input({ channel: "sms" }));
    await launchCampaign(ctx, id, null); await drain();
    const s = { provider: "twilio", providerMessageId: "SM-deliver", status: "delivered" as const, eventId: "e1" };
    await applyProviderStatus(s); await applyProviderStatus(s);
    await applyProviderStatus({ ...s, status: "failed", eventId: "e2" }); // late and contradictory
    const [m] = await messages(id);
    expect(m!.status).toBe("delivered");
    expect(await trackClick(m!.trackToken)).toBe("https://example.com/menu");
    await trackClick(m!.trackToken);
    expect(await trackClick("nope")).toBeNull();
    const events = await db().select().from(t.campaignEvents).where(eq(t.campaignEvents.messageId, m!.id));
    expect(events.filter((e) => e.type === "clicked")).toHaveLength(1);
    expect((await getCampaign(ctx, id))!).toMatchObject({ delivered: 1, clicked: 1 });
  });

  it("validates content per channel", () => {
    expect(() => input({ body: "Hi {{first_name}}" })).toThrow(/first_name/);
    expect(() => input({ subject: "" })).toThrow(/subject/i);
    expect(() => input({ channel: "whatsapp" })).toThrow(/template/);
    expect(() => input({ ctaUrl: "javascript:alert(1)" })).toThrow();
  });
});

describe("automations", () => {
  const auto = (over: Record<string, unknown>) => automationInput.parse({ name: "A", segmentKey: "all", channel: "email", subject: "S", body: "Hi {{customer_name}}", ...over });
  const executions = (id: string) => db().select().from(t.automationExecutions).where(eq(t.automationExecutions.automationId, id));

  it("runs once per event for first visit, milestone and reward", async () => {
    const { ctx, program, branch } = await makeBusiness();
    const ids: string[] = [];
    for (const a of [auto({ trigger: "first_visit" }), auto({ trigger: "milestone", stamps: 2 }), auto({ trigger: "reward_available" })]) { const id = await saveAutomation(ctx, null, a); await setAutomationActive(ctx, id, true); ids.push(id); }
    const { membership: m } = await addCustomer(ctx, program.id, { consents: ["email"] });
    for (let i = 0; i < 4; i++) { await stamp(ctx, m.memberCode, branch.id); await drain(); }
    for (const id of ids) expect((await executions(id)).map((e) => e.status)).toEqual(["sent"]);
  });

  it("re-engages inactive customers once, and skips someone who returned in the meantime", async () => {
    const { ctx, program, branch } = await makeBusiness();
    const id = await saveAutomation(ctx, null, auto({ trigger: "inactive", days: 30, delayMinutes: 60 }));
    await setAutomationActive(ctx, id, true);
    const quiet = await addCustomer(ctx, program.id, { consents: ["email"], enrolledDaysAgo: 40 }), back = await addCustomer(ctx, program.id, { consents: ["email"], enrolledDaysAgo: 40 });
    for (const c of [quiet, back]) { await stamp(ctx, c.membership.memberCode, branch.id); await backdate(c.customer.id, 32); }
    await scanTimedAutomations(); await scanTimedAutomations();
    expect(await executions(id)).toHaveLength(2);
    await stamp(ctx, back.membership.memberCode, branch.id);
    await skipBackoff(); await drain();
    const byCustomer = Object.fromEntries((await executions(id)).map((e) => [e.customerId, e.status]));
    expect(byCustomer).toEqual({ [quiet.customer.id]: "sent", [back.customer.id]: "skipped" });
  });

  it("greets a birthday once a year", async () => {
    const { ctx, program } = await makeBusiness();
    const id = await saveAutomation(ctx, null, auto({ trigger: "birthday", days: 3 }));
    await setAutomationActive(ctx, id, true);
    const { rows: [d] } = await db().execute<{ soon: string; far: string }>(sql`select to_char(current_date + 3 - interval '20 years', 'YYYY-MM-DD') soon, to_char(current_date + 60 - interval '20 years', 'YYYY-MM-DD') far`);
    await addCustomer(ctx, program.id, { consents: ["email"], birthday: d!.soon }); await addCustomer(ctx, program.id, { consents: ["email"], birthday: d!.far });
    await scanTimedAutomations(); await scanTimedAutomations(); await drain();
    expect((await executions(id)).map((e) => e.status)).toEqual(["sent"]);
  });

  it("does nothing while paused", async () => {
    const { ctx, program, branch } = await makeBusiness();
    const id = await saveAutomation(ctx, null, auto({ trigger: "first_visit" }));
    const { membership: m } = await addCustomer(ctx, program.id, { consents: ["email"] });
    await stamp(ctx, m.memberCode, branch.id); await drain();
    expect(await executions(id)).toHaveLength(0);
  });
});
