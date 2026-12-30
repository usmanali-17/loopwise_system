/** Re-creates the product pictures on the public site from the running browser-test server and its sample data: npx tsx scripts/capture-screens.ts */
import { chromium } from "@playwright/test";
import { BASE_URL } from "../e2e/env";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
const login = await page.request.post(`${BASE_URL}/api/auth/sign-in/email`, { data: { email: "owner@demo.loopwise.test", password: "loopwise-demo-2026" }, headers: { origin: BASE_URL } });
if (!login.ok()) throw new Error("Could not sign in. Is the browser-test server running?");
await page.goto(`${BASE_URL}/app/programs`);
const designer = await page.getByRole("link", { name: "Edit" }).first().getAttribute("href");
for (const [name, path, scrollTo] of [["overview", "/app"], ["customers", "/app/customers?sort=visits"], ["designer", designer!, "Card design"], ["campaign", "/app/campaigns/new?type=win_back&segment=at_risk"], ["analytics", "/app/analytics?range=90d"], ["branches", "/app/branches"]] as const) {
  await page.goto(BASE_URL + path);
  await page.waitForTimeout(1200);
  if (scrollTo) await page.getByRole("heading", { name: scrollTo, exact: true }).evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 90));
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.waitForTimeout(200);
  await page.screenshot({ path: `public/screens/${name}.png` });
}
await browser.close();
