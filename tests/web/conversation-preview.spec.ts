import { expect, test } from '@playwright/test';
import { keepQuickVotingClosed } from './quick-voting';

test('conversation preview shows the replied message quote inside a reply bubble', async ({ page }) => {
  await keepQuickVotingClosed(page);
  await page.goto('/c/clube-do-jogo');
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible();

  const card = page.getByRole('region', { name: 'Conversa' });
  await expect(card).toBeVisible();

  const replyItem = card.locator('li', { hasText: /Na segunda fase ele volta com a vida cheia/ });
  await expect(replyItem).toBeVisible();
  await expect(replyItem).toContainText('Caio Nunes');
  await expect(replyItem).toContainText(/Cheguei ao chefe final pela primeira vez hoje/);
});
