import { defineConfig } from "@playwright/test";
// Independent test invocations must not clear each other's traces/screenshots.
const runId =
  process.env.CLUBE_E2E_RUN_ID ||
  (process.env.CLUBE_E2E_RUN_ID = `${Date.now()}-${process.pid}`);
if (!/^[a-zA-Z0-9_-]+$/.test(runId)) throw Error("Invalid E2E run identifier");
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 120000,
  expect: { timeout: 20000 },
  outputDir: `.local/e2e-results/${runId}`,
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
