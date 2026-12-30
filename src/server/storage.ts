import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";
import sharp from "sharp";
import { randomToken } from "./crypto";
import { env, localDriversAllowed } from "./env";
import { AppError } from "./errors";

const KEY = /^logos\/[0-9a-zA-Z_-]+\/[0-9a-zA-Z_-]+\.png$/;
const LOCAL_ROOT = path.join(process.cwd(), ".data", "uploads");

export function storageDriver(): "r2" | "local" | null {
  const e = env();
  if (e.STORAGE_DRIVER === "local") return localDriversAllowed() ? "local" : null;
  return e.R2_ACCOUNT_ID && e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY && e.R2_BUCKET ? "r2" : null;
}
const r2 = () => new AwsClient({ accessKeyId: env().R2_ACCESS_KEY_ID!, secretAccessKey: env().R2_SECRET_ACCESS_KEY!, service: "s3", region: "auto" });
const r2Url = (key: string) => `https://${env().R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env().R2_BUCKET}/${key}`;

/** Decodes and re-encodes every upload, so the stored file is always a plain PNG whatever was sent. */
export async function saveLogo(owner: string, file: File): Promise<string> {
  if (file.size > 3 * 1024 * 1024) throw new AppError("Logos can be up to 3 MB.");
  let png: Buffer;
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000, failOn: "error" });
    const { format } = await image.metadata();
    if (!["png", "jpeg", "webp"].includes(format ?? "")) throw new Error("format");
    png = await image.rotate().resize(660, 660, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  } catch { throw new AppError("Upload a PNG, JPG or WebP image."); }
  const key = `logos/${owner.replace(/[^0-9a-zA-Z_-]/g, "")}/${randomToken(12)}.png`;
  await put(key, png);
  return key;
}
async function put(key: string, body: Buffer) {
  const driver = storageDriver();
  if (driver === "local") {
    const file = path.join(LOCAL_ROOT, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  } else if (driver === "r2") {
    const res = await r2().fetch(r2Url(key), { method: "PUT", body: new Uint8Array(body), headers: { "content-type": "image/png" } });
    if (!res.ok) throw new Error(`R2 upload failed with status ${res.status}`);
  } else throw new AppError("Image uploads are not set up on this server yet.", "unavailable");
}
export async function readFileByKey(key: string): Promise<Buffer | null> {
  if (!KEY.test(key)) return null;
  const driver = storageDriver();
  if (driver === "local") return readFile(path.join(LOCAL_ROOT, key)).catch(() => null);
  if (driver === "r2") {
    const res = await r2().fetch(r2Url(key));
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  }
  return null;
}
