import "server-only";
import { importPKCS8, SignJWT } from "jose";
import { memberCodeDisplay } from "@/lib/format";
import { mac } from "../crypto";
import { env } from "../env";
import { PermanentJobError } from "../jobs/errors";
import { cardUrl } from "../services/enrollment";
import { qrPayload } from "../services/loyalty";
import type { PassData } from "./data";

const API = "https://walletobjects.googleapis.com/walletobjects/v1";
export type GoogleConfig = { issuerId: string; email: string; privateKey: string };

export function googleConfig(): GoogleConfig | null {
  const e = env();
  if (!e.GOOGLE_WALLET_ISSUER_ID || !e.GOOGLE_WALLET_SERVICE_ACCOUNT_BASE64) return null;
  const sa = JSON.parse(Buffer.from(e.GOOGLE_WALLET_SERVICE_ACCOUNT_BASE64, "base64").toString("utf8")) as { client_email: string; private_key: string };
  return { issuerId: e.GOOGLE_WALLET_ISSUER_ID, email: sa.client_email, privateKey: sa.private_key };
}
export const classId = (cfg: GoogleConfig, programId: string) => `${cfg.issuerId}.program_${programId}`;
export const objectId = (cfg: GoogleConfig, membershipId: string) => `${cfg.issuerId}.member_${membershipId}`;

/** Google fetches images itself, so they need public URLs. The signature stops anyone enumerating cards. */
export const stripPath = (membershipId: string, version: number) => `/api/wallet/strip/${membershipId}/${version}/${mac("strip", `${membershipId}:${version}`)}`;
const image = (path: string, label: string) => ({ sourceUri: { uri: `${env().APP_URL}${path}` }, contentDescription: { defaultValue: { language: "en", value: label } } });

export function buildClass(cfg: GoogleConfig, d: Pick<PassData, "program" | "business">) {
  const { program: p, business: b } = d;
  return {
    id: classId(cfg, p.id), issuerName: b.name, programName: p.design.title, programLogo: image(p.design.logoKey ? `/api/files/${p.design.logoKey}` : `/api/wallet/mark/${p.id}`, `${b.name} logo`),
    hexBackgroundColor: p.design.background, countryCode: b.country, reviewStatus: "UNDER_REVIEW", multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
    ...(b.website && { homepageUri: { uri: b.website, description: b.name } }),
  };
}
export function buildObject(cfg: GoogleConfig, d: PassData) {
  const { membership: m, program: p, customer: c, business: b, rewards } = d;
  return {
    id: objectId(cfg, m.id), classId: classId(cfg, p.id), state: d.voided ? "INACTIVE" : "ACTIVE", accountId: memberCodeDisplay(m.memberCode), accountName: c.name,
    barcode: { type: "QR_CODE", value: qrPayload(m.memberCode), alternateText: memberCodeDisplay(m.memberCode) },
    loyaltyPoints: { label: "Stamps", balance: { string: `${m.currentStamps}/${p.stampsRequired}` } },
    ...(rewards.length > 0 && { secondaryLoyaltyPoints: { label: "Rewards ready", balance: { int: rewards.length } } }),
    heroImage: image(stripPath(m.id, m.version), `${m.currentStamps} of ${p.stampsRequired} stamps`),
    textModulesData: [
      { id: "reward", header: rewards.length ? "Reward ready" : "Reward", body: rewards[0]?.title ?? p.rewardTitle },
      ...p.design.fields.map((f, i) => ({ id: `extra${i}`, header: f.label, body: f.value })),
      ...(m.walletMessage ? [{ id: "message", header: `From ${b.name}`, body: m.walletMessage }] : []),
      ...(p.terms ? [{ id: "terms", header: "Terms", body: p.terms }] : []),
    ],
    linksModuleData: { uris: [{ id: "web", uri: cardUrl(m.cardToken), description: "Your card on the web" }] },
  };
}

let token: { value: string; expires: number; email: string } | undefined;
async function accessToken(cfg: GoogleConfig) {
  if (token && token.email === cfg.email && token.expires > Date.now() + 60_000) return token.value;
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/wallet_object.issuer" }).setProtectedHeader({ alg: "RS256" }).setIssuer(cfg.email).setAudience("https://oauth2.googleapis.com/token").setIssuedAt().setExpirationTime("1h").sign(await importPKCS8(cfg.privateKey, "RS256"));
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", signal: AbortSignal.timeout(10_000), body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!res.ok) throw new Error(`Google token endpoint returned ${res.status}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: j.access_token, expires: Date.now() + j.expires_in * 1000, email: cfg.email };
  return token.value;
}
async function call(cfg: GoogleConfig, method: string, path: string, body?: unknown) {
  const res = await fetch(`${API}${path}`, { method, signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${await accessToken(cfg)}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (res.ok) return { status: res.status, json: (await res.json()) as Record<string, unknown> };
  if (res.status === 404 || res.status === 409) return { status: res.status, json: {} as Record<string, unknown> };
  const message = `Google Wallet returned ${res.status}: ${(await res.text()).slice(0, 300)}`;
  throw res.status >= 400 && res.status < 500 && ![401, 408, 429].includes(res.status) ? new PermanentJobError(message) : new Error(message);
}
async function upsert(cfg: GoogleConfig, kind: "loyaltyClass" | "loyaltyObject", resource: { id: string }) {
  const patched = await call(cfg, "PATCH", `/${kind}/${resource.id}`, resource);
  if (patched.status !== 404) return patched.json;
  const created = await call(cfg, "POST", `/${kind}`, resource);
  return created.status === 409 ? (await call(cfg, "PATCH", `/${kind}/${resource.id}`, resource)).json : created.json;
}
const need = (cfg: GoogleConfig | null) => { if (!cfg) throw new PermanentJobError("Google Wallet is not configured (see WALLET_INTEGRATION.md)."); return cfg; };

export async function upsertGoogleClass(d: Pick<PassData, "program" | "business">, cfg = googleConfig()) { await upsert(need(cfg), "loyaltyClass", buildClass(need(cfg), d)); }
/** Google reports hasUsers once the card sits in someone's wallet. */
export async function upsertGoogleObject(d: PassData, cfg = googleConfig()) { return { saved: (await upsert(need(cfg), "loyaltyObject", buildObject(need(cfg), d))).hasUsers === true }; }
export async function notifyGoogleObject(d: PassData, messageId: string, cfg = googleConfig()) {
  await call(need(cfg), "POST", `/loyaltyObject/${objectId(need(cfg), d.membership.id)}/addMessage`, { message: { id: messageId, header: d.business.name, body: d.membership.walletMessage, messageType: "TEXT_AND_NOTIFY" } });
}
/** The object already exists on Google's side, so the link only refers to it and stays short. */
export async function saveLink(d: PassData, cfg = googleConfig()) {
  const c = need(cfg);
  const jwt = await new SignJWT({ typ: "savetowallet", origins: [env().APP_URL], payload: { loyaltyObjects: [{ id: objectId(c, d.membership.id), classId: classId(c, d.program.id) }] } })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" }).setIssuer(c.email).setAudience("google").setIssuedAt().sign(await importPKCS8(c.privateKey, "RS256"));
  return `https://pay.google.com/gp/v/save/${jwt}`;
}
export async function checkGoogleConfig(): Promise<{ ok: boolean; detail: string }> {
  try {
    const cfg = googleConfig();
    if (!cfg) return { ok: false, detail: "Not configured" };
    await call(cfg, "GET", `/loyaltyClass?issuerId=${encodeURIComponent(cfg.issuerId)}&maxResults=1`);
    return { ok: true, detail: `Issuer ${cfg.issuerId} answered` };
  } catch (e) { return { ok: false, detail: e instanceof Error ? e.message : String(e) }; }
}
