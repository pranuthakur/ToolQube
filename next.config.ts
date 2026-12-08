import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  outputFileTracingRoot: __dirname,
  serverExternalPackages: ["pdfjs-dist"],
};

export default nextConfig;
