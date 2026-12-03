import { expect, test, type Locator, type Page } from '@playwright/test';
import { formatMonth, monthClosingLabels, monthKey, shiftMonth } from '@clube-do-jogo/domain';

async function closeQuickVoting(page: Page) {
  const deck = page.getByRole('dialog', { name: 'Votação rápida' });
  if (await deck.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) {
    await page.keyboard.press('Escape');
    await expect(deck).toBeHidden();
  }
}

function textContrast(target: Locator) {
  return target.evaluate(element => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const luminance = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [red, green, blue] = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
        .map(channel => channel / 255)
        .map(channel => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const style = getComputedStyle(element);
    const [light, dark] = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
  });
}

test('estante, gráfico sem distorção, volta para a discussão e contraste do botão em todos os temas', async ({ page }) => {
  const closedMonth = shiftMonth(monthKey(), -1);
  await page.goto('/c/clube-do-jogo');
  await closeQuickVoting(page);

  await page.getByRole('tab', { name: 'Estante', exact: true }).click();
  await expect(page).toHaveURL(/\/c\/clube-do-jogo\?aba=estante$/);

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
    await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
    await expect.poll(() => textContrast(cta), { message: theme }).toBeGreaterThanOrEqual(4.5);
  }
});
