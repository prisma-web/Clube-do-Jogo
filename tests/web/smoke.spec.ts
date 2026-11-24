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

test('opens the demo club and its ranking', async ({ page }) => {
  await page.goto('/c/clube-do-jogo/jogo-do-mes');
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible();
  await closeQuickVoting(page);

  await page.getByRole('link', { name: 'Ranking' }).first().click();
  await expect(page).toHaveURL(/\/ranking$/);
  await expect(page.getByRole('heading', { name: 'Votação', exact: true })).toBeVisible();
});

test('legacy top-level club routes leave the old screens', async ({ page }) => {
  // The proxy sends hard navigations to the club list; in-app navigations go to the current club.
  await page.goto('/jogo-do-mes');
  await expect(page).toHaveURL(/\/clubes$/);
  await expect(page.getByRole('heading', { name: 'Clubes', exact: true })).toBeVisible();
  await page.goto('/ranking');
  await expect(page).toHaveURL(/\/clubes$/);
});
