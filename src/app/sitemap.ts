import type { MetadataRoute } from "next";
import { TOOLS, liveSections } from "@/lib/tools";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = SITE_URL;
  return [
    { url: base, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/tools`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${base}/features`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/about`, changeFrequency: "monthly", priority: 0.4 },
    ...liveSections().map((s) => ({
      url: `${base}/categories/${s}`,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...TOOLS.filter((t) => t.status === "live").map((t) => ({
      url: `${base}/tools/${t.slug}`,
      changeFrequency: "monthly" as const,
      priority: t.popular ? 0.8 : 0.6,
    })),
  ];
}
