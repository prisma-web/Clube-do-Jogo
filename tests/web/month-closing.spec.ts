import { expect, test, type Page } from '@playwright/test';
import { formatMonth, monthKey, shiftMonth } from '@clube-do-jogo/domain';

async function closeQuickVoting(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: /Agora não|Fechar novidades/ }).first().click({ timeout: 2_000 }).catch(() => undefined);
  const close = page.getByRole('button', { name: 'Fechar votação rápida' });
  await close.click({ timeout: 5_000 }).catch(() => undefined);
  await expect(close).toBeHidden();
}

test('estante, gráfico sem distorção, volta para a discussão e contraste nos temas claros', async ({ page }) => {
  await page.goto('/jogo-do-mes');
  await closeQuickVoting(page);

  await page.getByRole('tab', { name: 'Progresso' }).click();
  await expect(page.getByRole('tab', { name: 'Progresso' })).toHaveAttribute('aria-selected', 'true');

  const entry = page.locator('.club-shelf-entry');
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(page).toHaveURL(/\/estante$/);

  const backCover = page.locator('.month-back-cover');
  await expect(backCover).toBeVisible();
  await expect(backCover).toContainText('Outer Wilds');
  await expect(backCover).toContainText(formatMonth(shiftMonth(monthKey(), -1)));
  await expect(backCover).not.toContainText('escolha de');

  const story = page.locator('.month-story');
  await expect(story.locator('svg text')).toHaveCount(0);
  expect(await story.locator('.month-story-marker').count()).toBeGreaterThanOrEqual(1);
  await expect(story.locator('.month-story-marker').first()).toBeVisible();

  await backCover.getByRole('button', { name: /Ver a discussão de/ }).click();
  await expect(page).toHaveURL(/\/jogo-do-mes\?section=timeline$/);

  const closingPost = page.locator('.month-closing-post');
  await expect(closingPost).toBeVisible();

  const cta = closingPost.locator('a.bg-violet-600');
  for (const theme of ['zelda', 'ori', 'cosmic-campfire']) {
    const expectedPrimaryOn = await page.evaluate(value => {
      document.documentElement.dataset.theme = value;
      const probe = document.createElement('span');
      probe.style.color = 'var(--primary-on)';
      document.body.appendChild(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    }, theme);

    expect(expectedPrimaryOn).not.toBe('rgb(255, 255, 255)');
    await expect(cta).toHaveCSS('color', expectedPrimaryOn);
  }
});
