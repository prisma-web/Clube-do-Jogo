import { expect, test, type Page } from '@playwright/test';

async function closeQuickVoting(page: Page) {
  const deck = page.getByRole('dialog', { name: 'Votação rápida' });
  if (await deck.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) {
    await page.keyboard.press('Escape');
    await expect(deck).toBeHidden();
  }
}

test('conversation preview shows the replied message quote inside a reply bubble', async ({ page }) => {
  await page.goto('/c/clube-do-jogo');
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible();
  await closeQuickVoting(page);

  const card = page.getByRole('region', { name: 'Conversa' });
  await expect(card).toBeVisible();

  const replyItem = card.locator('li', { hasText: /Na segunda fase ele volta com a vida cheia/ });
  await expect(replyItem).toBeVisible();
  await expect(replyItem).toContainText('Caio Nunes');
  await expect(replyItem).toContainText(/Cheguei ao chefe final pela primeira vez hoje/);
});
