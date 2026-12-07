import type { MetadataRoute } from "next";

/** Only the landing page is meant for search engines; the app and its API are private. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/dashboard", "/documents", "/chat", "/studio", "/settings", "/api", "/register", "/forgot-password", "/reset-password"],
      },
    ],
  };
}