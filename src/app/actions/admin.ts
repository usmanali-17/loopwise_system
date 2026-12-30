"use server";
import { z } from "zod";
import { zOptional, zText, zUuid } from "@/lib/validation";
import { adminAction } from "@/server/action";
import * as admin from "@/server/services/admin";
import { contactSettings, saveContact } from "@/server/services/platform";
import { audit } from "@/server/audit";
import { db } from "@/server/db";

export const setBusinessStatus = adminAction(z.object({ id: zUuid, status: z.enum(["active", "suspended"]), reason: zOptional(300) }), (a, v) => admin.setBusinessStatus(a, v.id, v.status, v.reason));
export const updateSubscription = adminAction(admin.subscriptionInput.safeExtend({ id: zUuid }), (a, { id, ...v }) => admin.updateSubscription(a, id, v));
export const updatePlan = adminAction(admin.planInput.extend({ key: z.string().max(40) }), (a, { key, ...v }) => admin.updatePlan(a, key, v));
export const setUserDisabled = adminAction(z.object({ id: z.string().max(64), disabled: z.boolean() }), (a, v) => admin.setUserDisabled(a, v.id, v.disabled));
export const retryJob = adminAction(z.object({ id: zUuid }), (a, v) => admin.retryJob(a, v.id));
export const checkIntegrationsNow = adminAction(z.object({}), () => admin.requestIntegrationCheck());
export const startSupport = adminAction(z.object({ id: zUuid, reason: zText("a reason", 200) }), (a, v) => admin.startSupport(a, v.id, v.reason));
export const endSupport = adminAction(z.object({}), (a) => admin.endSupport(a));
export const setLeadStatus = adminAction(z.object({ id: zUuid, status: z.enum(["new", "contacted", "closed"]) }), (a, v) => admin.setLeadStatus(a, v.id, v.status));
export const saveContactSettings = adminAction(contactSettings, async (a, v) => { await saveContact(v); await audit(db(), { actorUserId: a.id, actorType: "support", action: "platform.contact_updated" }); });
