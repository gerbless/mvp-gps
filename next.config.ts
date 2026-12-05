import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // AGENTS.md is maintained by the project; keep Next.js from injecting blocks into it.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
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
