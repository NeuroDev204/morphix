import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const SITE = "https://morphix.neuro.io.vn";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE + "/", changeFrequency: "weekly", priority: 1 },
    { url: SITE + "/chinh-sach-rieng-tu", changeFrequency: "yearly", priority: 0.3 },
  ];
}
