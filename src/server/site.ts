import type { Capabilities } from "@/content/site";
import { channelReady } from "./messaging/providers";
import { getContact, getPlans } from "./services/platform";
import { appleConfig } from "./wallet/apple";
import { googleConfig } from "./wallet/google";

/** Public pages are cached for five minutes. A build without a database gets the fallback; at runtime an error keeps the last good page. */
const read = <T>(fn: () => PromiseLike<T>, fallback: T): Promise<T> => Promise.resolve().then(fn).catch((e) => { if (process.env.NEXT_PHASE === "phase-production-build") return fallback; throw e; });
export const siteContact = () => read(getContact, { email: null, phone: null, address: null, instagram: null, linkedin: null, x: null, legalName: null, jurisdiction: null });
export const sitePlans = () => read(async () => (await getPlans()).filter((p) => p.isPublic), []);
export const siteCapabilities = (): Promise<Capabilities> => read(async () => ({ apple: !!appleConfig(), google: !!googleConfig(), whatsapp: channelReady("whatsapp"), sms: channelReady("sms") }), { apple: false, google: false, whatsapp: false, sms: false });
