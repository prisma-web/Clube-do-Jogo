import { expect, test } from '@playwright/test';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

test('a long list opens with its first rows and is whole after a few steps', async ({ page }) => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('./fixtures/gradual-list.tsx', import.meta.url))],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  });
  await page.setContent('<div id="root"></div>');
  await page.evaluate(() => {
    const lengths: number[] = [];
    Object.assign(window, { lengths });
    new MutationObserver(() => lengths.push(document.querySelectorAll('li').length)).observe(document.body, { childList: true, subtree: true });
  });
  await page.addScriptTag({ content: result.outputFiles[0].text });
  await page.getByRole('button', { name: 'Abrir a lista' }).click();
  await expect(page.locator('li')).toHaveCount(2000);
  const lengths = (await page.evaluate(() => (window as unknown as { lengths: number[] }).lengths)).filter(Boolean);
  expect(lengths[0]).toBe(24);
  expect(lengths.length).toBeGreaterThan(5);
  expect(lengths.length).toBeLessThan(20);
});
