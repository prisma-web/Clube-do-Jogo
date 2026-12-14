import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const SECOND_TAP_MS = 650;
const moment = (page: Page) => page.getByRole('group', { name: 'Registrar Hades' });
const latest = (page: Page) => page.getByRole('region', { name: 'Seus registros' });

async function openGame(page: Page) {
  await page.goto('/jogos/hades');
  await expect(moment(page)).toBeVisible({ timeout: 30_000 });
}

async function act(page: Page, name: string) {
  await moment(page).getByRole('button', { name, exact: true }).tap();
  await page.waitForTimeout(SECOND_TAP_MS);
}

async function rate(field: Locator, steps: number) {
  const stars = field.getByRole('slider', { name: 'Nota', exact: true });
  await stars.focus();
  for (let step = 0; step < steps; step += 1) await stars.press('ArrowRight');
}

async function finish(page: Page, review?: string) {
  await act(page, 'Terminei');
  const sheet = page.getByRole('dialog', { name: 'Terminei' });
  await rate(sheet, 8);
  if (review) await sheet.getByRole('textbox', { name: 'O que você achou?' }).fill(review);
  await sheet.getByRole('button', { name: 'Salvar' }).tap();
  await expect(sheet).toBeHidden();
}

test('starting and pausing take one tap, a double tap counts once, and Desfazer goes back', async ({ page }) => {
  await openGame(page);
  await moment(page).getByRole('button', { name: 'Comecei a jogar' }).dblclick();
  await expect(moment(page).getByRole('button')).toHaveText(['Larguei', 'Pausei', 'Terminei']);
  await expect(latest(page)).toContainText('Jogando');

  await page.waitForTimeout(SECOND_TAP_MS);
  await act(page, 'Pausei');
  await expect(moment(page).getByRole('button')).toHaveText(['Larguei', 'Terminei', 'Voltei a jogar']);
  await page.getByRole('button', { name: 'Desfazer' }).tap();
  await expect(moment(page).getByRole('button')).toHaveText(['Larguei', 'Pausei', 'Terminei']);

  await latest(page).getByRole('link', { name: 'Seus registros' }).tap();
  await expect(page).toHaveURL(/\/jogos\/hades\/registros$/);
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
});

test('finishing a game changes nothing until Salvar', async ({ page }) => {
  await openGame(page);
  await act(page, 'Comecei a jogar');
  await act(page, 'Terminei');
  const sheet = page.getByRole('dialog', { name: 'Terminei' });
  await rate(sheet, 8);
  await sheet.getByRole('button', { name: 'Cancelar' }).tap();
  await expect(sheet).toBeHidden();
  await expect(latest(page)).toContainText('Jogando');
  await expect(latest(page).getByRole('img')).toHaveCount(0);

  await finish(page, 'Mais uma fuga e eu durmo.');
  await expect(latest(page)).toContainText('Mais uma fuga e eu durmo.');
  await expect(latest(page).getByRole('img', { name: '4 de 5 estrelas' })).toBeVisible();
  await expect(moment(page).getByRole('button')).toHaveText(['Fiz 100%', 'Jogar de novo']);
});

test('a registro is edited, and deleting one with a review asks first and can be undone', async ({ page }) => {
  await openGame(page);
  await act(page, 'Comecei a jogar');
  await finish(page, 'Zeus sempre ajuda.');

  await latest(page).getByRole('button').tap();
  const sheet = page.getByRole('dialog', { name: 'Editar registro' });
  await sheet.getByRole('button', { name: /^Terminei/ }).tap();
  await sheet.getByRole('group', { name: 'Terminei' }).getByRole('button', { name: 'Não lembro' }).tap();
  await sheet.getByRole('textbox', { name: 'O que você achou?' }).fill('Zeus quase sempre ajuda.');
  await sheet.getByRole('button', { name: 'Salvar' }).tap();
  await expect(sheet).toBeHidden();
  await expect(latest(page)).toContainText('Zeus quase sempre ajuda.');

  await latest(page).getByRole('button').tap();
  await sheet.getByRole('button', { name: 'Apagar registro' }).tap();
  const question = page.getByRole('alertdialog', { name: 'Apagar registro?' });
  await expect(question).toContainText('A resenha também será apagada.');
  await question.getByRole('button', { name: 'Apagar' }).tap();
  await expect(latest(page)).toHaveCount(0);
  await expect(moment(page).getByRole('button')).toHaveText(['Já joguei', 'Comecei a jogar']);
  await page.getByRole('button', { name: 'Desfazer' }).tap();
  await expect(latest(page)).toContainText('Zeus quase sempre ajuda.');
});

test('a game played long ago keeps only the year', async ({ page }) => {
  await openGame(page);
  await act(page, 'Já joguei');
  const sheet = page.getByRole('dialog', { name: 'Já joguei' });
  await sheet.getByRole('group', { name: 'Terminei' }).getByRole('button', { name: 'Só o ano' }).tap();
  await page.getByRole('dialog', { name: 'Só o ano' }).getByRole('button', { name: '2020' }).tap();
  await sheet.getByRole('button', { name: 'Salvar' }).tap();
  await expect(sheet).toBeHidden();
  await expect(latest(page).getByRole('button')).toContainText('2020');
});

test('the 0 to 10 preference applies to giving and showing a rating', async ({ page }) => {
  await page.goto('/conta/preferencias');
  const tenPoints = page.getByRole('radio', { name: 'De 0 a 10' });
  await expect(tenPoints).toBeVisible({ timeout: 30_000 });
  await expect(async () => {
    await tenPoints.tap();
    await expect(tenPoints).toBeChecked({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await openGame(page);
  await act(page, 'Já joguei');
  const sheet = page.getByRole('dialog', { name: 'Já joguei' });
  await rate(sheet, 9);
  await sheet.getByRole('button', { name: 'Salvar' }).tap();
  await expect(latest(page).getByRole('img', { name: '9 de 10' })).toBeVisible();
});
