import { expect, test, type Page } from '@playwright/test';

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
  await page.goto('/c/clube-do-jogo?aba=votacao');
  const neutral = await currentTitle(page);
  await deck(page).getByRole('button', { name: 'Neutro' }).click();
  await expect(cardTitle(page)).not.toHaveText(neutral);
  const second = await currentTitle(page);

  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(500);
  await expect(cardTitle(page)).toHaveText(second);
  await expect(cardTitle(page)).not.toHaveText(neutral);
});

test('"Não" waits for a reason: closing the reason sheet puts the card back, confirming moves on', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  const first = await currentTitle(page);
  const position = deck(page).getByLabel(/^Jogo \d+ de \d+$/);
  const counter = await position.innerText();

  await deck(page).getByRole('button', { name: 'Não' }).click();
  const reason = page.getByRole('dialog', { name: 'Por que você não jogaria?' });
  await expect(reason).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(reason).toBeHidden();
  await expect(deck(page)).toBeVisible();
  await expect(cardTitle(page)).toHaveText(first);
  await expect(position).toHaveText(counter);

  await deck(page).getByRole('button', { name: 'Não' }).click();
  await expect(reason).toBeVisible();
  await reason.getByRole('button', { name: 'Longo demais para o ciclo' }).click();
  await reason.getByRole('button', { name: 'Confirmar Não' }).click();
  await expect(reason).toBeHidden();
  await expect(deck(page)).toBeVisible();
  await expect(cardTitle(page)).not.toHaveText(first);
});

test('swiping left past the threshold asks for the reason before voting', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  const first = await currentTitle(page);
  const box = (await cardTitle(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++) await page.mouse.move(box.x + box.width / 2 - step * 16, box.y + box.height / 2);
  await page.mouse.up();
  const reason = page.getByRole('dialog', { name: 'Por que você não jogaria?' });
  await expect(reason).toBeVisible();
  await reason.getByRole('button', { name: 'Fechar' }).click();
  await expect(reason).toBeHidden();
  await expect(deck(page)).toBeVisible();
  await expect(cardTitle(page)).toHaveText(first);
});
