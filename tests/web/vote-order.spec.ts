import { expect, test, type Page } from '@playwright/test';

async function closeQuickVoting(page: Page) {
  const deck = page.getByRole('dialog', { name: 'Votação rápida' });
  if (await deck.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) {
    await page.keyboard.press('Escape');
    await expect(deck).toBeHidden();
  }
}

test('na votação, os botões de cada jogo seguem a ordem do placar', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  await closeQuickVoting(page);
  const card = page.locator('li', { hasText: 'Cocoon' }).first();
  const choices = card.getByRole('button', { name: /^(Não|Neutro|Jogaria)(:|$)/ });
  await expect(choices).toHaveCount(3);
  const labels = await choices.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')?.split(':')[0]));
  expect(labels).toEqual(['Não', 'Neutro', 'Jogaria']);
});
