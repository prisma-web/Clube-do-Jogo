import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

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
    let loaded = false;
    let lost = 0;
    page.on('load', () => (loaded = true));
    await page.route('**/_next/static/**/*.js*', async (route) => {
      if (!loaded) return route.continue();
      const response = await route.fetch();
      if (!(await response.text()).includes('Seus clubes')) return route.fulfill({ response });
      lost += 1;
      return route.abort();
    });
    await page.goto('/inicio');
    await expect.poll(() => lost).toBeGreaterThan(0);
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Biblioteca' }).focus();
    await page.keyboard.press('Shift+F10');
    await expect(page.locator('.hold-list')).toBeVisible();
  });

  test('a page left behind by a deploy reloads only after the person is done typing', async ({ page }) => {
    let left = false;
    await page.route('**/_next/static/**/*.js*', (route) => (left ? route.fulfill({ status: 404, body: '' }) : route.continue()));
    page.on('load', () => (left = true));
    await page.goto('/jogos');
    await page.evaluate(() => Object.assign(window, { sameDocument: true }));
    const sameDocument = () => page.evaluate(() => 'sameDocument' in window);
    const search = page.getByRole('searchbox').or(page.getByRole('textbox')).first();
    await search.fill('zel');
    await page.waitForTimeout(9_000);
    expect(await sameDocument()).toBe(true);
    await expect(search).toHaveValue('zel');
    left = false;
    await search.fill('');
    await search.blur();
    left = true;
    await expect.poll(sameDocument, { timeout: 15_000 }).toBe(false);
  });
});
