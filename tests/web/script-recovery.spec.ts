import { expect, test, type Page } from '@playwright/test';
import { hydrated } from './hydration';

test.use({ serviceWorkers: 'block' });
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

async function visitLosingScripts(page: Page, isLost: (visits: number) => boolean) {
  const seen = { visits: 0 };
  page.on('request', request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) seen.visits += 1; });
  await page.route('**/_next/static/**/*.js*', route => (isLost(seen.visits) ? route.abort('aborted') : route.continue()));
  await page.goto('/sobre');
  return seen;
}

test('a page that lost its scripts loads again and works', async ({ page }) => {
  const seen = await visitLosingScripts(page, visits => visits === 1);
  await expect.poll(() => seen.visits, { timeout: 15_000 }).toBe(2);
  await hydrated(page.locator('body a').first());
  expect(seen.visits).toBe(2);
});

test('a page that lost one script before its styles arrived loads again and works', async ({ page }) => {
  let visits = 0;
  let onLost = () => {};
  const lost = new Promise<void>(resolve => { onLost = resolve; });
  page.on('request', request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) visits += 1; });
  await page.exposeFunction('scriptLost', () => onLost());
  await page.addInitScript(() => document.addEventListener('error', event => {
    if (event.target instanceof HTMLScriptElement) (window as unknown as { scriptLost: () => void }).scriptLost();
  }, true));
  await page.route('**/_next/static/chunks/turbopack-*.js*', route => (visits === 1 ? route.abort('aborted') : route.continue()));
  await page.route('**/_next/static/**/*.css*', async route => { if (visits === 1) await lost; await route.continue(); });
  await page.goto('/sobre');
  await expect.poll(() => visits, { timeout: 20_000 }).toBe(2);
  await hydrated(page.locator('body a').first());
  expect(visits).toBe(2);
});

test('a page whose scripts never arrive loads again only once', async ({ page }) => {
  const seen = await visitLosingScripts(page, () => true);
  await expect.poll(() => seen.visits, { timeout: 15_000 }).toBe(2);
  await page.waitForTimeout(12_000);
  expect(seen.visits).toBe(2);
});

test('a running page stays put when a late script is lost', async ({ page }) => {
  const seen = await visitLosingScripts(page, () => false);
  await hydrated(page.locator('body a').first());
  await page.route('**/_next/static/lost.js', route => route.abort('aborted'));
  await page.evaluate(() => new Promise(resolve => {
    const script = document.createElement('script');
    script.src = '/_next/static/lost.js';
    script.onerror = resolve;
    document.head.append(script);
  }));
  await page.waitForTimeout(12_000);
  expect(seen.visits).toBe(1);
});
