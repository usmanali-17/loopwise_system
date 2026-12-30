import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { healthy, login } from "./helpers";

const SITE = ["/", "/platform", "/features", "/how-it-works", "/pricing", "/solutions", "/solutions/cafes", "/resources", "/resources/choosing-stamps-and-rewards", "/demo", "/contact", "/privacy", "/terms", "/login", "/register", "/forgot-password", "/e/DEMCAFE2"];
const APP = ["/app", "/app/programs", "/app/programs/new", "/app/customers", "/app/segments", "/app/campaigns", "/app/campaigns/new", "/app/automations", "/app/automations/new", "/app/analytics", "/app/analytics?tab=loyalty", "/app/analytics?tab=campaigns", "/app/analytics?tab=branches", "/app/rewards", "/app/branches", "/app/team", "/app/settings", "/app/settings/account", "/check-in"];
const ADMIN = ["/admin", "/admin/businesses", "/admin/users", "/admin/plans", "/admin/leads", "/admin/operations", "/admin/audit", "/admin/settings"];
const a11y = async (page: Page, url: string) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`), url).toEqual([]);
};
for (const [name, paths, who] of [["website", SITE, null], ["merchant", APP, "owner"], ["admin", ADMIN, "admin"]] as const) {
  for (const width of [1360, 390, 320]) {
    test(`${name} pages work at ${width}px`, async ({ browser }) => {
      test.setTimeout(120_000);
      const ctx = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "reduce" }), page = await ctx.newPage();
      if (who) await login(page, who);
      for (const p of paths) await test.step(p, async () => { await healthy(page, p); if (width !== 320) await a11y(page, p); });
    });
  }
}
test("every link on the public site leads somewhere", async ({ page }) => {
  const seen = new Set<string>(), queue = ["/"];
  while (queue.length) {
    const at = queue.pop()!;
    if (seen.has(at)) continue;
    seen.add(at);
    const res = await page.request.get(at);
    expect(res.status(), at).toBe(200);
    if (/^\/(app|login|register)/.test(at)) continue;
    const html = await res.text();
    for (const [, href] of html.matchAll(/<a [^>]*href="([^"]+)"/g)) if (href!.startsWith("/")) {
      const [p, hash] = href!.split("#");
      if (hash && p === at) expect(html, href).toContain(`id="${hash}"`);
      queue.push(p!);
    }
  }
  expect(seen.size).toBeGreaterThan(18);
});
test("the hero demo responds and the mobile menu opens", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Add 1 stamp" }).click();
  await page.getByRole("button", { name: "Add 1 stamp" }).click();
  await expect(page.getByText("Ayesha filled her card")).toBeVisible();
  await page.getByRole("button", { name: "Redeem the reward" }).click();
  await expect(page.getByRole("article", { name: /0 of 8 stamps/ })).toBeVisible();
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Pricing" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Never for the stamp");
});
test("a demo request reaches the admin panel", async ({ browser }) => {
  const visitor = await (await browser.newContext()).newPage(), admin = await (await browser.newContext()).newPage(), name = `Visitor ${Date.now()}`;
  await visitor.goto("/demo");
  await visitor.getByRole("button", { name: "Request a demo" }).click();
  await expect(visitor.getByText("Enter your name.")).toBeVisible();
  await visitor.getByLabel("Your name").fill(name);
  await visitor.getByLabel("Business name").fill("Corner Cafe");
  await visitor.getByLabel("Email").fill("visitor@example.com");
  await visitor.getByRole("button", { name: "Request a demo" }).click();
  await expect(visitor.getByText("We have your message")).toBeVisible();
  await login(admin, "admin");
  await admin.goto("/admin/leads");
  await expect(admin.getByText(name)).toBeVisible();
});
