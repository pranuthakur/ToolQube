import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep standalone output for Electron/self-hosting. Vercel consumes the normal
  // Next build output through its framework adapter.
  output: process.env.VERCEL === "1" ? undefined : "standalone",
  reactStrictMode: true,
  outputFileTracingRoot: __dirname,
  serverExternalPackages: ["pdfjs-dist"],
};

export default nextConfig;
