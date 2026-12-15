import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";

const githubReleaseStub = fileURLToPath(new URL("./tests/web/fixtures/github-release-stub.mjs", import.meta.url));
const port = process.env.CLUBE_WEB_PORT || "3100";

export default defineConfig({
  testDir: "./tests/web",
  testIgnore: ["notes-migration.test.ts", "instant-navigation.test.ts", "data-backend.test.ts"],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npm run dev -- --hostname 127.0.0.1 --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: {
      NEXT_PUBLIC_AUTO_OPEN_PRODUCT_UPDATE: "false",
      NEXT_DIST_DIR: process.env.NEXT_DIST_DIR || ".next-smoke",
      NODE_OPTIONS: `--import ${githubReleaseStub}`,
    },
  },
});
