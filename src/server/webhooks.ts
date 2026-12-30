import { createHmac } from "node:crypto";
import { safeEqual } from "./crypto";

/** Standard Webhooks / Svix scheme used by Resend. */
export function verifySvix(secret: string, h: Headers, body: string, now = Date.now()) {
  const id = h.get("svix-id"), ts = h.get("svix-timestamp"), sigs = h.get("svix-signature");
  if (!id || !ts || !sigs || Math.abs(now / 1000 - Number(ts)) > 300) return false;
  const expected = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${body}`).digest("base64");
  return sigs.split(" ").some((s) => s.startsWith("v1,") && safeEqual(s.slice(3), expected));
}
export const verifyMeta = (secret: string, header: string | null, body: string) => !!header && safeEqual(header, `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`);
export function verifyTwilio(token: string, header: string | null, url: string, params: URLSearchParams) {
  const data = url + [...params.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => k + v).join("");
  return !!header && safeEqual(header, createHmac("sha1", token).update(data).digest("base64"));
}
