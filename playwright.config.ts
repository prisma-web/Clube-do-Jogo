import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 120000,
  expect: { timeout: 20000 },
  outputDir: ".local/e2e-results",
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:43122",
    headless: true,
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_PATH || "/usr/bin/google-chrome",
    },
    trace: "retain-on-failure",
  },
  // Harbor owns the existing local server. Tests never start a duplicate runtime.
});
