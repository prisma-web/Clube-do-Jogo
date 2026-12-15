import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { CLOUDFLARE, SUPABASE, VAPID_PUBLIC_KEY } from './fixtures/data-backends';

const githubReleaseStub = fileURLToPath(new URL('./fixtures/github-release-stub.mjs', import.meta.url));

const modes = [
  {
    name: 'cloudflare',
    port: process.env.CLUBE_CLOUDFLARE_PORT || '3111',
    env: {
      NEXT_PUBLIC_CF_API_URL: CLOUDFLARE.api,
      NEXT_PUBLIC_NEON_DATA_API_URL: `${CLOUDFLARE.neon}/rest/v1`,
      NEXT_PUBLIC_SUPABASE_URL: SUPABASE.url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
    },
  },
  {
    name: 'supabase',
    port: process.env.CLUBE_SUPABASE_PORT || '3112',
    env: {
      NEXT_PUBLIC_CF_API_URL: '',
      NEXT_PUBLIC_NEON_DATA_API_URL: '',
      NEXT_PUBLIC_SUPABASE_URL: SUPABASE.url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
    },
  },
];

export default defineConfig({
  testDir: '.',
  testMatch: 'data-backend.test.ts',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  workers: 1,
  use: { trace: 'retain-on-failure' },
  projects: modes.map(({ name, port }) => ({ name, use: { baseURL: `http://127.0.0.1:${port}` } })),
  webServer: modes.map(({ name, port, env }) => ({
    command: `npm run dev -- --hostname 127.0.0.1 --port ${port}`,
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    url: `http://127.0.0.1:${port}`,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: {
      ...env,
      NEXT_PUBLIC_AUTO_OPEN_PRODUCT_UPDATE: 'false',
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: VAPID_PUBLIC_KEY,
      NEXT_DIST_DIR: `.next-data-${name}`,
      NODE_OPTIONS: `--import ${githubReleaseStub}`,
    },
  })),
});
