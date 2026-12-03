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

test('jogos empatados ficam no mesmo grupo e os botões de voto têm o mesmo tamanho', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/c/clube-do-jogo?aba=votacao');
  await closeQuickVoting(page);
  const medals = page.locator('[data-placement]');
  await expect(medals.first()).toBeVisible();
  const placements = await medals.evaluateAll(nodes => nodes.map(node => Number(node.getAttribute('data-placement'))));
  expect(placements).toEqual(placements.map((_, index) => index + 1));

  const groupSizes = await page.locator('section:has([data-placement])').evaluateAll(nodes => nodes.map(node => node.querySelectorAll('li').length));
  expect(Math.max(...groupSizes)).toBeGreaterThan(1);

  const sizes = await page.getByRole('main').getByRole('button', { name: /^(Não|Neutro|Jogaria):/ }).evaluateAll(nodes => nodes.map(node => {
    const { width, height } = node.getBoundingClientRect();
    return { width: Math.round(width), height: Math.round(height), cut: node.scrollWidth > node.clientWidth };
  }));
  expect(new Set(sizes.map(size => size.height)).size).toBe(1);
  expect(Math.max(...sizes.map(size => size.width)) - Math.min(...sizes.map(size => size.width))).toBeLessThanOrEqual(1);
  expect(Math.min(...sizes.map(size => size.height))).toBeGreaterThanOrEqual(44);
  expect(sizes.some(size => size.cut)).toBe(false);
});
