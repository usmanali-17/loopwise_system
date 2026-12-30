import type { Options } from "@/components/app/message-fields";
import type { TenantCtx } from "./access";
import { channelReady } from "./messaging/providers";
import { myBranches } from "./services/branches";
import { programOptions } from "./services/programs";
import { segmentOptions } from "./services/segments";

export async function messageOptions(ctx: TenantCtx): Promise<Options> {
  const [segments, branches, programs] = await Promise.all([segmentOptions(ctx), myBranches(ctx, false), programOptions(ctx)]);
  return { segments, branches, programs, business: ctx.business.name, ready: { email: channelReady("email"), whatsapp: channelReady("whatsapp"), sms: channelReady("sms"), wallet: channelReady("wallet") } };
}
export const BLANK = { segmentKey: "all", branchId: null, programId: null, channel: "email", subject: "", body: "", ctaLabel: null, ctaUrl: null, whatsappTemplate: null };
