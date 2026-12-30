import { chromium, expect, test } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { BASE_URL } from "./env";
import { login } from "./helpers";

/** Chrome plays this file as its camera, so the test covers the real path: camera, QR decoding, server lookup. */
async function fakeCamera(png: Buffer) {
  const w = 640, h = 480, code = await sharp(png).resize(330, 330, { fit: "contain", background: "#fff" }).png().toBuffer();
  const y = await sharp({ create: { width: w, height: h, channels: 3, background: "#d8d8d8" } }).composite([{ input: code }]).greyscale().raw().toColourspace("b-w").toBuffer();
  const file = path.resolve(".data/e2e-camera.y4m"), frame = Buffer.concat([Buffer.from("FRAME\n"), y, Buffer.alloc((w * h) / 2, 128)]);
  await mkdir(".data", { recursive: true });
  await writeFile(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420\n`), ...Array.from({ length: 10 }, () => frame)]));
  return file;
}
test("staff scan a customer's code with the camera", async ({ page }) => {
  await page.goto("/e/DEMCAFE2");
  await page.getByLabel("Your name").fill("Camera Test");
  await page.getByLabel("Phone number").fill(`0345${String(Date.now()).slice(-7)}`);
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: "Get my card" }).click();
  const file = await fakeCamera(await page.getByRole("img", { name: "Your card's QR code" }).screenshot());
  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${file}`] });
  try {
    const staff = await (await browser.newContext({ baseURL: BASE_URL, permissions: ["camera"], viewport: { width: 390, height: 844 } })).newPage();
    await login(staff, "staff");
    await staff.goto("/check-in");
    await staff.getByRole("button", { name: "Scan a card" }).click();
    await expect(staff.getByRole("heading", { name: "Camera Test" })).toBeVisible({ timeout: 20_000 });
    await staff.getByRole("button", { name: "Add 1 stamp" }).click();
    await expect(staff.getByText("1 of 8 stamps")).toBeVisible();
    await expect(page.getByText("7 more stamps to your reward")).toBeVisible({ timeout: 15_000 });
  } finally { await browser.close(); }
});
