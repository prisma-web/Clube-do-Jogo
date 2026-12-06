import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
const chrome =
  process.env.PLAYWRIGHT_CHROMIUM_PATH ||
  (existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined);
const runId =
  process.env.CLUBE_E2E_RUN_ID ||
  (process.env.CLUBE_E2E_RUN_ID = `${Date.now()}-${process.pid}`);
if (!/^[a-zA-Z0-9_-]+$/.test(runId)) throw Error("Invalid E2E run identifier");
export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  workers: 1,
  retries: Number(process.env.CLUBE_E2E_RETRIES ?? 1),
  timeout: 120000,
  expect: { timeout: 20000 },
  outputDir: `.local/e2e-results/${runId}`,
  reporter: "list",
  use: {
    baseURL: process.env.CLUBE_E2E_URL || "http://127.0.0.1:43122",
    headless: true,
    launchOptions: { executablePath: chrome },
    trace: "retain-on-failure",
  },
});
