import { expect, test } from '@playwright/test';

// Demo mode: Explorar lists the demo catalog. Back from a game must land where the list was left
// (docs/phase3-redesign.md › Navegação), with the browser's Back and with the app's "‹ Voltar".
test.use({ viewport: { width: 390, height: 844 } });

// The demo catalog fits in about one screen: a tall block above the grid makes the cards sit deep
// in the page, as they do after loading more pages of the real catalog.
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
  test(`Explorar keeps its scroll position on Back (${back})`, async ({ page }) => {
    await page.goto('/jogos');
    const cards = page.locator('main a[href^="/jogos/"]');
    await expect(cards.first()).toBeVisible({ timeout: 30_000 });
    const target = cards.nth(Math.floor((await cards.count()) / 2));
    const href = await target.getAttribute('href');
    // Compile the game route first: a dev server's first compile can turn the click into a full reload.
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
