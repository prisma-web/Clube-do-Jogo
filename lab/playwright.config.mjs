import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { currentLab, webUrl } from "./lib/lab.mjs";

const chrome =
  process.env.PLAYWRIGHT_CHROMIUM_PATH || (existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined);
if (!process.env.EVIDENCE) throw Error("EVIDENCE must be set; run through npm run lab:verify");

export default defineConfig({
  testDir: "./flow",
  testMatch: "*.spec.mjs",
  workers: 1,
  retries: 0,
  fullyParallel: false,
  timeout: 300000,
  expect: { timeout: 30000 },
  outputDir: join(process.env.EVIDENCE, "flow-output"),
  reporter: "list",
  use: {
    baseURL: webUrl(currentLab()),
    headless: true,
    launchOptions: { executablePath: chrome },
    screenshot: "off",
    trace: "retain-on-failure",
  },
});
