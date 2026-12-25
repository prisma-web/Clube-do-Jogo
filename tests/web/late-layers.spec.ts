import { expect, test, type Page } from '@playwright/test';
import { hydrated } from './hydration';

test.use({ serviceWorkers: 'block' });
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

async function holdScriptsAfterLoad(page: Page, path: string) {
  let loaded = false;
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_next/static/**/*.js*', async (route) => {
    if (loaded) await released;
    await route.continue();
  });
  page.on('load', () => (loaded = true));
  await page.goto(path);
  return release;
}

test.describe('member layers that arrive late', () => {
  test('a sheet asked for on one page does not open on the next', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const release = await holdScriptsAfterLoad(page, '/biblioteca?aba=diario');
    await page.locator('header.shell-topbar button').first().click();
    await page.locator('nav.shell-tabbar a').first().click();
    await page.waitForTimeout(500);
    release();
    await expect(page).toHaveURL(/\/inicio/);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('Escape cancels a menu that is still loading', async ({ page }) => {
    await page.setViewportSize({ width: 1300, height: 900 });
    const release = await holdScriptsAfterLoad(page, '/inicio');
    const library = page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Biblioteca' });
    await hydrated(library);
    await library.focus();
    await page.keyboard.press('Shift+F10');
    await page.keyboard.press('Escape');
    release();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    await expect(page.locator('.hold-list')).toHaveCount(0);
    await page.keyboard.press('Shift+F10');
    await expect(page.locator('.hold-list')).toBeVisible();
  });

  test('a notice shows even when no script loads after the page settles', async ({ page }) => {
    await page.goto('/jogos/hades');
    await page.waitForTimeout(6_000);
    await page.route('**/_next/static/**/*.js*', (route) => route.abort());
    await page.locator('main').getByRole('button', { name: /quero jogar/i }).first().click();
    await expect(page.locator('.ui-toast').first()).toBeVisible();
  });

  test('a menu works while the code of another layer is lost', async ({ page }) => {
    await page.setViewportSize({ width: 1300, height: 900 });
    const atOpening = new Set<string>();
    const switcher = new Set<string>();
    let loaded = false;
    page.on('load', () => (loaded = true));
    page.on('response', async (response) => {
      const { pathname } = new URL(response.url());
      if (!pathname.endsWith('.js')) return;
      if (!loaded) atOpening.add(pathname);
      else if (/title: ?"Seus clubes"/.test(await response.text().catch(() => ''))) switcher.add(pathname);
    });
    await page.goto('/inicio');
    await expect.poll(() => [...switcher].filter((path) => !atOpening.has(path)).length).toBeGreaterThan(0);
    const lost = [...switcher].filter((path) => !atOpening.has(path));
    await page.route((url) => lost.includes(url.pathname), (route) => route.abort());
    await page.goto('/inicio');
    const library = page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Biblioteca' });
    await hydrated(library);
    await library.focus();
    await page.keyboard.press('Shift+F10');
    await expect(page.locator('.hold-list')).toBeVisible();
  });

  test('a page left behind by a deploy reloads only after the person is done typing', async ({ page }) => {
    let loads = 0;
    let deployed = false;
    page.on('load', () => (loads += 1));
    await page.route('**/_next/static/**/*.js*', (route) => (deployed ? route.fulfill({ status: 404, body: '' }) : route.continue()));
    await page.addInitScript(() => {
      window.requestIdleCallback = () => 0;
    });
    await page.goto('/jogos');
    const search = page.getByRole('searchbox', { name: 'Buscar jogos' });
    await hydrated(search);
    deployed = true;
    await search.fill('zel');
    await page.waitForTimeout(9_000);
    expect(loads).toBe(1);
    await expect(search).toHaveValue('zel');
    await search.fill('');
    await search.blur();
    await expect.poll(() => loads, { timeout: 15_000 }).toBe(2);
  });
});
