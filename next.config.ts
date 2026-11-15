import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "playwright"],
  experimental: { serverActions: { bodySizeLimit: "50mb" } },
};

export default nextConfig;
