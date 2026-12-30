import { execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import http2 from "node:http2";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { unzipSync } from "fflate";
import { decodeJwt } from "jose";
import forge from "node-forge";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as listUpdated } from "@/app/api/wallet/apple/v1/devices/[deviceId]/registrations/[passType]/route";
import { DELETE as unregister, POST as register } from "@/app/api/wallet/apple/v1/devices/[deviceId]/registrations/[passType]/[serial]/route";
import { GET as fetchPass } from "@/app/api/wallet/apple/v1/passes/[passType]/[serial]/route";
import { db, t } from "@/server/db";
import { resetEnv } from "@/server/env";
import { processJobs } from "@/server/jobs/runner";
import { appleConfig, checkAppleConfig, passAuthToken, pushPassUpdates } from "@/server/wallet/apple";
import { issueApplePass, issueGoogleLink, syncMembership } from "@/server/wallet/sync";
import { addCustomer, makeBusiness, stamp } from "../helpers";

const PASS_TYPE = "pass.com.example.loopwise";
/** A throwaway authority standing in for Apple's WWDR. It proves the signing code; it is not a pass a real iPhone accepts. */
function issue(cn: string, signer?: { cert: forge.pki.Certificate; key: forge.pki.rsa.PrivateKey }, opts: { uid?: string; ca?: boolean; days?: number; host?: boolean } = {}) {
  const keys = forge.pki.rsa.generateKeyPair(2048), cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey; cert.serialNumber = `0${Math.floor(Math.random() * 1e8)}`;
  cert.validity.notBefore = new Date(Date.now() - 86_400_000); cert.validity.notAfter = new Date(Date.now() + (opts.days ?? 300) * 86_400_000);
  const subject = [{ name: "commonName", value: cn }, ...(opts.uid ? [{ type: "0.9.2342.19200300.100.1.1", value: opts.uid }] : [])] as forge.pki.CertificateField[];
  cert.setSubject(subject); cert.setIssuer(signer ? signer.cert.subject.attributes : subject);
  cert.setExtensions([{ name: "basicConstraints", cA: !!opts.ca }, ...(opts.host ? [{ name: "subjectAltName", altNames: [{ type: 2, value: "localhost" }] }] : [])]);
  cert.sign(signer?.key ?? keys.privateKey, forge.md.sha256.create());
  return { cert, key: keys.privateKey, certPem: forge.pki.certificateToPem(cert), keyPem: forge.pki.privateKeyToPem(keys.privateKey) };
}
const enc = (s: string) => Buffer.from(s).toString("base64");
let ca: ReturnType<typeof issue>, leaf: ReturnType<typeof issue>;
beforeAll(() => { ca = issue("Test WWDR", undefined, { ca: true }); leaf = issue("Test pass", ca, { uid: PASS_TYPE }); });

const APPLE = () => Object.assign(process.env, { APP_URL: "https://loopwise.test", APPLE_PASS_TYPE_ID: PASS_TYPE, APPLE_TEAM_ID: "TEAM123456", APPLE_PASS_CERT_BASE64: enc(leaf.certPem), APPLE_PASS_KEY_BASE64: enc(leaf.keyPem), APPLE_WWDR_CERT_BASE64: enc(ca.certPem) });
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const GOOGLE = () => Object.assign(process.env, { APP_URL: "https://loopwise.test", GOOGLE_WALLET_ISSUER_ID: "3388000", GOOGLE_WALLET_SERVICE_ACCOUNT_BASE64: enc(JSON.stringify({ client_email: "svc@test.iam", private_key: rsa.privateKey })) });
const clean = () => { for (const k of Object.keys(process.env)) if (k.startsWith("APPLE_") || k.startsWith("GOOGLE_")) delete process.env[k]; process.env.APP_URL = "http://localhost:3000"; resetEnv(); };
afterEach(() => { vi.unstubAllGlobals(); clean(); });

describe("Apple Wallet", () => {
  it("offers nothing without credentials", async () => {
    expect(appleConfig()).toBeNull();
    expect(checkAppleConfig()).toEqual({ ok: false, detail: "Not configured" });
    const { ctx, program } = await makeBusiness();
    await expect(issueApplePass((await addCustomer(ctx, program.id)).membership.id)).rejects.toThrow(/not configured/);
  });

  it("produces a complete pass whose signature OpenSSL accepts", async () => {
    APPLE(); resetEnv();
    const { ctx, program, branch } = await makeBusiness();
    const { membership: m } = await addCustomer(ctx, program.id, { name: "Ayesha Khan" });
    await stamp(ctx, m.memberCode, branch.id);
    const files = unzipSync(new Uint8Array((await issueApplePass(m.id))!));
    const manifest = JSON.parse(Buffer.from(files["manifest.json"]!).toString()) as Record<string, string>;
    expect(Object.keys(manifest).sort()).toEqual(["icon.png", "icon@2x.png", "icon@3x.png", "logo.png", "logo@2x.png", "pass.json", "strip.png", "strip@2x.png", "strip@3x.png"]);
    for (const [name, sha] of Object.entries(manifest)) expect(createHash("sha1").update(files[name]!).digest("hex")).toBe(sha);
    const pass = JSON.parse(Buffer.from(files["pass.json"]!).toString());
    expect(pass).toMatchObject({ passTypeIdentifier: PASS_TYPE, webServiceURL: "https://loopwise.test/api/wallet/apple", barcodes: [{ message: `LW:${m.memberCode}` }], storeCard: { headerFields: [{ value: "1/3" }] } });
    expect(await sharp(files["strip@2x.png"]!).metadata()).toMatchObject({ width: 750, height: 288, format: "png" });
    const dir = mkdtempSync(path.join(tmpdir(), "lw-pass-"));
    const f = (n: string, d: string | Uint8Array) => { writeFileSync(path.join(dir, n), d); return path.join(dir, n); };
    const args = (manifestFile: string) => ["smime", "-verify", "-inform", "DER", "-in", f("sig", files.signature!), "-content", manifestFile, "-CAfile", f("ca.pem", ca.certPem), "-purpose", "any"];
    expect(() => execFileSync("openssl", args(f("manifest", files["manifest.json"]!)), { stdio: "pipe" })).not.toThrow();
    expect(() => execFileSync("openssl", args(f("tampered", "{}")), { stdio: "pipe" })).toThrow();
  });

  it("keeps one serial per card and follows the device registration protocol", async () => {
    APPLE(); resetEnv();
    const { ctx, program, branch } = await makeBusiness();
    const { membership: m } = await addCustomer(ctx, program.id);
    await issueApplePass(m.id); await issueApplePass(m.id);
    const passes = await db().select().from(t.walletPasses).where(eq(t.walletPasses.membershipId, m.id));
    expect(passes).toHaveLength(1);
    const serial = passes[0]!.serial, params = Promise.resolve({ deviceId: "device-1", passType: PASS_TYPE, serial });
    const req = (method: string, auth = passAuthToken(serial), body?: unknown) => new Request("https://loopwise.test/x", { method, headers: { authorization: `ApplePass ${auth}` }, body: body ? JSON.stringify(body) : undefined });
    const token = { pushToken: "ab".repeat(32) };
    expect((await register(req("POST", "wrong", token), { params })).status).toBe(401);
    expect((await register(req("POST", undefined, { pushToken: "../x" }), { params })).status).toBe(400);
    expect((await register(req("POST", undefined, token), { params })).status).toBe(201);
    expect((await register(req("POST", undefined, token), { params })).status).toBe(200);
    const first = (await (await listUpdated(new Request("https://loopwise.test/x"), { params })).json()) as { serialNumbers: string[]; lastUpdated: string };
    expect(first.serialNumbers).toEqual([serial]);
    const since = () => listUpdated(new Request(`https://loopwise.test/x?passesUpdatedSince=${first.lastUpdated}`), { params });
    expect((await since()).status).toBe(204);
    await new Promise((r) => setTimeout(r, 5));
    await stamp(ctx, m.memberCode, branch.id);
    expect((await since()).status).toBe(200);
    expect((await fetchPass(req("GET", "wrong"), { params })).status).toBe(401);
    const latest = await fetchPass(req("GET"), { params });
    const files = unzipSync(new Uint8Array(await latest.arrayBuffer()));
    expect(JSON.parse(Buffer.from(files["pass.json"]!).toString()).storeCard.headerFields[0].value).toBe("1/3");
    expect((await unregister(req("DELETE"), { params })).status).toBe(200);
    expect((await db().select().from(t.walletPasses).where(eq(t.walletPasses.id, passes[0]!.id)))[0]!.status).toBe("removed");
  });

  it("detects wrong, mismatched and expired credentials", () => {
    const base = { passTypeId: PASS_TYPE, teamId: "T", certPem: leaf.certPem, keyPem: leaf.keyPem, wwdrPem: ca.certPem };
    expect(checkAppleConfig(base).ok).toBe(true);
    expect(checkAppleConfig({ ...base, keyPem: ca.keyPem }).detail).toMatch(/does not belong/);
    expect(checkAppleConfig({ ...base, passTypeId: "pass.other" }).detail).toMatch(/not pass.other/);
    expect(checkAppleConfig({ ...base, wwdrPem: issue("Other CA", undefined, { ca: true }).certPem }).detail).toMatch(/not issued/);
    const old = issue("Old", ca, { uid: PASS_TYPE, days: -0.5 });
    expect(checkAppleConfig({ ...base, certPem: old.certPem, keyPem: old.keyPem }).detail).toMatch(/expired/);
    expect(checkAppleConfig({ ...base, certPem: "garbage" }).detail).toMatch(/could not be read/);
  });

  describe("push", () => {
    let server: http2.Http2SecureServer; const seen: http2.IncomingHttpHeaders[] = [];
    beforeAll(async () => {
      const host = issue("localhost", ca, { host: true });
      server = http2.createSecureServer({ cert: host.certPem, key: host.keyPem, ca: ca.certPem, requestCert: true, rejectUnauthorized: true });
      server.on("stream", (s, h) => { seen.push(h); s.respond({ ":status": h[":path"]!.endsWith("gone") ? 410 : h[":path"]!.endsWith("down") ? 503 : 200 }); s.end(); });
      await new Promise<void>((r) => { server.listen(0, () => r()); });
    });
    afterAll(() => { server.close(); });
    it("authenticates with the pass certificate, reports dead tokens and surfaces outages", async () => {
      const cfg = { passTypeId: PASS_TYPE, teamId: "T", certPem: leaf.certPem, keyPem: leaf.keyPem, wwdrPem: ca.certPem };
      const target = { origin: `https://localhost:${(server.address() as AddressInfo).port}`, ca: ca.certPem };
      expect(await pushPassUpdates(["ok", "gone"], cfg, target)).toEqual({ gone: ["gone"] });
      expect(seen[0]).toMatchObject({ "apns-topic": PASS_TYPE });
      await expect(pushPassUpdates(["down"], cfg, target)).rejects.toThrow(/503/);
    });
  });
});

describe("Google Wallet", () => {
  type Call = { method: string; url: string; body: Record<string, unknown> };
  function mockGoogle(opts: { fail?: () => number | null } = {}) {
    const calls: Call[] = [], store = new Map<string, Record<string, unknown>>();
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      if (url.includes("oauth2")) return Response.json({ access_token: "at", expires_in: 3600 });
      const status = opts.fail?.();
      if (status) return new Response("nope", { status });
      const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      calls.push({ method: init.method!, url, body });
      const id = decodeURIComponent(url.split("/").at(-1)!);
      if (init.method === "PATCH") { if (!store.has(id)) return new Response("", { status: 404 }); store.set(id, body); return Response.json({ ...body, hasUsers: true }); }
      store.set(String(body.id), body); return Response.json(body);
    });
    return { calls, store };
  }
  it("creates the class and the customer's own object, then returns a signed save link", async () => {
    GOOGLE(); resetEnv();
    const g = mockGoogle();
    const { ctx, program } = await makeBusiness();
    const a = await addCustomer(ctx, program.id), b = await addCustomer(ctx, program.id);
    const link = (await issueGoogleLink(a.membership.id))!; await issueGoogleLink(b.membership.id);
    expect([...g.store.keys()].filter((k) => k.includes("member_"))).toHaveLength(2);
    expect(link).toMatch(/^https:\/\/pay\.google\.com\/gp\/v\/save\//);
    expect(link.length).toBeLessThan(1800);
    expect(decodeJwt(link.split("/save/")[1]!)).toMatchObject({ aud: "google", typ: "savetowallet", payload: { loyaltyObjects: [{ id: `3388000.member_${a.membership.id}` }] } });
    expect(g.store.get(`3388000.program_${program.id}`)).toMatchObject({ reviewStatus: "UNDER_REVIEW", issuerName: "Test Cafe" });
  });
  it("updates the pass after a stamp, retries an outage, and records the error meanwhile", async () => {
    GOOGLE(); resetEnv();
    let down = false;
    const g = mockGoogle({ fail: () => (down ? 503 : null) });
    const { ctx, program, branch } = await makeBusiness();
    const { membership: m } = await addCustomer(ctx, program.id);
    await issueGoogleLink(m.id);
    down = true;
    await stamp(ctx, m.memberCode, branch.id);
    await processJobs();
    const pass = async () => (await db().select().from(t.walletPasses).where(eq(t.walletPasses.membershipId, m.id)))[0]!;
    expect((await pass()).lastError).toMatch(/503/);
    down = false;
    await syncMembership(m.id);
    expect(await pass()).toMatchObject({ lastError: null, syncedVersion: 2, status: "installed" });
    expect(g.store.get(`3388000.member_${m.id}`)).toMatchObject({ loyaltyPoints: { balance: { string: "1/3" } } });
  });
});
