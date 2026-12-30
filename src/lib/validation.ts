import { z } from "zod";
import { COUNTRIES } from "./domain";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
export const zText = (label: string, max = 120) => z.string({ error: `Enter ${label}.` }).trim().min(1, `Enter ${label}.`).max(max, `Keep this under ${max} characters.`);
export const zOptional = (max = 500) => z.preprocess((v) => blank(v) ?? null, z.string().trim().max(max, `Keep this under ${max} characters.`).nullable());
export const zEmail = z.string({ error: "Enter an email address." }).trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(200));
export const zOptionalEmail = z.preprocess((v) => blank(v) ?? null, zEmail.nullable());
export const zOptionalInt = (min: number, max: number) => z.preprocess((v) => blank(v) ?? null, z.coerce.number().int().min(min, `Enter ${min} or more.`).max(max, `Enter ${max} or less.`).nullable());
export const zInt = (min: number, max: number) => z.coerce.number({ error: "Enter a number." }).int("Enter a whole number.").min(min, `Enter ${min} or more.`).max(max, `Enter ${max} or less.`);
export const zBool = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());
export const zUuid = z.uuid("That item was not found.");
export const zOptionalUuid = z.preprocess((v) => blank(v) ?? null, zUuid.nullable());
export const zHex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #0E3B2E.");
export const zOptionalUrl = z.preprocess((v) => {
  const s = blank(v) ?? null;
  return typeof s === "string" && !/^[a-z]+:/i.test(s) ? `https://${s.trim()}` : s;
}, z.url({ protocol: /^https?$/, error: "Enter a valid web address." }).max(500).nullable());
export const zOptionalDate = z.preprocess((v) => blank(v) ?? null, z.iso.date("Enter a valid date.").nullable());

/** Normalises to E.164. Numbers typed the local way (0300 1234567) take the business's country code. */
export function normalizePhone(raw: string, country: string): string | null {
  const dial = COUNTRIES.find((c) => c.code === country)?.dial ?? "92";
  const cleaned = raw.replace(/[\s().-]/g, "");
  if (!/^\+?\d+$/.test(cleaned)) return null;
  let digits = cleaned.replace(/^\+/, "");
  if (!cleaned.startsWith("+")) {
    if (digits.startsWith("00")) digits = digits.slice(2);
    else if (digits.startsWith("0")) digits = dial + digits.slice(1);
    else if (!digits.startsWith(dial) || digits.length <= 10) digits = dial + digits;
  }
  return digits.length >= 9 && digits.length <= 15 && !digits.startsWith("0") ? `+${digits}` : null;
}
