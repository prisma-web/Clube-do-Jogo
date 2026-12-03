import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'keyboard.test.ts',
  timeout: 30_000,
});
