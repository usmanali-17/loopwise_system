import { expect, test } from "@playwright/test";
import { link, login, mail } from "./helpers";

test("visitors are sent to sign in", async ({ page }) => {
  for (const p of ["/app", "/app/customers", "/check-in", "/onboarding", "/admin"]) { await page.goto(p); await expect(page, p).toHaveURL(/\/login/); }
  expect((await page.request.get("/api/exports/customers")).status()).toBe(403);
  expect((await page.request.get("/api/jobs/run")).status()).toBe(401);
});
test("staff get the check-in screen and nothing else", async ({ page }) => {
  await login(page, "staff");
  for (const p of ["/app", "/app/customers", "/app/settings"]) { await page.goto(p); await expect(page, p).toHaveURL(/\/check-in/); }
  await expect(page.getByRole("button", { name: "Scan a card" })).toBeVisible();
  expect((await page.goto("/admin"))!.status()).toBe(404);
  expect((await page.request.get("/api/exports/customers")).status()).toBe(403);
});
test("one business cannot open another's records", async ({ browser }) => {
  const mine = await browser.newContext(), theirs = await browser.newContext(), a = await mine.newPage(), b = await theirs.newPage();
  await login(a, "owner"); await login(b, "other");
  const paths: string[] = [];
  for (const [list, prefix] of [["/app/customers", "/app/customers/"], ["/app/programs", "/app/programs/"], ["/app/campaigns", "/app/campaigns/"], ["/app/automations", "/app/automations/"]] as const) {
    await a.goto(list);
    paths.push(await a.locator(`main a[href^="${prefix}"]:not([href*="new"])`).first().getAttribute("href") as string);
  }
  for (const p of paths) {
    await b.goto(p);
    await expect(b.getByRole("heading", { name: "This page is not here" }), p).toBeVisible();
  }
  await b.goto("/app/customers");
  await expect(b.getByText("No customers yet")).toBeVisible();
});
test("a branch manager sees one branch and no settings", async ({ page }) => {
  await login(page, "manager");
  await page.goto("/app/branches");
  await expect(page.getByRole("heading", { name: "Gulberg" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Johar Town" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Main" }).getByText("Settings")).toHaveCount(0);
  await page.goto("/app/settings");
  await expect(page.getByRole("heading", { name: "This page is not here" })).toBeVisible();
});
test("the owner cannot see the admin panel, and an admin can only look", async ({ browser }) => {
  const owner = await (await browser.newContext()).newPage(), admin = await (await browser.newContext()).newPage();
  await login(owner, "owner");
  expect((await owner.goto("/admin/businesses"))!.status()).toBe(404);
  await login(admin, "admin");
  await admin.goto("/admin/businesses?q=Chai");
  await admin.getByRole("link", { name: "Chai & Crumb" }).click();
  await admin.getByRole("button", { name: "View as support" }).click();
  await admin.getByLabel("Reason").fill("Browser test");
  await admin.getByRole("button", { name: "Start session" }).click();
  await expect(admin.getByText(/read-only support session/)).toBeVisible();
  await admin.goto("/app/customers");
  await admin.locator('main a[href^="/app/customers/"]').first().click();
  await expect(admin.getByRole("heading", { name: "Visits" })).toBeVisible();
  for (const name of ["Edit details", "Deactivate", "Erase", "Correct stamps"]) await expect(admin.getByRole("button", { name })).toHaveCount(0);
  await admin.getByRole("button", { name: "End session" }).click();
  await expect(admin).toHaveURL(/\/admin$/);
  await owner.goto("/app/team");
  await expect(owner.getByText("Started a support session: Browser test").first()).toBeVisible();
});
test("an automation keeps what was typed, and can be edited and switched on", async ({ page }) => {
  await login(page, "owner");
  const name = `Birthday note ${Date.now()}`;
  await page.goto("/app/automations/new?trigger=birthday");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Days before the birthday").fill("5");
  await page.getByRole("button", { name: "Save automation" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
  await page.getByLabel("Days before the birthday").fill("7");
  await page.getByLabel("Name", { exact: true }).fill(`${name} edited`);
  await page.getByRole("button", { name: "Save automation" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("edited");
  await page.reload();
  await expect(page.getByLabel("Days before the birthday")).toHaveValue("7");
  await page.getByRole("button", { name: "Switch on" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
});
test("a program can be created, activated, edited and archived", async ({ page }) => {
  await login(page, "owner");
  await page.goto("/app/programs/new");
  await page.getByLabel("Name", { exact: true }).fill("Juice card");
  await page.getByLabel("Reward", { exact: true }).fill("Free juice");
  await page.getByLabel("Card title").fill("Juice card");
  await page.getByRole("tab", { name: "Apple Wallet" }).click();
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByText("This is a draft.")).toBeVisible();
  await page.getByRole("button", { name: "Activate" }).click();
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page.getByLabel("Stamps needed").fill("6");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("article", { name: /3 of 6 stamps/ })).toBeVisible();
  await page.getByRole("button", { name: "Archive" }).click();
  await page.getByRole("button", { name: "Archive program" }).click();
  await expect(page.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
});
test("a team member can be invited and join", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage(), email = `invite-${Date.now()}@example.com`;
  await login(page, "owner");
  await page.goto("/app/team");
  await page.getByRole("button", { name: "Invite someone" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("checkbox", { name: "Gulberg" }).check();
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByRole("cell", { name: email, exact: true })).toBeVisible();
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(link(await mail(email, /Chai/), "/invite/"));
  await guest.getByLabel("Full name").fill("New Barista");
  await guest.getByLabel("Phone number").fill("03001112223");
  await guest.getByLabel("Password").fill("a long password");
  await guest.getByRole("button", { name: "Create account" }).click();
  await guest.getByRole("button", { name: "Accept invitation" }).click();
  await expect(guest).toHaveURL(/\/check-in/);
});
