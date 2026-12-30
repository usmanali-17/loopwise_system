import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { BASE_URL } from "./env";

export const PASSWORD = "loopwise-demo-2026";
export async function login(ctx: { request: APIRequestContext }, who: "owner" | "manager" | "staff" | "admin" | "other") {
  const r = await ctx.request.post("/api/auth/sign-in/email", { data: { email: `${who}@demo.loopwise.test`, password: PASSWORD }, headers: { origin: BASE_URL } });
  expect(r.ok(), await r.text()).toBe(true);
}
/** Waits for an email written by the development mail driver. */
export async function mail(to: string, subject: string | RegExp) {
  const dir = path.join(process.cwd(), ".data/mail");
  let found = "";
  await expect.poll(async () => {
    for (const f of (await readdir(dir).catch(() => [] as string[])).reverse()) {
      const raw = await readFile(path.join(dir, f), "utf8");
      if (raw.includes(to) && raw.match(subject)) { found = raw; return true; }
    }
    return false;
  }, { message: `an email to ${to} about ${subject}`, timeout: 15_000 }).toBe(true);
  return found;
}
export const link = (raw: string, part: string) => raw.replaceAll("&amp;", "&").replaceAll("\\u0026", "&").match(new RegExp(`${BASE_URL}[^"'\\s<>\\\\]*${part}[^"'\\s<>\\\\]*`))![0];
/** Fails on script errors and on any page that scrolls sideways. */
export async function healthy(page: Page, url: string) {
  const errors: string[] = [], onError = (e: Error) => errors.push(e.message), onConsole = (m: { type(): string; text(): string }) => { if (m.type() === "error") errors.push(m.text()); };
  page.on("pageerror", onError); page.on("console", onConsole);
  const res = await page.goto(url);
  expect(res!.status(), url).toBe(200);
  await page.waitForLoadState("load");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${url} scrolls sideways`).toBeLessThanOrEqual(0);
  page.off("pageerror", onError); page.off("console", onConsole);
  expect(errors, url).toEqual([]);
}
