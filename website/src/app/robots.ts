import type { MetadataRoute } from "next";

// WHY force-static: site xuất tĩnh (output: "export"), route metadata phải được dựng lúc build.
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: "https://morphix.neuro.io.vn/sitemap.xml",
  };
}
