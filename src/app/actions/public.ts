"use server";
import { cookies } from "next/headers";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { zBool, zOptionalDate, zOptionalEmail, zOptionalUuid, zText } from "@/lib/validation";
import { publicAction } from "@/server/action";
import { audit } from "@/server/audit";
import { db, t } from "@/server/db";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { createLead, leadInput } from "@/server/services/admin";
import { recordConsent } from "@/server/services/customers";
import { MARKETING_WORDING, enroll, getCard } from "@/server/services/enrollment";
import { unsubscribe } from "@/server/services/messages";

/** `company_url` is hidden from people. Only a bot fills it in. */
export const submitLead = publicAction(leadInput.extend({ company_url: z.string().optional() }), async ({ company_url, ...v }, ip) => {
  await rateLimit(`lead:${ip}`, 5, 3600);
  if (!company_url) await createLead(v);
});
const enrollment = z.object({
  code: z.string().max(20), branchId: zOptionalUuid, name: zText("your name", 100), phone: zText("your phone number", 30), email: zOptionalEmail, birthday: zOptionalDate,
  privacy: zBool.refine(Boolean, "You need to agree to this to get a card."), consentEmail: zBool, consentSms: zBool, consentWhatsapp: zBool, consentWallet: zBool,
});
export const enrollCustomer = publicAction(enrollment, async (v, ip) => {
  await rateLimit(`enroll:${ip}`, 60, 3600); // a whole cafe can share one address
  await rateLimit(`enroll:${v.code}:${v.phone.replace(/\D/g, "").slice(-9)}`, 5, 3600);
  const res = await enroll({ ...v, consents: { email: v.consentEmail, sms: v.consentSms, whatsapp: v.consentWhatsapp, wallet: v.consentWallet } });
  if (res.kind === "created") (await cookies()).set(`lw_card_${v.code.toUpperCase()}`, res.cardToken, { httpOnly: true, sameSite: "lax", secure: env().APP_URL.startsWith("https"), path: "/e", maxAge: 31_536_000 });
  return res;
});
const channel = z.enum(["email", "sms", "whatsapp", "wallet"]);
async function cardOwner(token: string, ip: string) {
  await rateLimit(`card:${ip}`, 60, 600);
  const card = await getCard(token);
  if (!card) throw new AppError("This card was not found.", "not_found");
  return card;
}
/** The card link is the customer's own key, so they can change their choices here at any time. */
export const setMyConsent = publicAction(z.object({ token: z.string().max(80), channel, granted: z.boolean() }), async (v, ip) => {
  const { customer } = await cardOwner(v.token, ip);
  await recordConsent(db(), { businessId: customer.businessId, customerId: customer.id, channel: v.channel, granted: v.granted, source: "customer", wording: MARKETING_WORDING });
});
export const requestMyDeletion = publicAction(z.object({ token: z.string().max(80) }), async (v, ip) => {
  const { customer } = await cardOwner(v.token, ip);
  await db().transaction(async (tx) => {
    const [row] = await tx.update(t.customers).set({ deletionRequestedAt: new Date() }).where(and(eq(t.customers.id, customer.id), isNull(t.customers.deletionRequestedAt))).returning();
    if (!row) return;
    await tx.insert(t.notifications).values({ businessId: customer.businessId, type: "customer.deletion_requested", title: "A customer asked to be deleted", body: `${customer.name} asked for their details to be erased.`, href: `/app/customers/${customer.id}` });
    await audit(tx, { businessId: customer.businessId, actorType: "customer", action: "customer.deletion_requested", entityType: "customer", entityId: customer.id });
  });
});
export const confirmUnsubscribe = publicAction(z.object({ token: z.string().max(600) }), async (v) => {
  if (!(await unsubscribe(v.token))) throw new AppError("This link is no longer valid.", "not_found");
});
