import { expect, test, type Page } from '@playwright/test';

// Demo mode, a phone: the on-screen keyboard (docs/design-system.md › Celulares pequenos › Teclado na tela).
// With `interactive-widget=resizes-content`, Android's keyboard shrinks the layout viewport: a smaller viewport is
// what the page sees when it opens, so resizing the viewport stands in for it here.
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

  // Android's Back hides the keyboard and keeps the focus.
  await keyboard(page, false);
  await expect(tabBar).toBeVisible();
  await expect(search).toBeFocused();
  // Tapping the field again raises it.
  await keyboard(page, true);
  await expect(tabBar).toBeHidden();

  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await keyboard(page, false);
  await expect(tabBar).toBeVisible();
  expect(await typing(page)).toBe(false);
});

test('a sheet ends right above the keyboard, with its field in view', async ({ page }) => {
  await page.goto('/jogos');
  await page.getByRole('button', { name: 'Filtros' }).click();
  const sheet = page.getByRole('dialog', { name: 'Filtros' });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  const year = sheet.getByRole('spinbutton', { name: 'Ano de lançamento' });
  await year.tap();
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
  const field = (await year.boundingBox())!;
  expect(field.y).toBeGreaterThanOrEqual(box.y);
  expect(field.y + field.height).toBeLessThanOrEqual(visible);
  await expect(sheet.getByRole('button', { name: 'Fechar' })).toBeInViewport();
});
