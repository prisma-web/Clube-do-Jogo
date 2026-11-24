import { defineConfig } from "@playwright/test";

// Self-contained web smoke tests (demo mode). Starts its own dev server, unlike
// playwright.config.ts, whose E2E suite runs against the Harbor-managed stack.
// It builds into its own folder (NEXT_DIST_DIR), so it runs beside a `next dev` already
// serving this checkout (Next allows one dev server per build folder).
export default defineConfig({
  testDir: "./tests/web",
  timeout: 30_000,
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100",
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: { NEXT_PUBLIC_AUTO_OPEN_PRODUCT_UPDATE: "false", NEXT_DIST_DIR: ".next-smoke" },
  },
});
