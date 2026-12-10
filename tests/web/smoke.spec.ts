import { expect, test, type Page } from '@playwright/test';

async function closeQuickVoting(page: Page) {
  const deck = page.getByRole('dialog', { name: 'Votação rápida' });
  if (await deck.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) {
    await page.keyboard.press('Escape');
    await expect(deck).toBeHidden();
  }
}

test('shows the public landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: /Escolham juntos/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Entrar', exact: true })).toBeVisible();
});

test('opens the demo club page and its voting', async ({ page }) => {
  await page.goto('/c/clube-do-jogo/jogo-do-mes');
  await expect(page).toHaveURL(/\/c\/clube-do-jogo$/);
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible();
  await closeQuickVoting(page);

  await page.getByRole('tab', { name: 'Votação', exact: true }).click();
  await expect(page).toHaveURL(/\/c\/clube-do-jogo\?aba=votacao$/);
  await closeQuickVoting(page);
  await expect(page.getByRole('button', { name: 'Adicionar jogo à votação' })).toBeVisible();
});

test('legacy top-level club routes open the current club', async ({ page }) => {
  await page.goto('/jogo-do-mes');
  await expect(page).toHaveURL(/\/c\/clube-do-jogo$/);
  await page.goto('/ranking');
  await expect(page).toHaveURL(/\/c\/clube-do-jogo\?aba=votacao$/);
});

test('the old club subpages open their tab', async ({ page }) => {
  for (const [path, tab] of [['ranking', 'Votação'], ['membros', 'Membros'], ['estante', 'Estante'], ['ciclos', 'Estante']]) {
    await page.goto(`/c/clube-do-jogo/${path}`);
    await closeQuickVoting(page);
    await expect(page.getByRole('tab', { name: tab, exact: true })).toHaveAttribute('aria-selected', 'true');
  }
});

test('entering, reloading and leaving a club keeps the theme of the person', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('clube-do-jogo:theme', 'deluxe');
    const seen: (string | undefined)[] = [];
    Object.assign(window, { seenThemes: seen });
    new MutationObserver(() => seen.push(document.documentElement.dataset.theme))
      .observe(document, { subtree: true, attributes: true, attributeFilter: ['data-theme'] });
  });
  const themes = () => page.evaluate(() => [
    ...new Set([...(window as unknown as { seenThemes: string[] }).seenThemes, document.documentElement.dataset.theme]),
  ]);
  await page.goto('/biblioteca/diario');
  await expect(page).toHaveURL(/\/biblioteca\?aba=diario$/);
  await expect(page.getByRole('tab', { name: 'Diário', selected: true })).toBeVisible();
  await page.getByRole('link', { name: /Clube do Jogo/ }).last().click();
  await expect(page).toHaveURL(/\/c\/clube-do-jogo/);
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible();
  expect(await themes()).toEqual(['deluxe']);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible();
  expect(await themes()).toEqual(['deluxe']);
  await page.getByRole('link', { name: 'Biblioteca' }).first().click();
  await expect(page).toHaveURL(/\/biblioteca$/);
  expect(await themes()).toEqual(['deluxe']);
});
