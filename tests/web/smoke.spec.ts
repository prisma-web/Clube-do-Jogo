import { expect, test, type Page } from '@playwright/test';

// Demo mode (no Supabase): `/` is the public landing page; the app opens on the demo club.

/** The quick-voting deck opens over club screens when there are games to vote on: Esc closes it. */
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
  // The old cycle screen is now the club page itself.
  await page.goto('/c/clube-do-jogo/jogo-do-mes');
  await expect(page).toHaveURL(/\/c\/clube-do-jogo$/);
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible();
  await closeQuickVoting(page);

  await page.getByRole('link', { name: 'Votar', exact: true }).click();
  await expect(page).toHaveURL(/\/ranking$/);
  await expect(page.getByRole('heading', { name: 'Votação', exact: true })).toBeVisible();
});

test('legacy top-level club routes open the current club', async ({ page }) => {
  // The client redirect sends them to the last club used (or the first one); without a club, to /clubes.
  await page.goto('/jogo-do-mes');
  await expect(page).toHaveURL(/\/c\/clube-do-jogo$/);
  await page.goto('/ranking');
  await expect(page).toHaveURL(/\/c\/clube-do-jogo\/ranking$/);
});
