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

async function dragCard(page: Page, dx: number, dy: number) {
  const box = (await deck(page).locator('[data-deck-card="top"]').boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++) await page.mouse.move(x + (dx * step) / 10, y + (dy * step) / 10);
  await page.mouse.up();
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
  await dragCard(page, -160, 0);
  const reason = page.getByRole('dialog', { name: 'Por que você não jogaria?' });
  await expect(reason).toBeVisible();
  await reason.getByRole('button', { name: 'Fechar' }).click();
  await expect(reason).toBeHidden();
  await expect(deck(page)).toBeVisible();
  await expect(cardTitle(page)).toHaveText(first);
});

test('swiping down answers Neutro and swiping up puts the card back', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  const first = await currentTitle(page);
  const position = deck(page).getByLabel(/^Jogo \d+ de \d+$/);
  const counter = await position.innerText();

  await dragCard(page, 0, -180);
  await page.waitForTimeout(600);
  await expect(cardTitle(page)).toHaveText(first);
  await expect(position).toHaveText(counter);

  await dragCard(page, 0, 180);
  await expect(cardTitle(page)).not.toHaveText(first);
  await expect(position).not.toHaveText(counter);
  await expect(page.getByRole('dialog', { name: 'Por que você não jogaria?' })).toBeHidden();
});

test('the deck shows no helper text and a blocked "Jogaria" explains the limit instead of voting', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  const first = await currentTitle(page);
  await expect(deck(page)).not.toContainText('Arraste');
  await expect(deck(page)).not.toContainText('usados');
  const wouldPlay = deck(page).getByRole('button', { name: 'Jogaria' });
  await expect(wouldPlay).toHaveAttribute('aria-disabled', 'true');

  await wouldPlay.click({ force: true });
  await expect(page.getByText(/Você já usou \d+ “Jogaria”/)).toBeVisible();
  await expect(cardTitle(page)).toHaveText(first);

  await dragCard(page, 180, 0);
  await page.waitForTimeout(600);
  await expect(cardTitle(page)).toHaveText(first);
});

test('tapping the card opens the game, and Back returns to the same card, counter and scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/c/clube-do-jogo?aba=votacao');
  await currentTitle(page);
  await page.keyboard.press('Escape');
  await expect(deck(page)).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 420));
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(200);
  const scrollY = await page.evaluate(() => Math.round(window.scrollY));
  await page.getByRole('button', { name: 'Votar rápido' }).evaluate((button: HTMLElement) => button.click());

  for (let answered = 0; answered < 2; answered++) {
    const shown = await currentTitle(page);
    await deck(page).getByRole('button', { name: 'Neutro' }).click();
    await expect(cardTitle(page)).not.toHaveText(shown);
  }
  const title = await currentTitle(page);
  const counter = await deck(page).getByLabel(/^Jogo \d+ de \d+$/).innerText();
  expect(counter.startsWith('3 de')).toBe(true);

  const box = (await deck(page).locator('[data-deck-card="top"]').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForURL(/\/jogos\//);

  await page.goBack();
  await expect(deck(page)).toBeVisible();
  await expect(cardTitle(page)).toHaveText(title);
  await expect(deck(page).getByLabel(/^Jogo \d+ de \d+$/)).toHaveText(counter);
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(scrollY);
});

test('a drag that ends on the card does not open the game', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  const first = await currentTitle(page);
  await dragCard(page, 40, 10);
  await page.waitForTimeout(600);
  expect(new URL(page.url()).pathname).toBe('/c/clube-do-jogo');
  await expect(cardTitle(page)).toHaveText(first);
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`at ${viewport.width}px the deck covers the viewport and nothing can clip the card`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/c/clube-do-jogo?aba=votacao');
    await currentTitle(page);
    const overlay = await deck(page).boundingBox();
    const layout = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
    expect(overlay).toEqual({ x: 0, y: 0, ...layout });
    const clipping = await page.locator('[data-deck-card="top"]').evaluate(card => {
      const found: string[] = [];
      let fixed = false;
      for (let node = card.parentElement; node && node !== document.documentElement; node = node.parentElement) {
        const style = getComputedStyle(node);
        const name = `${node.tagName}.${node.className}`;
        if (fixed) {
          if (style.transform !== 'none' || style.filter !== 'none' || style.backdropFilter !== 'none' || style.contain !== 'none' || style.perspective !== 'none')
            found.push(`contains the overlay: ${name}`);
          continue;
        }
        if (style.overflowX !== 'visible' || style.overflowY !== 'visible' || style.clipPath !== 'none' || style.contain !== 'none')
          found.push(`clips: ${name}`);
        if (style.position === 'fixed') fixed = true;
      }
      return fixed ? found : ['no fixed overlay'];
    });
    expect(clipping).toEqual([]);
  });
}

test('Escape closes the deck and gives focus back to the page', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  await currentTitle(page);
  await page.keyboard.press('Escape');
  await expect(deck(page)).toBeHidden();
  await page.getByRole('button', { name: 'Votar rápido' }).focus();
  await page.keyboard.press('Enter');
  await currentTitle(page);
  await expect(deck(page).getByRole('button', { name: 'Fechar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(deck(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Votar rápido' })).toBeFocused();
});
