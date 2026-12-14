import { expect, test, type Locator, type Page } from '@playwright/test';
import { openGameLabel } from '@clube-do-jogo/domain';
import { hydrated } from './hydration';

test.use({ viewport: { width: 390, height: 844 } });

async function closeQuickVoting(page: Page) {
  const deck = page.getByRole('dialog', { name: 'Votação rápida' });
  if (await deck.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) {
    await page.keyboard.press('Escape');
    await expect(deck).toBeHidden();
  }
}

async function coverTitle(cover: Locator) {
  const label = (await cover.getAttribute('aria-label')) ?? '';
  const title = label.replace('Ver o jogo ', '');
  expect(label).toBe(openGameLabel(title));
  expect(title).not.toBe('');
  return title;
}

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

test('a cover inside the add-to-vote sheet opens the game and Back reopens the sheet as it was', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 560 });
  await page.goto('/c/clube-do-jogo?aba=votacao');
  await closeQuickVoting(page);
  await page.getByRole('button', { name: 'Adicionar jogo à votação' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Adicionar jogo à votação' });
  await expect(sheet).toBeVisible();
  const search = sheet.getByRole('searchbox', { name: 'Nome do jogo' });
  await search.fill('ni');
  await expect(page).toHaveURL(/modal=vote-game/);
  await expect(page).toHaveURL(/modalQuery=ni/);
  const covers = sheet.getByRole('link', { name: /^Ver o jogo / });
  await expect(covers).toHaveCount(3);
  const body = sheet.locator('[data-sheet-body]');
  await body.evaluate(element => element.scrollTo({ top: element.scrollHeight }));
  await page.waitForTimeout(400);
  const inner = await body.evaluate(element => Math.round(element.scrollTop));
  expect(inner).toBeGreaterThan(40);

  const target = covers.nth(2);
  const title = await coverTitle(target);
  await target.click();
  await expect(page).toHaveURL(/\/jogos\/[^/?]+$/);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();

  await page.goBack();
  await expect(sheet).toBeVisible();
  await expect(search).toHaveValue('ni');
  await expect(sheet.getByRole('link', { name: openGameLabel(title) })).toBeVisible();
  await expect.poll(() => body.evaluate(element => Math.round(element.scrollTop))).toBe(inner);

  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page).not.toHaveURL(/modal=/);
});

test('a cover on the scrolled shelf opens the game and Back keeps the scroll; the rest of the card still opens the month', async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'main::before{content:"";display:block;height:2400px}';
      document.head.appendChild(style);
    });
  });
  await page.goto('/c/clube-do-jogo?aba=estante');
  await closeQuickVoting(page);
  const shelf = page.getByRole('list').filter({ has: page.getByRole('button', { name: /^Ações rápidas de / }) });
  const item = shelf.getByRole('listitem').last();
  const cover = item.getByRole('link', { name: /^Ver o jogo / });
  const title = await coverTitle(cover);
  await cover.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 60));
  await page.waitForTimeout(500);
  const before = await scrollY(page);
  expect(before).toBeGreaterThan(1500);

  const href = await cover.getAttribute('href');
  expect(href).toMatch(/^\/jogos\//);
  await cover.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/aba=estante/);
  await expect.poll(() => scrollY(page), { timeout: 5_000 }).toBeGreaterThan(before - 40);
  expect(Math.abs((await scrollY(page)) - before)).toBeLessThanOrEqual(40);

  const month = item.getByRole('link', { name: new RegExp(`^${title} `) });
  await expect(month).toHaveAttribute('href', /aba=estante&mes=\d{4}-\d{2}$/);

  await cover.click({ button: 'right' });
  const quick = page.getByRole('menu', { name: title });
  await expect(quick).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(quick).toBeHidden();
  await expect(page).toHaveURL(/aba=estante/);
});

test('a picker keeps choosing on tap, opens the game from "Ver jogo" and Back reopens it with the same search and choice', async ({ page }) => {
  await page.goto('/biblioteca/jogos');
  const add = page.getByRole('button', { name: 'Adicionar jogo' }).first();
  await hydrated(add);
  await add.click();
  const sheet = page.getByRole('dialog', { name: /^Adicionar a / });
  await expect(sheet).toBeVisible();
  const search = sheet.getByRole('searchbox', { name: 'Buscar jogo' });
  await search.fill('ni');
  await expect(page).toHaveURL(/modal=adicionar-jogo/);
  const choice = sheet.getByRole('button', { name: /Tunic 2022/ });
  const info = sheet.getByRole('link', { name: openGameLabel('Tunic') });
  await expect(choice).toHaveAttribute('aria-pressed', 'false');
  await expect(choice.getByRole('link')).toHaveCount(0);
  await expect(info.locator('xpath=ancestor::button')).toHaveCount(0);
  await expect(
    sheet
      .getByRole('listitem')
      .filter({ has: page.getByRole('button', { name: /Tunic 2022/ }) })
      .filter({ has: page.getByRole('link', { name: openGameLabel('Tunic') }) }),
  ).toHaveCount(1);

  await choice.click();
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/modal=adicionar-jogo/);
  await expect(info).toHaveAttribute('href', /^\/jogos\//);

  await info.click();
  await expect(page).toHaveURL(/\/jogos\/[^/?]+$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Tunic' })).toBeVisible();

  await page.goBack();
  await expect(sheet).toBeVisible();
  await expect(search).toHaveValue('ni');
  await expect(choice).toHaveAttribute('aria-pressed', 'true');

  await choice.click();
  await expect(choice).toHaveAttribute('aria-pressed', 'false');
});

test('the voting search and "Não votei" survive a trip to a game and Back', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?aba=votacao');
  await closeQuickVoting(page);
  const search = page.getByRole('searchbox', { name: 'Buscar na votação' });
  await search.fill('Tunic');
  await expect(page).toHaveURL(/[?&]busca=Tunic/);
  const list = page.getByRole('tabpanel', { name: 'Votação' });
  await expect(list.getByRole('link', { name: 'Celeste', exact: true })).toHaveCount(0);
  await list.getByRole('link', { name: 'Tunic', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tunic' })).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue('Tunic');
  await expect(list.getByRole('link', { name: 'Tunic', exact: true })).toBeVisible();
  await expect(list.getByRole('link', { name: 'Celeste', exact: true })).toHaveCount(0);

  await search.fill('');
  await expect(page).not.toHaveURL(/busca=/);
  const unvoted = list.getByRole('button', { name: /^Não votei/ });
  await unvoted.click();
  await expect(page).toHaveURL(/[?&]pendentes=1/);
  await expect(list.getByRole('link', { name: 'Hollow Knight', exact: true })).toHaveCount(0);
  const first = list.getByRole('listitem').first().getByRole('link').first();
  const title = (await first.textContent())?.trim() ?? '';
  expect(title).not.toBe('');
  await first.click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/[?&]pendentes=1/);
  await expect(list.getByRole('link', { name: title, exact: true })).toBeVisible();
  await expect(list.getByRole('link', { name: 'Hollow Knight', exact: true })).toHaveCount(0);
});

test('the GOTY wall keeps its category after leaving and coming Back', async ({ page }) => {
  await page.goto('/goty-2026?aba=seu-goty');
  const categories = page.getByRole('radiogroup', { name: 'Categoria do mural' });
  await categories.getByRole('radio', { name: 'Melhor narrativa' }).click();
  await expect(page).toHaveURL(/[?&]categoria=/);
  await expect(categories.getByRole('radio', { name: 'Melhor narrativa' })).toBeChecked();
  await page.getByRole('link', { name: /^Perfil de / }).first().click();
  await expect(page).toHaveURL(/\/perfil\//);
  await page.goBack();
  await expect(categories.getByRole('radio', { name: 'Melhor narrativa' })).toBeChecked();
  await categories.getByRole('radio', { name: 'Todas' }).click();
  await expect(page).not.toHaveURL(/categoria=/);
  await page.goto('/goty-2026?aba=seu-goty&categoria=nao-existe');
  await expect(categories.getByRole('radio', { name: 'Todas' })).toBeChecked();
});

test('retrospective rows keep choosing a cycle, offer "Ver jogo" and the indicator sheet comes Back open', async ({ page }) => {
  await page.goto('/c/clube-do-jogo/retrospectiva/2026');
  await page.getByRole('button', { name: 'Pular' }).click();
  const main = page.getByRole('main');
  const highlight = main.getByRole('link', { name: openGameLabel('Hollow Knight') }).first();
  await expect(highlight.locator('xpath=ancestor::button')).toHaveCount(0);
  await highlight.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hollow Knight' })).toBeVisible();
  await page.goBack();
  await expect(main.getByRole('heading', { name: 'Destaques do ano' })).toBeVisible();

  await main.getByRole('button', { name: /^Zeradas: \d+\. Ver detalhes$/ }).click();
  await expect(page).toHaveURL(/[?&]modal=retro-kpi/);
  const sheet = page.getByRole('dialog', { name: /^Zeradas · / });
  await expect(sheet).toBeVisible();
  const info = sheet.getByRole('link', { name: openGameLabel('Hades') });
  await expect(info).toHaveAttribute('href', /^\/jogos\//);
  await expect(info.locator('xpath=ancestor::button')).toHaveCount(0);

  await info.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hades' })).toBeVisible();
  await page.goBack();
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/[?&]modal=retro-kpi/);

  await sheet.getByRole('button', { name: /Hades/ }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/[?&]ciclo=2026-09/);
  await expect(page).not.toHaveURL(/modal=/);
  const stage = main.getByRole('heading', { level: 2, name: 'Hades' });
  await expect(stage).toBeVisible();

  await main.getByRole('link', { name: 'Ver jogo', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hades' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/[?&]ciclo=2026-09/);
  await expect(stage).toBeVisible();
  await expect(sheet).toBeHidden();
});
