import { expect, test } from "@playwright/test";
import { link, mail } from "./helpers";

test("a new business goes from registration to a returning customer", async ({ browser }) => {
  test.setTimeout(120_000);
  const id = Date.now().toString(36), owner = `owner-${id}@example.com`, customer = `customer-${id}@example.com`;
  const page = await (await browser.newContext()).newPage();

  await page.goto("/register");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Enter your full name.")).toBeVisible();
  await page.getByLabel("Full name").fill("Sara Khan");
  await page.getByLabel("Email").fill(owner);
  await page.getByLabel("Phone number").fill("0300 7654321");
  await page.getByLabel("Password").fill("correct horse battery");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("heading", { name: "Tell us about your business" })).toBeVisible();
  await page.getByLabel("Business name").fill("Test Bakery");
  await page.getByLabel("Category").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Address").fill("1 Mall Road");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What do customers earn?" })).toBeVisible();
  await page.reload(); // progress survives
  await page.getByLabel("Program name").fill("Bread card");
  await page.getByLabel("Stamps needed").fill("1");
  await page.getByLabel("Reward", { exact: true }).fill("Free loaf");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Milk" }).click();
  await page.getByRole("button", { name: "Create my program" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.getByText(/Get started: \d of/)).toBeVisible();

  await page.goto(link(await mail(owner, /Confirm your email/), "verify-email"));
  await expect(page.getByText(`Confirm ${owner}`)).toHaveCount(0);

  await page.goto("/app/programs");
  await page.getByRole("link", { name: "QR code" }).click();
  await expect(page.getByRole("img", { name: /QR code that opens/ })).toBeVisible();
  const enroll = (await page.getByRole("link", { name: "Preview the sign-up page" }).getAttribute("href"))!;

  // The customer has their own phone and no account.
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await phone.goto(enroll);
  await phone.getByLabel("Your name").fill("Ayesha Noor");
  await phone.getByLabel("Phone number").fill("0301 2223334");
  await phone.getByLabel("Email (optional)").fill(customer);
  await phone.getByRole("checkbox", { name: "Email" }).check();
  await phone.getByRole("button", { name: "Get my card" }).click();
  await expect(phone.getByText("You need to agree to this to get a card.")).toBeVisible();
  await phone.getByRole("checkbox", { name: /I agree/ }).check();
  await phone.getByRole("button", { name: "Get my card" }).click();
  await expect(phone.getByText("Show this at the counter")).toBeVisible();
  await expect(phone.getByText("Add to Apple Wallet")).toHaveCount(0); // not configured, so not offered
  const card = phone.url(), code = (await phone.getByText(/^[A-Z0-9]{5}-[A-Z0-9]{5}$/).textContent())!;
  await phone.goto(enroll);
  await expect(phone.getByRole("heading", { name: "You already have this card" })).toBeVisible();
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(enroll);
  await stranger.getByLabel("Your name").fill("Someone Else");
  await stranger.getByLabel("Phone number").fill("03012223334");
  await stranger.getByRole("checkbox", { name: /I agree/ }).check();
  await stranger.getByRole("button", { name: "Get my card" }).click();
  await expect(stranger.getByRole("heading", { name: "You are already a member" })).toBeVisible();
  expect(stranger.url()).not.toContain("/card/");
  await phone.goto(card);

  await page.goto("/check-in");
  await page.getByLabel(/Or type a card code/).fill(code);
  await page.getByRole("button", { name: "Find" }).click();
  await page.getByRole("button", { name: "Add 1 stamp" }).click();
  await expect(page.getByRole("heading", { name: "Ayesha Noor earned a reward" })).toBeVisible();
  await expect(phone.getByText("You have a reward to use")).toBeVisible({ timeout: 15_000 }); // the open card updates itself
  await page.getByRole("button", { name: "Use the reward now" }).click();
  await expect(page.getByText(/just had a visit|too soon|already|again/i).first()).toBeVisible(); // the wait between visits holds
  await expect(page.getByRole("button", { name: "Add 1 stamp" })).toBeDisabled();
  await page.getByRole("button", { name: "Redeem" }).click();
  await expect(page.getByRole("heading", { name: "Reward redeemed" })).toBeVisible();

  await page.goto("/app");
  await expect(page.locator("dl > div", { hasText: "Verified visits" }).locator("dd").first()).toHaveText("1");
  await expect(page.locator("dl > div", { hasText: "Rewards redeemed" }).locator("dd").first()).toHaveText("1");

  await page.goto("/app/campaigns/new?type=win_back");
  await page.getByLabel("Name", { exact: true }).fill("Hello again");
  await expect(page.getByText("1 person")).toBeVisible();
  await page.getByLabel("Button text (optional)").fill("Open my card");
  await page.getByRole("button", { name: "Save and review" }).click();
  await page.getByRole("button", { name: "Send or schedule" }).click();
  await page.getByRole("button", { name: "Send now", exact: true }).click();
  await expect(page.getByText("were not delivered to anyone")).toBeVisible({ timeout: 20_000 }); // honest about the development mail driver
  await expect(page.locator("dl > div", { hasText: "Confirmed delivered" }).locator("dd").first()).toHaveText("–");

  const message = await mail(customer, /kept your stamps/);
  await phone.goto(link(message, "/r/"));
  await expect(phone).toHaveURL(card);
  await page.reload();
  await expect(page.locator("dl > div", { hasText: "Clicked" }).locator("dd").first()).toHaveText("1");
  await phone.goto(link(message, "/u/"));
  await phone.getByRole("button", { name: "Stop messages" }).click();
  await expect(phone.getByRole("heading", { name: "You are unsubscribed" })).toBeVisible();
  await page.goto("/app/campaigns/new");
  await expect(page.getByText("0 people")).toBeVisible();
});

test("a forgotten password can be reset once", async ({ page }) => {
  const email = `reset-${Date.now()}@example.com`;
  await page.request.post("/api/auth/sign-up/email", { data: { name: "Reset Me", email, password: "first password 1" }, headers: { origin: "http://localhost:3100" } });
  await page.context().clearCookies();
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  const url = link(await mail(email, /Reset your Loopwise password/), "reset-password");
  await page.goto(url);
  await page.getByLabel("New password").fill("second password 2");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("first password 1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("That email and password do not match.")).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill("second password 2");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/onboarding/);
});
