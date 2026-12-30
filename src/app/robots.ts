import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/app", "/admin", "/api", "/card/", "/check-in", "/e/", "/invite/", "/onboarding", "/r/", "/u/"] }, sitemap: `${process.env.APP_URL ?? "http://localhost:3000"}/sitemap.xml` };
}
