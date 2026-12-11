import { expect, test, type Page } from '@playwright/test';

async function closeQuickVoting(page: Page) {
  const deck = page.getByRole('dialog', { name: 'Votação rápida' });
  if (await deck.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) {
    await page.keyboard.press('Escape');
    await expect(deck).toBeHidden();
  }
}

test('shows the public landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: /Escolham juntos/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Entrar', exact: true })).toBeVisible();
});

test('opens the demo club page and its voting', async ({ page }) => {
  await page.goto('/c/clube-do-jogo/jogo-do-mes');
  await expect(page).toHaveURL(/\/c\/clube-do-jogo$/);
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible();
  await closeQuickVoting(page);

  await page.getByRole('tab', { name: 'Votação', exact: true }).click();
  await expect(page).toHaveURL(/\/c\/clube-do-jogo\?aba=votacao$/);
  await closeQuickVoting(page);
  await expect(page.getByRole('button', { name: 'Adicionar jogo à votação' })).toBeVisible();
});

test('legacy top-level club routes open the current club', async ({ page }) => {
  await page.goto('/jogo-do-mes');
  await expect(page).toHaveURL(/\/c\/clube-do-jogo$/);
  await page.goto('/ranking');
  await expect(page).toHaveURL(/\/c\/clube-do-jogo\?aba=votacao$/);
});

test('the old club subpages open their tab', async ({ page }) => {
  for (const [path, tab] of [['ranking', 'Votação'], ['membros', 'Membros'], ['estante', 'Estante'], ['ciclos', 'Estante']]) {
    await page.goto(`/c/clube-do-jogo/${path}`);
    await closeQuickVoting(page);
    await expect(page.getByRole('tab', { name: tab, exact: true })).toHaveAttribute('aria-selected', 'true');
  }
});

test('entering, reloading and leaving a club keeps the theme of the person', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('clube-do-jogo:theme', 'deluxe');
    const seen: (string | undefined)[] = [];
    Object.assign(window, { seenThemes: seen });
    new MutationObserver(() => seen.push(document.documentElement.dataset.theme))
      .observe(document, { subtree: true, attributes: true, attributeFilter: ['data-theme'] });
  });
  const themes = () => page.evaluate(() => [
    ...new Set([...(window as unknown as { seenThemes: string[] }).seenThemes, document.documentElement.dataset.theme]),
  ]);
  await page.goto('/biblioteca/diario');
  await expect(page).toHaveURL(/\/biblioteca\?aba=diario$/);
  await expect(page.getByRole('tab', { name: 'Diário', selected: true })).toBeVisible();
  await page.getByRole('link', { name: /Clube do Jogo/ }).last().click();
  await expect(page).toHaveURL(/\/c\/clube-do-jogo/);
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible();
  expect(await themes()).toEqual(['deluxe']);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hades' })).toBeVisible();
  expect(await themes()).toEqual(['deluxe']);
  await page.getByRole('link', { name: 'Biblioteca' }).first().click();
  await expect(page).toHaveURL(/\/biblioteca$/);
  expect(await themes()).toEqual(['deluxe']);
});

test('the library shows one shelf per status, and Back leaves a full list where the shelves were', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 360 });
  await page.goto('/biblioteca');
  await expect(page.getByRole('heading', { name: 'Nenhum jogo ainda' })).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar jogo' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Adicionar a Quero jogar' });
  await sheet.getByRole('searchbox', { name: 'Buscar jogo' }).fill('Tunic');
  const choice = sheet.getByRole('button', { name: /Tunic 2022/ });
  await choice.click();
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(sheet).toBeHidden();

  await expect(page.getByRole('link', { name: 'Quero jogar · 1' })).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
  const seeAll = page.getByRole('link', { name: 'Ver tudo: Quero jogar' });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(seeAll).toBeInViewport();
  const left = await page.evaluate(() => window.scrollY);
  expect(left).toBeGreaterThan(0);
  await seeAll.dispatchEvent('click', { button: 0 });
  await expect(page).toHaveURL(/\/biblioteca\?lista=quero-jogar$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Quero jogar' })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Buscar nos meus jogos' })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await expect(page).toHaveURL(/\/biblioteca$/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(left);

  await page.getByRole('link', { name: 'Todos · 1' }).click();
  await expect(page).toHaveURL(/lista=todos/);
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Todos · 1' })).toBeVisible();
});
