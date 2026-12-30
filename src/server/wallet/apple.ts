import "server-only";
import { createHash } from "node:crypto";
import http2 from "node:http2";
import { zipSync } from "fflate";
import forge from "node-forge";
import sharp from "sharp";
import { firstName, fmtDate, memberCodeDisplay } from "@/lib/format";
import { markSvg, stampStripSvg } from "@/lib/stamps";
import { mac, safeEqual } from "../crypto";
import { env } from "../env";
import { PermanentJobError } from "../jobs/errors";
import { readFileByKey } from "../storage";
import { cardUrl } from "../services/enrollment";
import { qrPayload } from "../services/loyalty";
import type { PassData } from "./data";

export type AppleConfig = { passTypeId: string; teamId: string; certPem: string; keyPem: string; wwdrPem: string };
const b64 = (v: string) => Buffer.from(v, "base64").toString("utf8");

/** null until every credential is present. Nothing in the product offers Apple Wallet before that. */
export function appleConfig(): AppleConfig | null {
  const e = env();
  if (!e.APPLE_PASS_TYPE_ID || !e.APPLE_TEAM_ID || !e.APPLE_PASS_CERT_BASE64 || !e.APPLE_PASS_KEY_BASE64 || !e.APPLE_WWDR_CERT_BASE64) return null;
  let keyPem = b64(e.APPLE_PASS_KEY_BASE64);
  if (e.APPLE_PASS_KEY_PASSPHRASE) {
    const key = forge.pki.decryptRsaPrivateKey(keyPem, e.APPLE_PASS_KEY_PASSPHRASE);
    if (!key) throw new PermanentJobError("The Apple pass key could not be decrypted with APPLE_PASS_KEY_PASSPHRASE.");
    keyPem = forge.pki.privateKeyToPem(key);
  }
  return { passTypeId: e.APPLE_PASS_TYPE_ID, teamId: e.APPLE_TEAM_ID, certPem: b64(e.APPLE_PASS_CERT_BASE64), keyPem, wwdrPem: b64(e.APPLE_WWDR_CERT_BASE64) };
}

/** Derived, so there is no secret per pass to store or leak. */
export const passAuthToken = (serial: string) => mac("apple-pass", serial);
export const validPassAuth = (header: string | null, serial: string) => !!header?.startsWith("ApplePass ") && safeEqual(header.slice(10), passAuthToken(serial));

const rgb = (hex: string) => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;

export function buildPassJson(cfg: AppleConfig, d: PassData, serial: string) {
  const { membership: m, program: p, customer: c, business: b, rewards } = d;
  const field = (key: string, label: string, value: string, changeMessage?: string) => ({ key, label, value, ...(changeMessage && { changeMessage }) });
  return {
    formatVersion: 1, passTypeIdentifier: cfg.passTypeId, teamIdentifier: cfg.teamId, serialNumber: serial, organizationName: b.name, description: `${b.name} loyalty card`, logoText: p.design.title,
    foregroundColor: rgb(p.design.foreground), backgroundColor: rgb(p.design.background), labelColor: rgb(p.design.accent), sharingProhibited: true, ...(d.voided && { voided: true }),
    // Apple only accepts an https web service. Without one (local development) the pass is valid but never updates.
    ...(env().APP_URL.startsWith("https://") && { webServiceURL: `${env().APP_URL}/api/wallet/apple`, authenticationToken: passAuthToken(serial) }),
    barcodes: [{ format: "PKBarcodeFormatQR", message: qrPayload(m.memberCode), messageEncoding: "iso-8859-1", altText: memberCodeDisplay(m.memberCode) }],
    storeCard: {
      headerFields: [field("stamps", "STAMPS", `${m.currentStamps}/${p.stampsRequired}`, "Your card now shows %@ stamps.")],
      secondaryFields: [field("reward", rewards.length ? "REWARD READY" : "REWARD", rewards[0]?.title ?? p.rewardTitle, rewards.length ? "Your reward is ready: %@" : undefined), field("member", "MEMBER", firstName(c.name))],
      auxiliaryFields: p.design.fields.map((f, i) => field(`extra${i}`, f.label.toUpperCase(), f.value)),
      backFields: [
        ...(m.walletMessage ? [field("message", `From ${b.name}`, m.walletMessage, "%@")] : []),
        ...(rewards.length ? [field("ready", "Rewards ready to use", rewards.map((r) => (r.expiresAt ? `${r.title} (until ${fmtDate(r.expiresAt, b.timezone)})` : r.title)).join("\n"))] : []),
        field("how", "How it works", `Collect ${p.stampsRequired} stamps to earn: ${p.rewardTitle}.${p.rewardDescription ? ` ${p.rewardDescription}` : ""}`),
        ...(p.rewardEligibility ? [field("eligibility", "Who can use the reward", p.rewardEligibility)] : []),
        ...(p.terms ? [field("terms", "Terms", p.terms)] : []),
        field("web", "Your card on the web", cardUrl(m.cardToken)),
      ],
    },
  };
}
async function images(d: PassData): Promise<Record<string, Buffer>> {
  const { design, stampsRequired } = d.program;
  const uploaded = design.logoKey ? await readFileByKey(design.logoKey).catch(() => null) : null;
  const png = (svg: string) => sharp(Buffer.from(svg)).png().toBuffer();
  const mark = (n: number) => (uploaded ? sharp(uploaded).resize(n, n, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer() : png(markSvg(n, design.background, design.accent)));
  const logo = (k: number) => (uploaded ? sharp(uploaded).resize(160 * k, 50 * k, { fit: "inside" }).png().toBuffer() : mark(50 * k));
  const strip = (k: number) => png(stampStripSvg(design, d.membership.currentStamps, stampsRequired, 375 * k, 144 * k));
  const names = ["icon.png", "icon@2x.png", "icon@3x.png", "logo.png", "logo@2x.png", "strip.png", "strip@2x.png", "strip@3x.png"];
  const files = await Promise.all([mark(29), mark(58), mark(87), logo(1), logo(2), strip(1), strip(2), strip(3)]);
  return Object.fromEntries(names.map((n, i) => [n, files[i]!]));
}
/** PKCS#7 detached signature over manifest.json, with Apple's WWDR intermediate included, as PassKit requires. */
export function signManifest(manifest: string, cfg: AppleConfig): Buffer {
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(manifest, "utf8");
  const cert = forge.pki.certificateFromPem(cfg.certPem);
  p7.addCertificate(cert);
  p7.addCertificate(forge.pki.certificateFromPem(cfg.wwdrPem));
  p7.addSigner({
    key: forge.pki.privateKeyFromPem(cfg.keyPem) as forge.pki.rsa.PrivateKey, certificate: cert, digestAlgorithm: forge.pki.oids.sha256!,
    authenticatedAttributes: [{ type: forge.pki.oids.contentType!, value: forge.pki.oids.data }, { type: forge.pki.oids.messageDigest! }, { type: forge.pki.oids.signingTime!, value: new Date() as unknown as string }],
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), "binary");
}
export async function buildPkpass(d: PassData, serial: string, cfg = appleConfig()): Promise<Buffer> {
  if (!cfg) throw new PermanentJobError("Apple Wallet is not configured (see WALLET_INTEGRATION.md).");
  const files: Record<string, Buffer> = { "pass.json": Buffer.from(JSON.stringify(buildPassJson(cfg, d, serial))), ...(await images(d)) };
  const manifest = JSON.stringify(Object.fromEntries(Object.entries(files).map(([n, f]) => [n, createHash("sha1").update(f).digest("hex")])));
  const all = { ...files, "manifest.json": Buffer.from(manifest), signature: signManifest(manifest, cfg) };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(all).map(([n, f]) => [n, new Uint8Array(f)])), { level: 6 }));
}

/** Tells devices to fetch the new pass. The push carries no data. Returns tokens Apple says are gone for good. */
export async function pushPassUpdates(pushTokens: string[], cfg = appleConfig(), target: { origin: string; ca?: string } = { origin: "https://api.push.apple.com" }): Promise<{ gone: string[] }> {
  if (!cfg) throw new PermanentJobError("Apple Wallet is not configured (see WALLET_INTEGRATION.md).");
  if (!pushTokens.length) return { gone: [] };
  const client = http2.connect(target.origin, { cert: cfg.certPem, key: cfg.keyPem, ca: target.ca });
  const gone: string[] = [], errors: string[] = [];
  try {
    await new Promise<void>((resolve, reject) => { client.once("connect", () => resolve()); client.once("error", reject); client.setTimeout(15_000, () => reject(new Error("APNs connection timed out"))); });
    client.on("error", () => {}); // surfaced through the individual streams below
    await Promise.all(pushTokens.map((token) => new Promise<void>((resolve) => {
      const req = client.request({ ":method": "POST", ":path": `/3/device/${token}`, "apns-topic": cfg.passTypeId, "apns-push-type": "background", "apns-priority": "5" });
      let status = 0, body = "";
      req.setTimeout(15_000, () => req.close(http2.constants.NGHTTP2_CANCEL));
      req.on("response", (h) => { status = Number(h[":status"]); });
      req.on("data", (chunk) => { body += chunk; });
      req.on("error", (e) => { errors.push(e.message); resolve(); });
      req.on("close", () => {
        if (status === 410 || (status === 400 && body.includes("BadDeviceToken"))) gone.push(token);
        else if (status !== 200) errors.push(`APNs returned ${status || "no response"} ${body}`);
        resolve();
      });
      req.end("{}");
    })));
  } finally { client.close(); }
  if (errors.length) throw new Error(errors[0]);
  return { gone };
}

/** Checks the certificates themselves: present, matching, issued by the supplied WWDR certificate, and in date. */
export function checkAppleConfig(cfg = appleConfig()): { ok: boolean; detail: string } {
  if (!cfg) return { ok: false, detail: "Not configured" };
  try {
    const cert = forge.pki.certificateFromPem(cfg.certPem), wwdr = forge.pki.certificateFromPem(cfg.wwdrPem);
    const key = forge.pki.privateKeyFromPem(cfg.keyPem) as forge.pki.rsa.PrivateKey;
    if ((cert.publicKey as forge.pki.rsa.PublicKey).n.compareTo(key.n) !== 0) return { ok: false, detail: "The private key does not belong to the pass certificate" };
    const uid = cert.subject.attributes.find((a) => a.type === "0.9.2342.19200300.100.1.1")?.value;
    if (uid && uid !== cfg.passTypeId) return { ok: false, detail: `The certificate is for ${uid}, not ${cfg.passTypeId}` };
    if (!wwdr.issued(cert) || !wwdr.verify(cert)) return { ok: false, detail: "The pass certificate was not issued by this WWDR certificate" };
    const expiry = [cert, wwdr].map((c) => c.validity.notAfter).sort((a, b) => a.getTime() - b.getTime())[0]!;
    const days = Math.floor((expiry.getTime() - Date.now()) / 86_400_000);
    return days < 0 ? { ok: false, detail: `A certificate expired on ${expiry.toISOString().slice(0, 10)}` } : { ok: true, detail: `Certificates valid for ${days} more days${days < 30 ? ". Renew soon." : ""}` };
  } catch (e) { return { ok: false, detail: `Certificates could not be read: ${e instanceof Error ? e.message : e}` }; }
}
