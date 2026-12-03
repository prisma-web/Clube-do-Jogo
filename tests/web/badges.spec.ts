import { expect, test, type Page } from '@playwright/test';

async function closeQuickVoting(page: Page) {
  const deck = page.getByRole('dialog', { name: 'Votação rápida' });
  if (await deck.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) {
    await page.keyboard.press('Escape');
    await expect(deck).toBeHidden();
  }
}

test('cartões de selo mostram a barra lateral colorida nos temas e a medalha abre popover no ranking', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=estante');
  await closeQuickVoting(page);

  const shelf = page.getByTestId('club-badges');
  await expect(shelf).toBeVisible();

  for (const theme of ['original', 'retro-tech', 'deluxe', 'peaceful-island']) {
    await page.evaluate(value => {
      document.documentElement.dataset.theme = value;
    }, theme);

    const cards = await shelf.locator('.club-badge-card[data-badge-kind]').evaluateAll(nodes =>
      nodes.map(node => {
        const style = getComputedStyle(node);
        return {
          kind: node.getAttribute('data-badge-kind'),
          borderLeftWidth: style.borderLeftWidth,
          borderLeftColor: style.borderLeftColor,
          borderTopColor: style.borderTopColor,
        };
      }),
    );

    expect(cards.map(card => card.kind)).toEqual(['finish_streak', 'comment_of_month', 'first_finisher']);
    for (const card of cards) {
      expect(card.borderLeftWidth).toBe('3px');
      expect(card.borderLeftColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(card.borderLeftColor).not.toBe(card.borderTopColor);
    }
    expect(new Set(cards.map(card => card.borderLeftColor)).size).toBe(3);
  }

  await page.goto('/c/clube-do-jogo?aba=votacao');
  await closeQuickVoting(page);

  await page.getByRole('button', { name: /Ver quem votou/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Escolhas do clube' });
  await expect(dialog).toBeVisible();

  const medal = dialog.locator('.club-badge-medal').first();
  await expect(medal).toBeVisible();
  await medal.click();

  await expect(page.locator('.club-badge-popover')).toBeVisible();
  await expect(page).toHaveURL(/\/c\/clube-do-jogo\?aba=votacao/);
});
