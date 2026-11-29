import { expect, test, type Page } from '@playwright/test';

async function closeQuickVoting(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: /Agora não|Fechar novidades/ }).first().click({ timeout: 2_000 }).catch(() => undefined);
  const close = page.getByRole('button', { name: 'Fechar votação rápida' });
  await close.click({ timeout: 5_000 }).catch(() => undefined);
  await expect(close).toBeHidden();
}

test('cartões de selo mostram a barra lateral colorida nos temas e a medalha abre popover no ranking', async ({ page }) => {
  await page.goto('/perfil');
  await closeQuickVoting(page);

  const shelf = page.getByTestId('club-badges');
  await expect(shelf).toBeVisible();

  for (const theme of ['original', 'nier', 'zelda', 'crossing']) {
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

  await page.goto('/ranking');
  await closeQuickVoting(page);

  await page.locator('article.ranking-card .preference-summary [data-choice="would_play"]').first().click();
  const dialog = page.getByRole('dialog', { name: 'Escolhas do clube' });
  await expect(dialog).toBeVisible();

  const medal = dialog.locator('.club-badge-medal').first();
  await expect(medal).toBeVisible();
  await medal.click();

  await expect(page.locator('.club-badge-popover')).toBeVisible();
  await expect(page).toHaveURL(/\/ranking$/);
});
