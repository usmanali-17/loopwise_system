import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { renderTemplate, unknownMergeFields } from "@/lib/domain";
import { stampRows, stampStripSvg } from "@/lib/stamps";
import { normalizePhone, zOptionalUrl } from "@/lib/validation";
import { randomCode, signToken, verifyToken } from "@/server/crypto";
import { actionEmail } from "@/server/messaging/templates";
import { parseRange } from "@/server/services/analytics";
import { csv } from "@/server/services/customers";
import { parseMemberCode } from "@/server/services/loyalty";
import { verifyMeta, verifySvix, verifyTwilio } from "@/server/webhooks";

describe("phone numbers", () => {
  it.each([["0300 1234567", "PK", "+923001234567"], ["+92 300-1234567", "PK", "+923001234567"], ["0092 300 1234567", "PK", "+923001234567"], ["923001234567", "PK", "+923001234567"], ["3001234567", "PK", "+923001234567"], ["(415) 555-0100", "US", "+14155550100"], ["07911 123456", "GB", "+447911123456"]])("%s in %s", (raw, c, out) => expect(normalizePhone(raw, c)).toBe(out));
  it.each(["", "abc", "12", "+0123456789", "1".repeat(20)])("rejects %s", (raw) => expect(normalizePhone(raw, "PK")).toBeNull());
});
describe("tokens", () => {
  it("round-trips, and rejects tampering, other purposes and expiry", () => {
    const tok = signToken("a", { x: 1 }, 60);
    expect(verifyToken("a", tok)).toMatchObject({ x: 1 });
    expect(verifyToken("b", tok)).toBeNull();
    expect(verifyToken("a", `x${tok}`)).toBeNull();
    expect(verifyToken("a", signToken("a", {}, -5))).toBeNull();
    expect(verifyToken("a", "")).toBeNull();
  });
  it("makes member codes the scanner can read back", () => { for (let i = 0; i < 500; i++) { const c = randomCode(10); expect(parseMemberCode(`lw:${c.toLowerCase()}`)).toBe(c); } });
});
describe("webhook signatures", () => {
  it("accepts genuine and rejects altered requests", () => {
    const secret = `whsec_${Buffer.from("k".repeat(24)).toString("base64")}`, now = Date.now(), ts = String(Math.floor(now / 1000));
    const h = new Headers({ "svix-id": "m1", "svix-timestamp": ts, "svix-signature": `v1,${createHmac("sha256", "k".repeat(24)).update(`m1.${ts}.{}`).digest("base64")}` });
    expect(verifySvix(secret, h, "{}", now)).toBe(true);
    expect(verifySvix(secret, h, "{ }", now)).toBe(false);
    expect(verifySvix(secret, h, "{}", now + 600_000)).toBe(false);
    const meta = `sha256=${createHmac("sha256", "s").update("b").digest("hex")}`;
    expect(verifyMeta("s", meta, "b")).toBe(true); expect(verifyMeta("s", meta, "c")).toBe(false); expect(verifyMeta("s", null, "b")).toBe(false);
    const p = new URLSearchParams({ B: "2", A: "1" }), tw = createHmac("sha1", "t").update("https://x/yA1B2").digest("base64");
    expect(verifyTwilio("t", tw, "https://x/y", p)).toBe(true); expect(verifyTwilio("t", tw, "https://x/z", p)).toBe(false);
  });
});
describe("output safety", () => {
  it("escapes email HTML", () => { const { html } = actionEmail({ subject: "s", intro: "<script>x</script>", label: "Go", url: 'https://x/"><b>' }); expect(html).not.toContain("<script>"); expect(html).not.toContain('"><b>'); });
  it("defuses spreadsheet formulas but leaves phone numbers alone", () => { const out = csv([["=HYPERLINK(1)", "+923001234567", 'say "hi"', -5]]); expect(out).toContain(`"'=HYPERLINK(1)"`); expect(out).toContain('"+923001234567"'); expect(out).toContain('"say ""hi"""'); expect(out).toContain('"-5"'); });
  it("only allows web links", () => { expect(zOptionalUrl.parse("cafe.pk")).toBe("https://cafe.pk"); expect(zOptionalUrl.parse("")).toBeNull(); expect(() => zOptionalUrl.parse("javascript:alert(1)")).toThrow(); });
});
describe("helpers", () => {
  it("fills known merge fields and names unknown ones", () => { expect(renderTemplate("Hi {{ customer_name }}{{nope}}", { customer_name: "Ali" })).toBe("Hi Ali"); expect(unknownMergeFields("{{reward}} {{nope}}")).toEqual(["nope"]); });
  it("lays out any number of stamps", () => { for (let n = 1; n <= 30; n++) expect(stampRows(n).reduce((a, b) => a + b, 0)).toBe(n); expect(stampRows(10)).toEqual([5, 5]); expect((stampStripSvg({ background: "#000000", foreground: "#ffffff", accent: "#ffcc00", icon: "star" }, 3, 8, 375, 144).match(/<circle/g) ?? []).length).toBe(8); });
  it("parses date ranges defensively", () => { expect(parseRange({ range: "7d" }, "UTC").days).toBe(7); expect(parseRange({ range: "junk" }, "UTC").key).toBe("30d"); expect(parseRange({ range: "custom", from: "2025-01-10", to: "2025-01-01" }, "UTC")).toMatchObject({ from: "2025-01-01", to: "2025-01-10", days: 10 }); expect(parseRange({ range: "custom", from: "x", to: "y" }, "UTC").key).toBe("30d"); });
});
