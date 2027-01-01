import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep standalone output for Electron/self-hosting. Vercel consumes the normal
  // Next build output through its framework adapter.
  output: process.env.VERCEL === "1" ? undefined : "standalone",
  reactStrictMode: true,
  outputFileTracingRoot: __dirname,
  serverExternalPackages: ["pdfjs-dist"],
  turbopack: {
    rules: {
      "**/harfbuzzjs/dist/harfbuzz.js": {
        loaders: ["./scripts/docx-harfbuzz.cjs"],
      },
    },
  },
  // Leave page generation defaults in place except on memory constrained build hosts.
  experimental: process.env.TOOLQUBE_LOW_MEMORY_BUILD === "1"
    ? { cpus: 1, staticGenerationMaxConcurrency: 2 }
    : undefined,
};

export default nextConfig;
