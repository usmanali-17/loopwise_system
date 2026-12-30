import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { renderTemplate, type Channel } from "@/lib/domain";
import { firstName, fmtDate } from "@/lib/format";
import { randomToken, signToken, verifyToken } from "../crypto";
import { db, t, type Executor, type Tx } from "../db";
import { env } from "../env";
import { PermanentJobError } from "../jobs/errors";
import { enqueue } from "../jobs/queue";
import { actionEmail, escapeHtml } from "../messaging/templates";
import { sendEmail, sendSms, sendWhatsApp } from "../messaging/providers";
import { currentConsents, recordConsent } from "./customers";
import { cardUrl } from "./enrollment";
import { getEntitlements, monthStart } from "./plans";

type Content = { channel: string; subject: string | null; body: string; ctaLabel: string | null; ctaUrl: string | null; whatsappTemplate: string | null; programId: string | null; offerExpiresOn?: string | null };
type Business = typeof t.businesses.$inferSelect;
export type Exclusion = "no_consent" | "no_address" | "no_wallet_pass" | "allowance";

export const unsubscribeUrl = (customerId: string, channel: string) => `${env().APP_URL}/u/${signToken("unsubscribe", { c: customerId, ch: channel })}`;
export const readUnsubscribe = (token: string) => verifyToken<{ c: string; ch: Channel }>("unsubscribe", token);
export const trackUrl = (token: string) => `${env().APP_URL}/r/${token}`;

export async function unsubscribe(token: string) {
  const p = readUnsubscribe(token);
  if (!p) return null;
  const [customer] = await db().select().from(t.customers).where(and(eq(t.customers.id, p.c), isNull(t.customers.deletedAt)));
  if (!customer) return null;
  const now = (await currentConsents(db(), [customer.id])).get(customer.id);
  if (now?.[p.ch] !== false) await recordConsent(db(), { businessId: customer.businessId, customerId: customer.id, channel: p.ch, granted: false, source: "unsubscribe" });
  return p.ch;
}

/** How many more messages this month's allowance covers. null: unlimited. */
export async function remainingAllowance(ex: Executor, business: Pick<Business, "id" | "timezone">): Promise<number | null> {
  const ent = await getEntitlements(business.id);
  if (!ent.canGrow) return 0;
  if (ent.limits.messagesPerMonth === null) return null;
  const [used] = await ex.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(t.campaignMessages)
    .where(and(eq(t.campaignMessages.businessId, business.id), sql`${t.campaignMessages.createdAt} >= ${monthStart(business.timezone)}`, sql`${t.campaignMessages.status} <> 'suppressed'`));
  return Math.max(0, ent.limits.messagesPerMonth - used!.n);
}

/**
 * The only way a customer message comes into being. Checks consent, address and allowance for every person,
 * writes the message rows and their send jobs in the caller's transaction, and reports who was left out and why.
 */
export async function createMessages(tx: Tx, business: Business, content: Content, customerIds: string[], source: { campaignId?: string; executionId?: string }) {
  const channel = content.channel as Channel;
  const outcome = new Map<string, Exclusion | null>();
  // Serialise per tenant, so parallel sends cannot both spend the last of the allowance.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`allowance:${business.id}`}, 0))`);
  let allowance = await remainingAllowance(tx, business);
  for (let i = 0; i < customerIds.length; i += 500) {
    const ids = customerIds.slice(i, i + 500);
    const [people, consents, cards] = await Promise.all([
      tx.select().from(t.customers).where(and(eq(t.customers.businessId, business.id), inArray(t.customers.id, ids), eq(t.customers.status, "active"), isNull(t.customers.deletedAt))),
      currentConsents(tx, ids),
      tx.select({ m: t.loyaltyMemberships, p: t.loyaltyPrograms, wallet: sql<boolean>`exists (select 1 from wallet_passes w where w.membership_id = ${t.loyaltyMemberships.id} and w.status = 'installed')` })
        .from(t.loyaltyMemberships).innerJoin(t.loyaltyPrograms, eq(t.loyaltyPrograms.id, t.loyaltyMemberships.programId))
        .where(and(inArray(t.loyaltyMemberships.customerId, ids), content.programId ? eq(t.loyaltyMemberships.programId, content.programId) : undefined)).orderBy(sql`${t.loyaltyMemberships.lastStampAt} desc nulls last`),
    ]);
    const values: (typeof t.campaignMessages.$inferInsert)[] = [];
    for (const person of people) {
      const mine = cards.filter((x) => x.m.customerId === person.id);
      const card = channel === "wallet" ? mine.find((x) => x.wallet) : mine[0];
      const recipient = channel === "email" ? person.email : channel === "wallet" ? card?.m.id : person.phone;
      const exclusion: Exclusion | null = consents.get(person.id)?.[channel] !== true ? "no_consent"
        : !recipient ? (channel === "wallet" ? "no_wallet_pass" : "no_address")
        : allowance !== null && allowance <= 0 ? "allowance" : null;
      outcome.set(person.id, exclusion);
      if (exclusion) continue;
      if (allowance !== null) allowance--;
      const fields = {
        customer_name: firstName(person.name), business_name: business.name, reward: card?.p.rewardTitle ?? "", stamps: String(card?.m.currentStamps ?? 0),
        stamps_left: card ? String(Math.max(0, card.p.stampsRequired - card.m.currentStamps)) : "", offer_expires: content.offerExpiresOn ? fmtDate(content.offerExpiresOn, "UTC") : "", card_link: card ? cardUrl(card.m.cardToken) : "",
      };
      values.push({
        businessId: business.id, ...source, customerId: person.id, channel, recipient: recipient!, subject: content.subject && renderTemplate(content.subject, fields), body: renderTemplate(content.body, fields),
        ctaLabel: content.ctaLabel, ctaUrl: content.ctaUrl ?? (content.ctaLabel ? fields.card_link : null), whatsappTemplate: content.whatsappTemplate, trackToken: randomToken(16),
      });
    }
    if (values.length) {
      const rows = await tx.insert(t.campaignMessages).values(values).onConflictDoNothing().returning({ id: t.campaignMessages.id });
      for (const r of rows) await enqueue(tx, "message.send", { messageId: r.id }, { businessId: business.id, maxAttempts: 5 });
    }
  }
  return outcome;
}

export async function recordEvent(ex: Executor, m: { id: string; businessId: string }, type: "sent" | "delivered" | "failed" | "clicked" | "unsubscribed", detail?: string | null, providerEventId?: string) {
  const [row] = await ex.insert(t.campaignEvents).values({ messageId: m.id, businessId: m.businessId, type, detail, providerEventId }).onConflictDoNothing().returning({ id: t.campaignEvents.id });
  return !!row;
}

/** Job handler. A message is claimed before it is sent, so a retry can never send twice on a provider without idempotency keys. */
export async function sendMessage(messageId: string, lastAttempt = false) {
  const [m] = await db().select().from(t.campaignMessages).where(eq(t.campaignMessages.id, messageId));
  if (!m || !["queued", "sending"].includes(m.status)) return;
  const [business] = await db().select().from(t.businesses).where(eq(t.businesses.id, m.businessId));
  const [person] = await db().select().from(t.customers).where(eq(t.customers.id, m.customerId));
  const fail = async (error: string) => db().transaction(async (tx) => {
    await tx.update(t.campaignMessages).set({ status: "failed", error }).where(eq(t.campaignMessages.id, m.id));
    await recordEvent(tx, m, "failed", error);
    await finishExecution(tx, m.executionId, "failed", error);
  });
  // Things may have changed between queueing and sending.
  const consented = (await currentConsents(db(), [m.customerId])).get(m.customerId)?.[m.channel as Channel] === true;
  if (!consented || !person || person.status !== "active" || business!.status !== "active") {
    await db().update(t.campaignMessages).set({ status: "suppressed", error: consented ? "Customer or business is no longer active" : "Consent was withdrawn before sending" }).where(eq(t.campaignMessages.id, m.id));
    return finishExecution(db(), m.executionId, "skipped", "No longer eligible");
  }
  const idempotent = m.channel === "email" || m.channel === "wallet";
  if (m.status === "sending" && !idempotent) return fail("Interrupted while sending. Not retried, to avoid messaging the customer twice.");
  await db().update(t.campaignMessages).set({ status: "sending" }).where(eq(t.campaignMessages.id, m.id));
  const link = m.ctaUrl ? trackUrl(m.trackToken) : null;
  try {
    const result = await dispatch(m, business!, person.name, link);
    await db().transaction(async (tx) => {
      await tx.update(t.campaignMessages).set({ status: "sent", sentAt: new Date(), error: null, ...result }).where(eq(t.campaignMessages.id, m.id));
      await recordEvent(tx, m, "sent");
      await finishExecution(tx, m.executionId, "sent", null);
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof PermanentJobError || lastAttempt) return fail(message);
    // An HTTP error means the provider refused the message, so another attempt is safe. Silence could mean it was sent.
    const ambiguous = !idempotent && !/ returned \d{3}/.test(message);
    if (ambiguous) return fail("The provider did not answer in time. Not retried, to avoid messaging the customer twice.");
    await db().update(t.campaignMessages).set({ status: "queued", error: message }).where(eq(t.campaignMessages.id, m.id));
    throw error;
  }
}
async function dispatch(m: typeof t.campaignMessages.$inferSelect, business: Business, personName: string, link: string | null) {
  if (m.channel === "email") {
    const stop = unsubscribeUrl(m.customerId, "email");
    return sendEmail({
      to: m.recipient, fromName: business.name, idempotencyKey: m.id, headers: { "List-Unsubscribe": `<${stop}/post>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      ...actionEmail({
        subject: m.subject ?? business.name, intro: m.body, label: m.ctaLabel, url: link, from: business.name,
        footerHtml: `You receive this because you agreed to offers from ${escapeHtml(business.name)}. <a href="${stop}" style="color:#56655e">Unsubscribe</a>`, footerText: `Unsubscribe: ${stop}`,
      }),
    });
  }
  const text = [m.body, link].filter(Boolean).join(" ");
  if (m.channel === "sms") return sendSms({ to: m.recipient, body: `${text}\nStop: ${unsubscribeUrl(m.customerId, "sms")}`, statusCallback: `${env().APP_URL}/api/webhooks/twilio` });
  if (m.channel === "whatsapp") return sendWhatsApp({ to: m.recipient, template: m.whatsappTemplate!, params: [firstName(personName), text], locale: "en" });
  // Wallet: the message becomes part of the card, and the wallet platform raises the notification.
  await db().transaction(async (tx) => {
    await tx.update(t.loyaltyMemberships).set({ walletMessage: m.body, version: sql`${t.loyaltyMemberships.version} + 1` }).where(eq(t.loyaltyMemberships.id, m.recipient));
    await enqueue(tx, "wallet.sync", { membershipId: m.recipient }, { businessId: m.businessId, dedupeKey: `wallet:${m.recipient}` });
  });
  return { provider: "wallet", providerMessageId: m.id };
}
async function finishExecution(ex: Executor, executionId: string | null, status: "sent" | "failed" | "skipped", detail: string | null) {
  if (executionId) await ex.update(t.automationExecutions).set({ status, detail, finishedAt: new Date() }).where(eq(t.automationExecutions.id, executionId));
}

/** Applies a verified provider webhook. Status only moves forward: a late "delivered" never overwrites "failed", and replays are ignored. */
export async function applyProviderStatus(input: { provider: string; providerMessageId: string; status: "delivered" | "failed"; detail?: string | null; eventId: string; cost?: { amount: string; currency: string } }) {
  const [m] = await db().select().from(t.campaignMessages).where(and(eq(t.campaignMessages.provider, input.provider), eq(t.campaignMessages.providerMessageId, input.providerMessageId)));
  if (!m) return false;
  await db().transaction(async (tx) => {
    if (!(await recordEvent(tx, m, input.status, input.detail, `${input.provider}:${input.eventId}`))) return;
    await tx.update(t.campaignMessages).set({
      status: input.status, ...(input.status === "delivered" ? { deliveredAt: new Date() } : { error: input.detail ?? "The provider could not deliver this message" }), ...(input.cost && { costAmount: input.cost.amount, costCurrency: input.cost.currency }),
    }).where(and(eq(t.campaignMessages.id, m.id), inArray(t.campaignMessages.status, ["sending", "sent"])));
  });
  return true;
}
export async function trackClick(token: string): Promise<string | null> {
  const [m] = await db().select().from(t.campaignMessages).where(eq(t.campaignMessages.trackToken, token));
  if (!m?.ctaUrl) return null;
  if (!m.clickedAt) {
    await db().update(t.campaignMessages).set({ clickedAt: new Date() }).where(and(eq(t.campaignMessages.id, m.id), isNull(t.campaignMessages.clickedAt)));
    await recordEvent(db(), m, "clicked");
  }
  return m.ctaUrl;
}
