import { expect, test, type Page } from '@playwright/test';

const WIDTH = 384;
const HEIGHT = 832;
const KEYBOARD = 330;
test.use({ viewport: { width: WIDTH, height: HEIGHT }, isMobile: true, hasTouch: true });

const keyboard = async (page: Page, open: boolean) => {
  await page.setViewportSize({ width: WIDTH, height: open ? HEIGHT - KEYBOARD : HEIGHT });
};
const typing = (page: Page) => page.evaluate(() => document.documentElement.hasAttribute('data-typing'));

test('the viewport asks Android to resize the page for the keyboard', async ({ page }) => {
  await page.goto('/jogos');
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /interactive-widget=resizes-content/);
});

test('the tab bar steps aside while typing and comes back when the keyboard is put away', async ({ page }) => {
  await page.goto('/jogos');
  const tabBar = page.locator('.shell-tabbar');
  const search = page.getByRole('searchbox', { name: 'Buscar jogos' });
  await expect(tabBar).toBeVisible({ timeout: 30_000 });

  await search.tap();
  await expect(tabBar).toBeHidden();
  await keyboard(page, true);
  await expect(tabBar).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--keyboard-shrink'))).toBe(`${KEYBOARD}px`);

  await keyboard(page, false);
  await expect(tabBar).toBeVisible();
  await expect(search).toBeFocused();
  await keyboard(page, true);
  await expect(tabBar).toBeHidden();

  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await keyboard(page, false);
  await expect(tabBar).toBeVisible();
  expect(await typing(page)).toBe(false);
});

test('a sheet ends right above the keyboard, with its field in view', async ({ page }) => {
  await page.goto('/jogos/hades');
  await page.getByRole('button', { name: 'Já joguei', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Já joguei' });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  const review = sheet.getByRole('textbox').first();
  await review.tap();
  await keyboard(page, true);

  const visible = HEIGHT - KEYBOARD;
  await expect
    .poll(async () => {
      const box = await sheet.boundingBox();
      return box && Math.round(box.y + box.height);
    })
    .toBe(visible);
  const box = (await sheet.boundingBox())!;
  expect(box.height).toBeLessThanOrEqual(visible * 0.92 + 1);
  await expect
    .poll(async () => {
      const field = await review.boundingBox();
      return Boolean(field && field.y >= box.y && field.y + field.height <= visible);
    })
    .toBe(true);
  await expect(sheet.getByRole('button', { name: 'Salvar' })).toBeInViewport();
});

async function installedApp(page: Page) {
  await page.addInitScript(() => {
    const keyboard = Object.assign(new EventTarget(), { overlaysContent: false, boundingRect: { height: 0 } });
    Object.defineProperty(navigator, 'virtualKeyboard', { value: keyboard, configurable: true });
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      const result = matchMedia(query);
      if (query.includes('display-mode: standalone')) Object.defineProperty(result, 'matches', { value: true });
      return result;
    };
    Object.assign(window, {
      slideKeyboard(height: number) {
        keyboard.boundingRect = { height };
        keyboard.dispatchEvent(new Event('geometrychange'));
      },
    });
  });
}
const slide = (page: Page, height: number) =>
  page.evaluate((value) => (window as unknown as { slideKeyboard: (height: number) => void }).slideKeyboard(value), height);
const focusedTag = (page: Page) => page.evaluate(() => document.activeElement?.tagName);

test('installed app: a search sheet stays still and shows its results above the keyboard', async ({ page }) => {
  await installedApp(page);
  await page.goto('/biblioteca/jogos');
  const add = page.getByRole('button', { name: 'Adicionar jogo' }).first();
  const sheet = page.getByRole('dialog', { name: /^Adicionar a/ });
  const search = sheet.getByRole('searchbox');
  await expect(add).toBeVisible({ timeout: 30_000 });
  await expect(async () => {
    if (!(await search.isVisible())) await add.tap();
    await expect(search).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
  await page.waitForTimeout(700);
  const resting = await sheet.boundingBox();
  await search.tap();
  await slide(page, KEYBOARD);
  await search.fill('ha');
  const result = sheet.getByRole('listitem').first();
  await expect(result).toBeVisible();
  await page.waitForTimeout(400);
  expect(await sheet.boundingBox()).toEqual(resting);
  const box = (await result.boundingBox())!;
  expect(box.y + box.height).toBeLessThan(HEIGHT - KEYBOARD);

  await search.press('Enter');
  expect(await focusedTag(page)).not.toBe('INPUT');
});

test('installed app: a sheet shorter than the keyboard rests on it, and goes back', async ({ page }) => {
  await installedApp(page);
  await page.goto('/jogos');
  await expect(page.locator('html')).toHaveAttribute('data-kb-overlay', '', { timeout: 30_000 });
  await page.evaluate(() => {
    const sheet = document.createElement('div');
    sheet.className = 'ui-sheet';
    sheet.style.cssText = 'position:fixed;left:0;right:0;height:240px;z-index:999';
    sheet.innerHTML = '<div data-kb-pad="" style="margin-top:60px;height:180px"><input aria-label="Código"></div>';
    document.body.append(sheet);
  });
  const sheet = page.locator('.ui-sheet');
  const bottom = async () => {
    const box = (await sheet.boundingBox())!;
    return Math.round(box.y + box.height);
  };
  expect(await bottom()).toBe(HEIGHT);
  await page.getByLabel('Código').focus();
  await slide(page, KEYBOARD);
  await expect.poll(bottom).toBe(HEIGHT - KEYBOARD);
  await slide(page, 0);
  await expect.poll(bottom).toBe(HEIGHT);
});
