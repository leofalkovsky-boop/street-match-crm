import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Contact file uploads. Vercel caps a request at 4.5 MB, so files are limited to 4 MB.
  experimental: {
    serverActions: { bodySizeLimit: "4.4mb" },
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
