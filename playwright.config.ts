import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
// Google Chrome when installed (or PLAYWRIGHT_CHROMIUM_PATH); otherwise Playwright's own Chromium.
const chrome =
  process.env.PLAYWRIGHT_CHROMIUM_PATH ||
  (existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined);
// Independent test invocations must not clear each other's traces/screenshots.
const runId =
  process.env.CLUBE_E2E_RUN_ID ||
  (process.env.CLUBE_E2E_RUN_ID = `${Date.now()}-${process.pid}`);
if (!/^[a-zA-Z0-9_-]+$/.test(runId)) throw Error("Invalid E2E run identifier");
export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  // One worker: the shared Harbor dev server compiles routes on demand and slows down under load.
  workers: 1,
  // The shared dev server recycles its worker under memory pressure (ERR_CONNECTION_RESET mid-test). One retry
  // absorbs that; a test that passes only on retry is still listed as "flaky" in the report.
  retries: Number(process.env.CLUBE_E2E_RETRIES ?? 1),
  timeout: 120000,
  expect: { timeout: 20000 },
  outputDir: `.local/e2e-results/${runId}`,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:43122",
    headless: true,
    launchOptions: { executablePath: chrome },
    trace: "retain-on-failure",
  },
  // Harbor owns the existing local server. Tests never start a duplicate runtime.
});
