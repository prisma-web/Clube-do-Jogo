import { expect, test } from '@playwright/test';

// Demo mode (no Supabase): `/` is the public landing page; the app opens on the demo club.
test('shows the public landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: /Escolham juntos/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Entrar', exact: true })).toBeVisible();
});

test('opens the demo club and its ranking', async ({ page }) => {
  await page.goto('/c/clube-do-jogo/jogo-do-mes');
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible();

  await page.getByRole('link', { name: 'Ranking' }).first().click();
  await expect(page).toHaveURL(/\/ranking$/);
  // The quick-voting deck may open over the ranking: Esc closes the top layer.
  const deck = page.getByRole('dialog', { name: /Votação rápida/ });
  if (await deck.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await page.keyboard.press('Escape');
    await expect(deck).toBeHidden();
  }
  await expect(page.getByRole('heading', { name: /Votação para/ })).toBeVisible();
});

test('legacy top-level club routes land on the current club', async ({ page }) => {
  await page.goto('/jogo-do-mes');
  await expect(page).toHaveURL(/\/c\/clube-do-jogo\/jogo-do-mes$/);
  await page.goto('/ranking');
  await expect(page).toHaveURL(/\/c\/clube-do-jogo\/ranking$/);
});
