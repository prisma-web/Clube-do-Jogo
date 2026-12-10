import { expect, test, type Page } from '@playwright/test';

async function openPicker(page: Page) {
  await page.getByRole('button', { name: /^Ações da mensagem/ }).last().click({ force: true });
  await page.getByRole('menuitem', { name: 'Mais reações' }).click();
  const sheet = page.getByRole('dialog', { name: 'Reagir' });
  await expect(sheet.getByRole('gridcell', { name: /.+/ }).first()).toBeVisible();
  return sheet;
}

test('a picked emoji shows up under Recentes, which hides while searching', async ({ page }) => {
  await page.goto('/c/clube-do-jogo/conversa');
  const sheet = await openPicker(page);
  const recent = sheet.getByRole('region', { name: 'Recentes' });
  await expect(recent).toHaveCount(0);

  const search = sheet.getByRole('searchbox', { name: 'Buscar emoji' });
  await search.fill('fogo');
  const found = sheet.getByRole('gridcell', { name: 'Fogo', exact: true });
  await found.click();
  await expect(sheet).toHaveCount(0);
  await page.reload();

  const again = await openPicker(page);
  await expect(again.getByRole('region', { name: 'Recentes' }).getByRole('button', { name: 'Fogo' })).toHaveText('🔥');

  await again.getByRole('searchbox', { name: 'Buscar emoji' }).fill('gato');
  await expect(again.getByRole('region', { name: 'Recentes' })).toHaveCount(0);
  await expect(again.getByRole('toolbar', { name: 'Categorias de emoji' })).toHaveCount(0);
});

test('the category bar jumps to a category and follows the scroll', async ({ page }) => {
  await page.goto('/c/clube-do-jogo/conversa');
  const sheet = await openPicker(page);
  const bar = sheet.getByRole('toolbar', { name: 'Categorias de emoji' });
  const list = sheet.locator('[frimousse-viewport]');
  const header = (name: string) => list.locator('[frimousse-list-sizer] > [frimousse-category] > [frimousse-category-header]', { hasText: name });
  const topOf = async (name: string) => (await header(name).boundingBox())!.y - (await list.boundingBox())!.y;

  await expect(bar.getByRole('button', { name: 'Sorrisos e emoção' })).toHaveAttribute('aria-current', 'true');
  for (const name of ['Comida e bebida', 'Bandeiras', 'Animais e natureza']) {
    await bar.getByRole('button', { name }).click();
    await expect.poll(() => topOf(name).then(Math.abs)).toBeLessThan(2);
    await expect(bar.getByRole('button', { name })).toHaveAttribute('aria-current', 'true');
  }

  await list.evaluate((node) => node.scrollTo({ top: 0 }));
  await expect(bar.getByRole('button', { name: 'Sorrisos e emoção' })).toHaveAttribute('aria-current', 'true');

  await bar.getByRole('button', { name: 'Bandeiras' }).click();
  await sheet.getByRole('searchbox', { name: 'Buscar emoji' }).fill('fogo');
  await expect.poll(() => list.evaluate((node) => node.scrollTop)).toBe(0);
});
