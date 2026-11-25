import { defineConfig } from "@playwright/test";

/** Runs against a production build (next build + next start). */
export default defineConfig({
  testDir: "tests/prod",
  timeout: 60_000,
  workers: 1,
  reporter: "line",
  use: {
    baseURL: "http://localhost:3101",
    viewport: { width: 1440, height: 900 },
    launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] },
  },
  webServer: {
    command: "pnpm build && pnpm exec next start --port 3101",
    url: "http://localhost:3101",
    reuseExistingServer: false,
    timeout: 300_000,
    env: { NEXT_PUBLIC_TEST_HOOKS: "1" },
  },
});
