import { expect, test } from '@playwright/test';

test('the demo keeps session sign-out, data download and account deletion inert and the local notes export active', async ({ page }) => {
  await page.goto('/conta/seguranca');
  await expect(page.getByRole('button', { name: 'Exportar anotações deste aparelho' })).toBeVisible();
  for (const action of ['Encerrar outras sessões', 'Baixar meus dados', 'Solicitar exclusão da conta']) {
    await expect(page.getByText(action, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: action })).toHaveCount(0);
  }
});
