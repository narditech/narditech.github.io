import type { MetadataRoute } from "next";
import { getArticles } from "@/lib/articles";
import { getResearch } from "@/lib/research";
export const dynamic = "force-static";
export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://narditech.com";
  return [
    { url: `${base}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${base}/articles/`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${base}/research/`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${base}/ai-engineer/`, changeFrequency: "monthly", priority: 0.7 },
    ...getArticles().map((a) => ({
      url: `${base}/articles/${a.slug}/`, lastModified: new Date(a.date + "T12:00:00Z"),
      changeFrequency: "yearly" as const, priority: 0.8,
    })),
    ...getResearch().map((a) => ({
      url: `${base}/research/${a.slug}/`, lastModified: new Date(a.date + "T12:00:00Z"),
      changeFrequency: "yearly" as const, priority: 0.8,
    })),
  ];
}
