import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";

const githubReleaseStub = fileURLToPath(new URL("./tests/web/fixtures/github-release-stub.mjs", import.meta.url));

export default defineConfig({
  testDir: "./tests/web",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100",
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: {
      NEXT_PUBLIC_AUTO_OPEN_PRODUCT_UPDATE: "false",
      NEXT_DIST_DIR: ".next-smoke",
      NODE_OPTIONS: `--import ${githubReleaseStub}`,
    },
  },
});
