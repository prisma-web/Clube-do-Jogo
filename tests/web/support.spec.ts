import { expect, test } from '@playwright/test';
import { SUPPORT_EMAIL } from '../../packages/domain/src/support';
import { hydrated } from './hydration';

test('the support page shows the address in text and keeps the deletion steps behind a stable anchor', async ({ page }) => {
  await page.goto('/suporte#excluir-conta');
  await expect(page).toHaveTitle('Suporte · Clube do Jogo');
  await expect(page.getByRole('heading', { level: 1, name: 'Suporte' })).toBeVisible();
  await expect(page.getByText(SUPPORT_EMAIL, { exact: true })).toBeVisible();
  await expect(page.locator('#excluir-conta')).toBeInViewport();
  await expect(page.getByRole('link', { name: 'Pedir exclusão por e-mail' })).toHaveAttribute('href', new RegExp(`^mailto:${SUPPORT_EMAIL}\\?subject=Excluir`));
});

test('reporting a problem fills the technical block and leaves the address bar out of it', async ({ page }) => {
  await page.goto('/suporte?token=segredo');
  await page.evaluate(() => window.addEventListener('click', (event) => event.preventDefault()));
  const report = page.getByRole('link', { name: 'Relatar um problema' });
  await hydrated(report);
  await report.click();
  const body = new URL((await report.getAttribute('href'))!).searchParams.get('body')!;
  expect(body).toContain('Versão: Site');
  expect(body).toContain(`Sistema: ${await page.evaluate(() => navigator.userAgent)}`);
  expect(body).toContain('Tema: original');
  expect(body).not.toContain('segredo');
  expect(body).not.toContain('/suporte');
});

test('settings opens support and Back returns to settings', async ({ page }) => {
  await page.goto('/conta');
  const support = page.getByRole('link', { name: 'Suporte' });
  await hydrated(support);
  await support.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Suporte' })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(page).toHaveURL(/\/conta$/);
});
