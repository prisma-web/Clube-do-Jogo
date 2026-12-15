import { expect, test, type Locator, type Page } from '@playwright/test';

const wantButton = (page: Page) => page.getByRole('main').getByRole('button', { name: 'Quero jogar' });

async function wantGame(page: Page) {
  await page.goto('/jogos/hollow-knight');
  await expect(wantButton(page)).toHaveAttribute('aria-pressed', 'false');
  await wantButton(page).click();
  await expect(wantButton(page)).toHaveAttribute('aria-pressed', 'true');
  const toast = page.locator('.ui-toast');
  await expect(toast.getByRole('button', { name: 'Desfazer' })).toBeVisible();
  await page.waitForTimeout(400);
  return toast;
}

async function dragWithMouse(page: Page, target: Locator, dx: number, steps = 10, pause = 30) {
  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= steps; step++) {
    await page.mouse.move(x + (dx * step) / steps, y);
    await page.waitForTimeout(pause);
  }
  await page.waitForTimeout(150);
  await page.mouse.up();
}

for (const direction of [1, -1]) {
  test(`dragging the toast ${direction > 0 ? 'right' : 'left'} with the mouse closes it without undoing`, async ({ page }) => {
    const toast = await wantGame(page);
    const width = (await toast.boundingBox())!.width;
    await dragWithMouse(page, toast, direction * width * 0.6);
    await expect(toast).toHaveCount(0, { timeout: 2000 });
    await expect(wantButton(page)).toHaveAttribute('aria-pressed', 'true');
  });
}

test('a short drag, even starting on Desfazer, springs back and does not undo', async ({ page }) => {
  const toast = await wantGame(page);
  const undo = toast.getByRole('button', { name: 'Desfazer' });
  await dragWithMouse(page, undo, 30);
  await expect(toast).toBeVisible();
  await expect.poll(() => toast.evaluate((node) => getComputedStyle(node).translate)).toMatch(/^(0px|none)$/);
  await expect(wantButton(page)).toHaveAttribute('aria-pressed', 'true');
  await undo.click();
  await expect(wantButton(page)).toHaveAttribute('aria-pressed', 'false');
});

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('swiping the toast with a finger closes it without undoing', async ({ page }) => {
    const toast = await wantGame(page);
    const box = (await toast.boundingBox())!;
    const y = box.y + box.height / 2;
    const start = box.x + box.width * 0.2;
    const session = await page.context().newCDPSession(page);
    const touch = (type: string, x?: number) =>
      session.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: x === undefined ? [] : [{ x, y }] });
    await touch('touchStart', start);
    for (let step = 1; step <= 10; step++) await touch('touchMove', start + (box.width * 0.6 * step) / 10);
    await touch('touchEnd');
    await expect(toast).toHaveCount(0, { timeout: 2000 });
    await expect(wantButton(page)).toHaveAttribute('aria-pressed', 'true');
  });
});

test('swiping a toast over the quick voting deck closes only the toast', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  await page.getByRole('button', { name: 'Votar rápido' }).click();
  const deck = page.getByRole('dialog', { name: 'Votação rápida' });
  await expect(deck.getByRole('heading', { level: 3 })).toBeVisible();
  await deck.getByRole('button', { name: 'Jogaria' }).click({ force: true });
  const toast = page.locator('.ui-toast');
  await expect(toast).toContainText('Limite de');
  await page.waitForTimeout(400);
  await dragWithMouse(page, toast, (await toast.boundingBox())!.width * 0.6);
  await expect(toast).toHaveCount(0, { timeout: 2000 });
  await expect(deck).toBeVisible();
});
