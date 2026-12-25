import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { CLOUDFLARE, SUPABASE, VAPID_PUBLIC_KEY } from './fixtures/data-backends';

const githubReleaseStub = fileURLToPath(new URL('./fixtures/github-release-stub.mjs', import.meta.url));

const port = process.env.CLUBE_CLOUDFLARE_PORT || '3111';

export default defineConfig({
  testDir: '.',
  testMatch: 'data-backend.test.ts',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: 2,
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  webServer: {
    command: `npm run dev -- --hostname 127.0.0.1 --port ${port}`,
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    url: `http://127.0.0.1:${port}`,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: {
      NEXT_PUBLIC_CF_API_URL: CLOUDFLARE.api,
      NEXT_PUBLIC_NEON_DATA_API_URL: `${CLOUDFLARE.neon}/rest/v1`,
      NEXT_PUBLIC_SUPABASE_URL: SUPABASE.url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      NEXT_PUBLIC_AUTO_OPEN_PRODUCT_UPDATE: 'false',
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: VAPID_PUBLIC_KEY,
      NEXT_DIST_DIR: '.next-data-cloudflare',
      NODE_OPTIONS: `--import ${githubReleaseStub}`,
    },
  },
});
