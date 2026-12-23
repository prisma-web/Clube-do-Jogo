import { expect, test } from '@playwright/test';

test('na votação, os botões de cada jogo seguem a ordem do placar', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  const card = page.locator('li', { hasText: 'Cocoon' }).first();
  const choices = card.getByRole('button', { name: /^(Não|Neutro|Jogaria)(:|$)/ });
  await expect(choices).toHaveCount(3);
  const labels = await choices.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')?.split(':')[0]));
  expect(labels).toEqual(['Não', 'Neutro', 'Jogaria']);
});

test.describe('no celular', () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

  test('jogos empatados ficam no mesmo grupo e os botões de voto são baixos, iguais e fáceis de tocar', async ({ page }) => {
    await page.goto('/c/clube-do-jogo?aba=votacao');
    const medals = page.locator('[data-placement]');
    await expect(medals.first()).toBeVisible();
    const placements = await medals.evaluateAll(nodes => nodes.map(node => Number(node.getAttribute('data-placement'))));
    expect(placements).toEqual(placements.map((_, index) => index + 1));

    const groupSizes = await page.locator('section:has([data-placement])').evaluateAll(nodes => nodes.map(node => node.querySelectorAll('li').length));
    expect(Math.max(...groupSizes)).toBeGreaterThan(1);

    const sizes = await page.getByRole('main').getByRole('button', { name: /^(Não|Neutro|Jogaria):/ }).evaluateAll(nodes => nodes.map(node => {
      const { width, height } = node.getBoundingClientRect();
      return { width: Math.round(width), height: Math.round(height), target: parseFloat(getComputedStyle(node, '::after').height), cut: [...node.querySelectorAll('span')].some(label => label.scrollWidth > label.clientWidth) };
    }));
    expect(new Set(sizes.map(size => size.height)).size).toBe(1);
    expect(Math.max(...sizes.map(size => size.width)) - Math.min(...sizes.map(size => size.width))).toBeLessThanOrEqual(1);
    expect(Math.max(...sizes.map(size => size.height))).toBeLessThanOrEqual(40);
    expect(Math.min(...sizes.map(size => size.target))).toBeGreaterThanOrEqual(44);
    expect(sizes.some(size => size.cut)).toBe(false);
  });
});

test('quem votou abre no jogo tocado, e a folha seguinte troca de jogo', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  const rows = page.locator('li[data-game]').filter({ has: page.getByRole('button', { name: /Ver quem votou$/ }) });
  const sheet = page.getByRole('dialog', { name: 'Escolhas do clube' });
  await expect(rows.nth(1)).toBeVisible();
  for (const index of [1, 0]) {
    const id = await rows.nth(index).getAttribute('data-game');
    const title = (await rows.nth(index).locator('a.text-headline').innerText()).trim();
    await rows.nth(index).getByRole('button', { name: /Ver quem votou$/ }).click();
    await expect(sheet.getByRole('heading', { name: title })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`item=${id}`));
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  }
});
