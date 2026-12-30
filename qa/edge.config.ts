import { defineConfig } from "@playwright/test";

// Edge runs the installed Microsoft Edge via the "msedge" channel.
export default defineConfig({
  testDir: "../qa",
  timeout: 300_000,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.TOOLQUBE_BASE_URL ?? "http://localhost:3000",
    channel: "msedge",
    headless: true,
    viewport: { width: 1280, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
