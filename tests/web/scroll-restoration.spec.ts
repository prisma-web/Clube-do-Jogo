import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'main::before{content:"";display:block;height:2400px}';
      document.head.appendChild(style);
    });
  });
});

const scrollY = (page: import('@playwright/test').Page) => page.evaluate(() => Math.round(window.scrollY));

for (const back of ['browser', 'app'] as const) {
  test(`Buscar keeps its scroll position on Back (${back})`, async ({ page }) => {
    await page.goto('/jogos');
    const cards = page.locator('main a[href^="/jogos/"]');
    await expect(cards.first()).toBeVisible({ timeout: 30_000 });
    const target = cards.nth(Math.floor((await cards.count()) / 2));
    const href = await target.getAttribute('href');
    await page.request.get(href!);
    await target.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 80));
    await page.waitForTimeout(500);
    const before = await scrollY(page);
    expect(before).toBeGreaterThan(2000);

    await target.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect.poll(() => scrollY(page)).toBeLessThan(before);

    if (back === 'browser') await page.goBack();
    else await page.getByRole('button', { name: 'Voltar' }).first().click();
    await expect(page).toHaveURL(/\/jogos$/);
    await expect.poll(() => scrollY(page), { timeout: 5_000 }).toBeGreaterThan(before - 40);
    expect(Math.abs((await scrollY(page)) - before)).toBeLessThanOrEqual(40);
  });
}

test('Voltar stays in the app when the first page of the visit redirected', async ({ page }) => {
  await page.goto('/conta');
  await expect(page.locator('html[data-scene="live"]')).toBeAttached({ timeout: 30_000 });
  await page.evaluate(() => (window as unknown as { next: { router: { replace(href: string): void } } }).next.router.replace('/c/clube-do-jogo/jogo-do-mes?section=timeline'));
  await expect(page).toHaveURL(/\/c\/clube-do-jogo\/conversa$/);
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Voltar' }).first().click();
  await expect(page).toHaveURL(/\/c\/clube-do-jogo$/);
});
