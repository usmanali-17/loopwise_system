import { defineConfig, devices } from "@playwright/test";
import { BASE_URL } from "./e2e/env";

export default defineConfig({
  testDir: "./e2e", fullyParallel: true, workers: process.env.CI ? 2 : 8, forbidOnly: !!process.env.CI, retries: 0, timeout: 60_000, reporter: [["list"]], outputDir: ".data/e2e",
  use: { baseURL: BASE_URL, actionTimeout: 15_000, screenshot: "only-on-failure", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: { command: "node_modules/.bin/tsx e2e/server.ts", url: `${BASE_URL}/api/health`, reuseExistingServer: !process.env.CI, timeout: 90_000 },
});
