import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // self-contained production server (.next/standalone) for self-hosting /
  // cloud deploys; dev mode is unaffected
  output: "standalone",
  // The gateway sends a different Host header — accept the preview hosts
  // plus localhost origins so HMR/dev resources are never blocked.
  allowedDevOrigins: ["127.0.0.1", "localhost", "*.space-z.ai"],
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
};

export default nextConfig;
