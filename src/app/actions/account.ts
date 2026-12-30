"use server";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { zText } from "@/lib/validation";
import type { ActionResult } from "@/lib/action-result";
import { userAction } from "@/server/action";
import { auth } from "@/server/auth";
import { db, t } from "@/server/db";
import { AppError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { completeOnboarding, saveDraftStep } from "@/server/services/businesses";
import { acceptInvite } from "@/server/services/team";
import { saveLogo } from "@/server/storage";

export const saveOnboardingStep = userAction(z.object({ step: z.number().int().min(1).max(4), data: z.record(z.string(), z.unknown()) }), (user, v) => saveDraftStep(user.id, v.step, v.data));
export const finishOnboarding = userAction(z.object({}), (user) => {
  if (user.platformRole === "super_admin") throw new AppError("Platform administrators cannot own a business.", "forbidden");
  return completeOnboarding(user);
});
export async function uploadOnboardingLogo(form: FormData): Promise<ActionResult<string>> {
  return userAction(z.object({}), async (user) => {
    await rateLimit(`upload:${user.id}`, 30, 3600);
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("Choose an image.");
    return saveLogo(user.id, file);
  })({});
}
export const acceptInvitation = userAction(z.object({ token: z.string().min(20).max(100) }), (user, v) => acceptInvite(user, v.token));
export const updateProfile = userAction(z.object({ name: zText("your name", 100), phone: z.string().trim().max(30) }), async (user, v) => { await db().update(t.users).set({ name: v.name, phone: v.phone || null }).where(eq(t.users.id, user.id)); });
export const changePassword = userAction(z.object({ currentPassword: z.string().min(1, "Enter your current password."), newPassword: z.string().min(10, "Use at least 10 characters.").max(128) }), async (user, v) => {
  await rateLimit(`password:${user.id}`, 10, 3600);
  try { await auth().api.changePassword({ headers: await headers(), body: { ...v, revokeOtherSessions: true } }); } catch { throw new AppError("Your current password is not correct."); }
});
export const signOutEverywhere = userAction(z.object({}), async () => { await auth().api.revokeOtherSessions({ headers: await headers() }); });
export const resendVerification = userAction(z.object({}), async (user) => {
  if (user.emailVerified) throw new AppError("Your email is already confirmed.");
  await rateLimit(`verify:${user.id}`, 5, 3600);
  await auth().api.sendVerificationEmail({ body: { email: user.email, callbackURL: "/app" } });
});
