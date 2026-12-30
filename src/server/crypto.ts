import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "./env";

export const randomToken = (bytes = 24) => randomBytes(bytes).toString("base64url");
export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

// No I, L, O, U, 0 or 1, so a code survives being read aloud across a counter.
const ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
export const randomCode = (length: number) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
/** Keyed per purpose, so a token minted for one feature can never be replayed against another. */
export const mac = (purpose: string, value: string) => createHmac("sha256", `${env().APP_SECRET}:${purpose}`).update(value).digest("base64url");

export function signToken(purpose: string, payload: Record<string, unknown>, ttlSeconds?: number) {
  const body = Buffer.from(JSON.stringify(ttlSeconds ? { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds } : payload)).toString("base64url");
  return `${body}.${mac(purpose, body)}`;
}
export function verifyToken<T>(purpose: string, token: string): T | null {
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined || !safeEqual(sig, mac(purpose, body))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as T & { exp?: number };
    return payload.exp && payload.exp < Date.now() / 1000 ? null : payload;
  } catch { return null; }
}
