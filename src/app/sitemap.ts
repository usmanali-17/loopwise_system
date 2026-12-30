import type { MetadataRoute } from "next";
import { GUIDES } from "@/content/guides";
import { INDUSTRIES } from "@/content/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  return ["", "/platform", "/features", "/how-it-works", "/pricing", "/solutions", ...INDUSTRIES.map((i) => `/solutions/${i.slug}`), "/resources", ...GUIDES.map((g) => `/resources/${g.slug}`), "/demo", "/contact", "/privacy", "/terms"].map((p) => ({ url: base + p }));
}
