import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const githubReleaseStub = fileURLToPath(new URL('./fixtures/github-release-stub.mjs', import.meta.url));
const port = process.env.CLUBE_INSTANT_PORT || '3108';

export default defineConfig({
  testDir: '.',
  testMatch: 'instant-navigation.test.ts',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  webServer: {
    command: `npm run build --workspace @clube/web && NODE_OPTIONS='--import ${githubReleaseStub}' npm run start --workspace @clube/web -- --hostname 127.0.0.1 --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    timeout: 600_000,
    reuseExistingServer: !process.env.CI,
    env: {
      NEXT_PUBLIC_AUTO_OPEN_PRODUCT_UPDATE: 'false',
      NEXT_DIST_DIR: process.env.NEXT_DIST_DIR || '.next-instant',
    },
  },
});
