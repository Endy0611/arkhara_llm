import type { NextConfig } from "next";

// Upload limit: 5 files x 20 MB plus multipart overhead (spec 0.3 exception 2).
const SERVER_ACTION_BODY_LIMIT = "110mb";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  output: "standalone",
  poweredByHeader: false,
  experimental: {
    serverActions: {
      bodySizeLimit: SERVER_ACTION_BODY_LIMIT,
      // Behind the production proxy the browser talks to the admin host name (docs/deployment.md).
      ...(process.env.ADMIN_HOST ? { allowedOrigins: [process.env.ADMIN_HOST] } : {}),
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
