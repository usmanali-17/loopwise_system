import { eq, sql } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";
import { zOptional, zOptionalEmail, zOptionalUrl } from "@/lib/validation";
import { db, t } from "../db";

export const contactSettings = z.object({ email: zOptionalEmail, phone: zOptional(40), address: zOptional(200), instagram: zOptionalUrl, linkedin: zOptionalUrl, x: zOptionalUrl, legalName: zOptional(120), jurisdiction: zOptional(120) });
export type ContactSettings = z.output<typeof contactSettings>;
const EMPTY: ContactSettings = { email: null, phone: null, address: null, instagram: null, linkedin: null, x: null, legalName: null, jurisdiction: null };

/** Shown on the public site only once an administrator has entered them. Nothing is invented. */
export const getContact = cache(async (): Promise<ContactSettings> => {
  const [row] = await db().select().from(t.platformSettings).where(eq(t.platformSettings.key, "contact"));
  return { ...EMPTY, ...(row?.value as Partial<ContactSettings> | undefined) };
});
export const saveContact = (value: ContactSettings) => db().insert(t.platformSettings).values({ key: "contact", value }).onConflictDoUpdate({ target: t.platformSettings.key, set: { value, updatedAt: sql`now()` } });
export const getPlans = cache(() => db().select().from(t.subscriptionPlans).orderBy(t.subscriptionPlans.sortOrder));
