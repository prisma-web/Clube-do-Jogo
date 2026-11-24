import { expect, test, type Page } from '@playwright/test';

// Demo club (no Supabase): the quick deck opens on the club's voting page while there are
// unanswered games. "Neutro" is an answer: the game does not come back.

function deck(page: Page) {
  return page.getByRole('dialog', { name: 'Votação rápida' });
}

function cardTitle(page: Page) {
  return deck(page).getByRole('heading', { level: 3 });
}

async function currentTitle(page: Page) {
  await expect(cardTitle(page)).toBeVisible();
  return cardTitle(page).innerText();
}

test('a neutral answer stays answered when the tab regains focus', async ({ page }) => {
  await page.goto('/c/clube-do-jogo/ranking');
  const neutral = await currentTitle(page);
  await deck(page).getByRole('button', { name: 'Neutro' }).click();
  await expect(cardTitle(page)).not.toHaveText(neutral);
  const second = await currentTitle(page);

  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  // Let any refresh land before asserting nothing came back.
  await page.waitForTimeout(500);
  await expect(cardTitle(page)).toHaveText(second);
  await expect(cardTitle(page)).not.toHaveText(neutral);
});
