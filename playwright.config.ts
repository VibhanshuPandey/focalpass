import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: "line",
  use: {
    baseURL: "http://localhost:3100",
    launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    {
      name: "phone-360",
      use: { ...devices["Pixel 5"], viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true },
    },
    {
      name: "phone-390",
      use: { ...devices["Pixel 5"], viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true },
    },
  ],
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3100",
    reuseExistingServer: true,
    timeout: 180_000,
    env: { NEXT_PUBLIC_TEST_HOOKS: "1" },
  },
});
