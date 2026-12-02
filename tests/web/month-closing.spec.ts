import { expect, test, type Page } from '@playwright/test';
import { formatMonth, monthClosingLabels, monthKey, shiftMonth } from '@clube-do-jogo/domain';

async function closeQuickVoting(page: Page) {
  const deck = page.getByRole('dialog', { name: 'Votação rápida' });
  if (await deck.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) {
    await page.keyboard.press('Escape');
    await expect(deck).toBeHidden();
  }
}

test('estante, gráfico sem distorção, volta para a discussão e contraste do botão em todos os temas', async ({ page }) => {
  const closedMonth = shiftMonth(monthKey(), -1);
  await page.goto('/c/clube-do-jogo');
  await closeQuickVoting(page);

  const entry = page.locator('.club-shelf-entry');
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(page).toHaveURL(/\/c\/clube-do-jogo\/estante$/);

  const backCover = page.locator('.month-back-cover');
  await expect(backCover).toBeVisible();
  await expect(backCover).toContainText('Outer Wilds');
  await expect(backCover).toContainText(formatMonth(closedMonth));
  await expect(backCover).not.toContainText('escolha de');

  const story = page.locator('.month-story');
  await expect(story.locator('svg text')).toHaveCount(0);
  expect(await story.locator('.month-story-marker').count()).toBeGreaterThanOrEqual(1);
  await expect(story.locator('.month-story-marker').first()).toBeVisible();

  await backCover.getByRole('link', { name: /Ver a discussão de/ }).click();
  await expect(page).toHaveURL(new RegExp(`/c/clube-do-jogo/ciclos/${closedMonth}$`));

  const closingPost = page.locator('.month-closing-post');
  await expect(closingPost).toBeVisible();

  const cta = closingPost.getByRole('link', { name: monthClosingLabels.openShelf });
  for (const theme of ['original', 'deluxe', 'retro-tech', 'peaceful-island', 'luminous-grove', 'cosmic-campfire']) {
    const expected = await page.evaluate(value => {
      document.documentElement.dataset.theme = value;
      const probe = document.createElement('span');
      probe.style.color = 'var(--accent-fg)';
      document.body.appendChild(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    }, theme);
    await expect(cta).toHaveCSS('color', expected);
  }
});
