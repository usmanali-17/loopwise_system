"use server";
import { cookies } from "next/headers";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { CHANNELS, type Channel } from "@/lib/domain";
import { zBool, zInt, zText, zUuid } from "@/lib/validation";
import { tenantAction, userAction } from "@/server/action";
import { BUSINESS_COOKIE } from "@/server/access";
import { assertCan } from "@/server/tenant";
import { db, t } from "@/server/db";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { branchInput, saveBranch, setBranchActive } from "@/server/services/branches";
import { businessSettings, patchDashboardConfig, segmentSettingsSchema, updateBusiness, updateSegmentSettings } from "@/server/services/businesses";
import * as campaigns from "@/server/services/campaigns";
import * as customers from "@/server/services/customers";
import * as loyalty from "@/server/services/loyalty";
import { createProgram, programInput, setProgramStatus, updateProgram } from "@/server/services/programs";
import { deleteSegment, saveSegment, segmentInput } from "@/server/services/segments";
import * as team from "@/server/services/team";
import { saveLogo } from "@/server/storage";
import type { ActionResult } from "@/lib/action-result";

const id = z.object({ id: zUuid });
const withReason = z.object({ id: zUuid, reason: zText("a reason", 200) });
const nullableId = zUuid.nullable();

/* Check-in */
export const lookupCard = tenantAction("checkin.perform", z.object({ query: zText("a card code, phone or email", 200), branchId: zUuid }), async (ctx, v) => {
  await rateLimit(`lookup:${ctx.userId}`, 120, 60);
  return loyalty.lookupForCheckin(ctx, v.query, v.branchId);
});
export const confirmVisit = tenantAction("checkin.perform", z.object({ token: z.string().max(600), stamps: zInt(1, 10) }), loyalty.confirmVisit);
export const redeemReward = tenantAction("rewards.redeem", z.object({ token: z.string().max(600), rewardId: zUuid }), loyalty.redeemReward);

/* Corrections */
export const adjustStamps = tenantAction("stamps.adjust", z.object({ membershipId: zUuid, delta: zInt(-30, 30), reason: zText("a reason", 200) }), loyalty.adjustStamps);
export const voidVisit = tenantAction("stamps.adjust", withReason, (ctx, v) => loyalty.voidVisit(ctx, { visitId: v.id, reason: v.reason }));
export const cancelReward = tenantAction("rewards.manage", withReason, (ctx, v) => loyalty.cancelReward(ctx, { rewardId: v.id, reason: v.reason }));

/* Programs */
export const saveProgram = tenantAction("programs.manage", z.object({ id: nullableId, program: programInput }), async (ctx, v) => {
  if (!v.id) return createProgram(ctx, v.program);
  await updateProgram(ctx, v.id, v.program);
  return v.id;
});
export const changeProgramStatus = tenantAction("programs.manage", z.object({ id: zUuid, status: z.enum(["active", "paused", "archived"]) }), (ctx, v) => setProgramStatus(ctx, v.id, v.status));

/* Customers */
export const saveCustomer = tenantAction("customers.manage", customers.customerInput.extend({ id: zUuid }), (ctx, { id, ...v }) => customers.updateCustomer(ctx, id, v));
export const addCustomerNote = tenantAction("customers.manage", z.object({ id: zUuid, body: zText("a note", 1000) }), (ctx, v) => customers.addNote(ctx, v.id, v.body));
export const withdrawCustomerConsent = tenantAction("customers.manage", z.object({ id: zUuid, channel: z.enum(Object.keys(CHANNELS) as [Channel, ...Channel[]]) }), (ctx, v) => customers.withdrawConsent(ctx, v.id, v.channel));
export const setCustomerActive = tenantAction("customers.delete", z.object({ id: zUuid, active: z.boolean() }), (ctx, v) => customers.setCustomerActive(ctx, v.id, v.active));
export const eraseCustomer = tenantAction("customers.delete", id, (ctx, v) => customers.eraseCustomer(ctx, v.id));

/* Segments, campaigns, automations */
export const saveCustomSegment = tenantAction("campaigns.manage", z.object({ id: nullableId, segment: segmentInput }), (ctx, v) => saveSegment(ctx, v.id, v.segment));
export const removeSegment = tenantAction("campaigns.manage", id, (ctx, v) => deleteSegment(ctx, v.id));
export const saveCampaign = tenantAction("campaigns.manage", z.object({ id: nullableId, campaign: campaigns.campaignInput }), (ctx, v) => campaigns.saveCampaign(ctx, v.id, v.campaign));
export const previewAudience = tenantAction("campaigns.view", z.object({ segmentKey: z.string().max(64), branchId: nullableId, programId: nullableId, channel: z.string().max(20) }), campaigns.previewAudience);
export const launchCampaign = tenantAction("campaigns.manage", z.object({ id: zUuid, scheduledAt: z.iso.datetime().nullable() }), (ctx, v) => campaigns.launchCampaign(ctx, v.id, v.scheduledAt ? new Date(v.scheduledAt) : null));
export const cancelCampaign = tenantAction("campaigns.manage", id, (ctx, v) => campaigns.cancelCampaign(ctx, v.id));
export const deleteCampaign = tenantAction("campaigns.manage", id, (ctx, v) => campaigns.deleteCampaign(ctx, v.id));
export const saveAutomation = tenantAction("campaigns.manage", z.object({ id: nullableId, automation: campaigns.automationInput }), (ctx, v) => campaigns.saveAutomation(ctx, v.id, v.automation));
export const setAutomationActive = tenantAction("campaigns.manage", z.object({ id: zUuid, active: z.boolean() }), (ctx, v) => campaigns.setAutomationActive(ctx, v.id, v.active));
export const deleteAutomation = tenantAction("campaigns.manage", id, (ctx, v) => campaigns.deleteAutomation(ctx, v.id));

/* Branches and team */
export const saveBranchAction = tenantAction("branches.manage", branchInput.extend({ id: nullableId }), (ctx, { id, ...v }) => saveBranch(ctx, id, v));
export const setBranchActiveAction = tenantAction("branches.manage", z.object({ id: zUuid, active: z.boolean() }), (ctx, v) => setBranchActive(ctx, v.id, v.active));
export const inviteMember = tenantAction("team.manage", team.inviteInput, async (ctx, v) => { await rateLimit(`invite:${ctx.businessId}`, 40, 3600); await team.inviteMember(ctx, v); });
export const revokeInvite = tenantAction("team.manage", id, (ctx, v) => team.revokeInvite(ctx, v.id));
export const updateMember = tenantAction("team.manage", z.object({ id: zUuid, member: team.memberInput }), (ctx, v) => team.updateMember(ctx, v.id, v.member));
export const setMemberActive = tenantAction("team.manage", z.object({ id: zUuid, active: z.boolean() }), (ctx, v) => team.setMemberActive(ctx, v.id, v.active));

/* Settings */
export const saveBusiness = tenantAction("settings.manage", businessSettings, updateBusiness);
export const saveSegmentSettings = tenantAction("settings.manage", segmentSettingsSchema, updateSegmentSettings);
export const saveDashboardRange = tenantAction("settings.manage", z.object({ defaultRange: z.enum(["today", "7d", "30d", "90d"]) }), (ctx, v) => patchDashboardConfig(ctx, v));
export const dismissChecklist = tenantAction("settings.manage", z.object({ dismissed: zBool }), (ctx, v) => patchDashboardConfig(ctx, { checklistDismissed: v.dismissed }));
export const markNotificationsRead = tenantAction("overview.view", z.object({}), async (ctx) => { await db().update(t.notifications).set({ readAt: new Date() }).where(and(eq(t.notifications.businessId, ctx.businessId), isNull(t.notifications.readAt))); });
export const switchBusiness = userAction(id, async (user, v) => {
  const [m] = await db().select({ id: t.businessMembers.id }).from(t.businessMembers).where(and(eq(t.businessMembers.userId, user.id), eq(t.businessMembers.businessId, v.id), eq(t.businessMembers.status, "active")));
  if (!m) throw new AppError("You are not a member of that business.", "forbidden");
  (await cookies()).set(BUSINESS_COOKIE, v.id, { httpOnly: true, sameSite: "lax", secure: env().APP_URL.startsWith("https"), path: "/", maxAge: 31_536_000 });
});
/** Files cannot travel inside a plain object, so uploads take FormData. */
export async function uploadBusinessLogo(form: FormData): Promise<ActionResult<string>> {
  return tenantAction("overview.view", z.object({}), async (ctx) => {
    if (!ctx.permissions.has("programs.manage")) assertCan(ctx, "settings.manage");
    await rateLimit(`upload:${ctx.userId}`, 30, 3600);
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("Choose an image.");
    return saveLogo(ctx.businessId, file);
  })({});
}
